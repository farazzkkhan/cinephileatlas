# CinephileAtlas AI Engine (`ai-service/`)

Open-source multimodal CLIP + `pgvector` microservice powering **AI Vibe Search**, **Reverse Screenshot Match**, and **Scene Recreation Verification** with zero paid AI API keys.

## Architecture

```
Browser (React + Vite)
   │  (compressed <=768px JPEG / text query)
   ▼
Vercel Serverless Proxies (/api/ai-vibe-search, /api/ai-match-screenshot, /api/ai-verify-recreation)
   │  (adds server-only X-AI-Secret, validates Supabase JWT when updating DB)
   ▼
FastAPI + INT8 ONNX CLIP (ai-service/ — Render / Cloud Run 512 MB container)
   │  ├─ encode_text() / encode_image() -> 512-d L2-normalized CLIP vectors
   │  ├─ SSRF-guarded image download for reference comparison
   │  ▼
Supabase PostgreSQL + pgvector
   └─ location_embeddings (vector(512)) + match_locations() cosine similarity RPC
```

## Why INT8 ONNX CLIP Over Raw FP32 PyTorch?

- **Fits 512 MB Free Containers:** `Xenova/clip-vit-base-patch32` quantized INT8 ONNX vision + text models keep peak runtime memory around ~180–240 MB (leaving plenty of headroom inside a 512 MB container on Render/Fly/Cloud Run), whereas FP32 PyTorch + `transformers` typically exceeds 850 MB–1.2 GB at load time.
- **Fast Cold Starts & Small Docker Image:** `onnxruntime` + `tokenizers` avoids pulling gigabytes of CUDA/PyTorch wheels, shrinking image build time and cold-start latency.
- **Optional PyTorch Switch:** Set `CLIP_BACKEND=torch` and install `requirements-torch.txt` if deploying to a larger GPU/CPU VM.

## API Contract

| Endpoint | Method | Auth | Request | Response |
| --- | --- | --- | --- | --- |
| `/health` | `GET` | Public | — | `{ ok, backend, model, loaded }` |
| `/ai/vibe-search` | `POST` | `X-AI-Secret` | JSON `{ query, mediaType?, limit? }` | `{ results: [{ location_id, title, media_type, similarity }], latency_ms }` |
| `/ai/match-screenshot` | `POST` | `X-AI-Secret` | Multipart `file` (JPG/PNG/WebP, max 4 MB) | `{ results: [{ location_id, title, media_type, similarity }], latency_ms }` |
| `/ai/verify-recreation` | `POST` | `X-AI-Secret` | Multipart `user_file`, Form `reference_url`, `location_id?`, `update_db?` | `{ score, percent, verified, threshold, latency_ms }` |

## Local Development & Indexing

```bash
cd ai-service
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env

# Run FastAPI server
uvicorn main:app --host 0.0.0.0 --port 8000 --reload

# Dry-run embedding indexer (first 10 curated locations)
python index_locations.py --limit 10 --skip-images
```

## Required Environment Variables

**Container (`ai-service/` on Render / Cloud Run):**
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `AI_SERVICE_SECRET`
- `CLIP_BACKEND=onnx`
- `ALLOWED_ORIGINS=https://cinephileatlas.com,https://www.cinephileatlas.com,http://localhost:5173`
- `SCENE_VERIFY_THRESHOLD=0.72`

**Vercel Project Settings (Server-Only):**
- `AI_SERVICE_URL` (e.g. `https://cinephileatlas-ai.onrender.com`)
- `AI_SERVICE_SECRET` (must match container `AI_SERVICE_SECRET`)
