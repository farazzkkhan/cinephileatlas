from __future__ import annotations

import io
import os
import threading
from typing import Any

import numpy as np
from PIL import Image, ImageOps

CLIP_MEAN = np.array([0.48145466, 0.4578275, 0.40821073], dtype=np.float32)
CLIP_STD = np.array([0.26862954, 0.26130258, 0.27577711], dtype=np.float32)
CLIP_IMAGE_SIZE = 224
ONNX_REPO_ID = os.getenv("CLIP_ONNX_REPO", "Xenova/clip-vit-base-patch32")
TORCH_MODEL_ID = os.getenv("CLIP_TORCH_MODEL", "openai/clip-vit-base-patch32")


def _l2_normalize(vec: np.ndarray) -> list[float]:
    arr = np.asarray(vec, dtype=np.float32).reshape(-1)
    norm = float(np.linalg.norm(arr))
    if norm > 1e-12:
        arr = arr / norm
    return arr.tolist()


def preprocess_clip_image(image_bytes: bytes) -> np.ndarray:
    """Preprocess raw image bytes into NCHW float32 tensor with exact CLIP ViT-B/32 constants."""
    with Image.open(io.BytesIO(image_bytes)) as img:
        img = ImageOps.exif_transpose(img).convert("RGB")
        w, h = img.size
        if w <= 0 or h <= 0:
            raise ValueError("Invalid image dimensions.")

        scale = CLIP_IMAGE_SIZE / float(min(w, h))
        new_w = max(CLIP_IMAGE_SIZE, int(round(w * scale)))
        new_h = max(CLIP_IMAGE_SIZE, int(round(h * scale)))
        resampling = getattr(Image, "Resampling", Image).BICUBIC
        img = img.resize((new_w, new_h), resample=resampling)

        left = (new_w - CLIP_IMAGE_SIZE) // 2
        top = (new_h - CLIP_IMAGE_SIZE) // 2
        img = img.crop((left, top, left + CLIP_IMAGE_SIZE, top + CLIP_IMAGE_SIZE))

        arr = np.asarray(img, dtype=np.float32) / 255.0
        arr = (arr - CLIP_MEAN) / CLIP_STD
        arr = np.transpose(arr, (2, 0, 1))  # HWC -> CHW
        return np.expand_dims(arr, axis=0).astype(np.float32)


class ClipEngine:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._loaded = False
        self._backend = os.getenv("CLIP_BACKEND", "onnx").strip().lower()
        if self._backend not in {"onnx", "torch"}:
            self._backend = "onnx"

        self._model_name = TORCH_MODEL_ID if self._backend == "torch" else ONNX_REPO_ID

        # ONNX state
        self._vision_sess: Any = None
        self._text_sess: Any = None
        self._tokenizer: Any = None

        # Torch state
        self._torch: Any = None
        self._torch_model: Any = None
        self._torch_processor: Any = None
        self._torch_device: str = "cpu"

    def status(self) -> dict[str, Any]:
        return {
            "backend": self._backend,
            "model": self._model_name,
            "loaded": self._loaded,
        }

    def ensure_loaded(self) -> None:
        if self._loaded:
            return
        with self._lock:
            if self._loaded:
                return
            if self._backend == "torch":
                self._load_torch()
            else:
                self._load_onnx()
            self._loaded = True

    def _load_onnx(self) -> None:
        import onnxruntime as ort
        from huggingface_hub import hf_hub_download
        from tokenizers import Tokenizer

        vision_path = hf_hub_download(
            repo_id=ONNX_REPO_ID,
            filename="onnx/vision_model_quantized.onnx",
        )
        text_path = hf_hub_download(
            repo_id=ONNX_REPO_ID,
            filename="onnx/text_model_quantized.onnx",
        )
        tokenizer_path = hf_hub_download(
            repo_id=ONNX_REPO_ID,
            filename="tokenizer.json",
        )

        sess_opts = ort.SessionOptions()
        sess_opts.intra_op_num_threads = max(1, min(4, os.cpu_count() or 2))
        sess_opts.inter_op_num_threads = 1

        providers = ["CPUExecutionProvider"]
        self._vision_sess = ort.InferenceSession(
            vision_path, sess_options=sess_opts, providers=providers
        )
        self._text_sess = ort.InferenceSession(
            text_path, sess_options=sess_opts, providers=providers
        )
        self._tokenizer = Tokenizer.from_file(tokenizer_path)

        pad_id = self._tokenizer.token_to_id("<|endoftext|>")
        if pad_id is None:
            pad_id = 49407
        self._tokenizer.enable_truncation(max_length=77)
        self._tokenizer.enable_padding(length=77, pad_id=pad_id, pad_token="<|endoftext|>")

    def _load_torch(self) -> None:
        import torch
        from transformers import CLIPModel, CLIPProcessor

        self._torch = torch
        self._torch_device = "cuda" if torch.cuda.is_available() else "cpu"
        self._torch_processor = CLIPProcessor.from_pretrained(TORCH_MODEL_ID)
        self._torch_model = CLIPModel.from_pretrained(TORCH_MODEL_ID).to(self._torch_device)
        self._torch_model.eval()

    @staticmethod
    def _cast_for_onnx(arr: np.ndarray, onnx_type: str) -> np.ndarray:
        if "int32" in onnx_type:
            return arr.astype(np.int32)
        if "int64" in onnx_type:
            return arr.astype(np.int64)
        return arr.astype(np.float32)

    @staticmethod
    def _pick_output_index(session: Any, preferred_names: tuple[str, ...]) -> int:
        outputs = session.get_outputs()
        for idx, out in enumerate(outputs):
            if out.name in preferred_names:
                return idx
        for idx, out in enumerate(outputs):
            shape = out.shape
            if shape and shape[-1] == 512:
                return idx
        return 0

    def encode_text(self, text: str) -> list[float]:
        clean = (text or "").strip()
        if not clean:
            raise ValueError("Text query cannot be empty.")
        self.ensure_loaded()

        if self._backend == "torch":
            inputs = self._torch_processor(
                text=[clean], return_tensors="pt", padding=True, truncation=True, max_length=77
            )
            inputs = {k: v.to(self._torch_device) for k, v in inputs.items()}
            with self._torch.no_grad():
                feats = self._torch_model.get_text_features(**inputs)
            return _l2_normalize(feats[0].detach().cpu().numpy())

        encoding = self._tokenizer.encode(clean)
        input_ids = np.array([encoding.ids], dtype=np.int64)
        attention_mask = np.array([encoding.attention_mask], dtype=np.int64)

        feed: dict[str, np.ndarray] = {}
        for inp in self._text_sess.get_inputs():
            name_lower = inp.name.lower()
            if "input_ids" in name_lower or name_lower == "ids":
                feed[inp.name] = self._cast_for_onnx(input_ids, inp.type)
            elif "attention_mask" in name_lower or "mask" in name_lower:
                feed[inp.name] = self._cast_for_onnx(attention_mask, inp.type)
            elif "position_ids" in name_lower:
                pos = np.arange(input_ids.shape[1], dtype=np.int64)[None, :]
                feed[inp.name] = self._cast_for_onnx(pos, inp.type)

        outputs = self._text_sess.run(None, feed)
        idx = self._pick_output_index(
            self._text_sess, ("text_embeds", "pooler_output", "sentence_embedding")
        )
        return _l2_normalize(outputs[idx][0])

    def encode_image(self, image_bytes: bytes) -> list[float]:
        if not image_bytes:
            raise ValueError("Image payload is empty.")
        self.ensure_loaded()

        if self._backend == "torch":
            with Image.open(io.BytesIO(image_bytes)) as img:
                rgb = ImageOps.exif_transpose(img).convert("RGB")
                inputs = self._torch_processor(images=rgb, return_tensors="pt")
            inputs = {k: v.to(self._torch_device) for k, v in inputs.items()}
            with self._torch.no_grad():
                feats = self._torch_model.get_image_features(**inputs)
            return _l2_normalize(feats[0].detach().cpu().numpy())

        pixel_values = preprocess_clip_image(image_bytes)
        feed: dict[str, np.ndarray] = {}
        for inp in self._vision_sess.get_inputs():
            name_lower = inp.name.lower()
            if "pixel" in name_lower or "image" in name_lower or len(inp.shape) == 4:
                feed[inp.name] = self._cast_for_onnx(pixel_values, inp.type)

        if not feed and self._vision_sess.get_inputs():
            first_inp = self._vision_sess.get_inputs()[0]
            feed[first_inp.name] = self._cast_for_onnx(pixel_values, first_inp.type)

        outputs = self._vision_sess.run(None, feed)
        idx = self._pick_output_index(
            self._vision_sess, ("image_embeds", "pooler_output", "last_hidden_state")
        )
        vec = outputs[idx]
        if vec.ndim == 3:
            vec = vec[:, 0, :]
        return _l2_normalize(vec[0])


clip_engine = ClipEngine()
