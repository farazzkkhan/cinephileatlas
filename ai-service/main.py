from __future__ import annotations

import hmac
import io
import ipaddress
import os
import re
import socket
import time
from contextlib import asynccontextmanager
from typing import Any
from urllib.parse import urlparse

import httpx
import numpy as np
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field

from clip_engine import clip_engine

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
AI_SERVICE_SECRET = os.getenv("AI_SERVICE_SECRET", "").strip()
SCENE_VERIFY_THRESHOLD = float(os.getenv("SCENE_VERIFY_THRESHOLD", "0.72"))
MAX_UPLOAD_BYTES = 4 * 1024 * 1024  # 4 MB
MAX_REFERENCE_BYTES = 8 * 1024 * 1024  # 8 MB
ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}

DEFAULT_ORIGINS = (
    "https://cinephileatlas.com,https://www.cinephileatlas.com,http://localhost:5173"
)
ALLOWED_ORIGINS = [
    o.strip() for o in os.getenv("ALLOWED_ORIGINS", DEFAULT_ORIGINS).split(",") if o.strip()
]

SAFE_REFERENCE_DOMAINS = {
    "image.tmdb.org",
    "upload.wikimedia.org",
    "commons.wikimedia.org",
    "maps.googleapis.com",
}
for extra_host in os.getenv("ALLOWED_REFERENCE_HOSTS", "").split(","):
    clean_host = extra_host.strip().lower()
    if clean_host:
        SAFE_REFERENCE_DOMAINS.add(clean_host)
if SUPABASE_URL:
    sb_host = urlparse(SUPABASE_URL).hostname
    if sb_host:
        SAFE_REFERENCE_DOMAINS.add(sb_host.lower())


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if os.getenv("PRELOAD_CLIP", "false").strip().lower() in {"1", "true", "yes"}:
        clip_engine.ensure_loaded()
    yield


app = FastAPI(title="CinephileAtlas AI Engine", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


def verify_ai_secret(x_ai_secret: str | None = Header(default=None, alias="X-AI-Secret")) -> None:
    if not AI_SERVICE_SECRET:
        return
    if not x_ai_secret or not hmac.compare_digest(x_ai_secret, AI_SERVICE_SECRET):
        raise HTTPException(status_code=401, detail="Unauthorized AI service request.")


class VibeSearchRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=300)
    mediaType: str | None = Field(default=None, max_length=20)
    limit: int = Field(default=8, ge=1, le=20)


def _validate_image_upload(raw_bytes: bytes, max_bytes: int = MAX_UPLOAD_BYTES) -> None:
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")
    if len(raw_bytes) > max_bytes:
        raise HTTPException(status_code=413, detail="Image exceeds 4 MB size limit.")
    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            fmt = (img.format or "").upper()
            img.verify()
    except (UnidentifiedImageError, Exception) as exc:
        raise HTTPException(status_code=400, detail="Invalid image file.") from exc
    if fmt not in ALLOWED_IMAGE_FORMATS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported image format. Upload JPG, PNG, or WebP.",
        )


def _is_safe_public_hostname(hostname: str) -> bool:
    host = hostname.strip().lower().rstrip(".")
    if not host or host in {"localhost", "127.0.0.1", "::1"}:
        return False
    if host.endswith(".local") or host.endswith(".internal"):
        return False

    domain_allowed = (
        host in SAFE_REFERENCE_DOMAINS
        or host.endswith(".supabase.co")
        or host.endswith(".supabase.in")
    )
    if not domain_allowed:
        return False

    try:
        infos = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    except OSError:
        return False

    for _family, _socktype, _proto, _canon, sockaddr in infos:
        ip_str = sockaddr[0]
        try:
            ip_obj = ipaddress.ip_address(ip_str)
        except ValueError:
            return False
        if (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_reserved
            or ip_obj.is_multicast
            or ip_obj.is_unspecified
        ):
            return False
    return True


def _validate_reference_url(raw_url: str) -> str:
    trimmed = (raw_url or "").strip()
    parsed = urlparse(trimmed)
    if parsed.scheme != "https" or not parsed.hostname:
        raise HTTPException(
            status_code=400, detail="reference_url must be a valid https:// URL."
        )
    if not _is_safe_public_hostname(parsed.hostname):
        raise HTTPException(
            status_code=400, detail="reference_url host is not permitted."
        )
    return trimmed


async def _call_match_locations_rpc(
    embedding: list[float],
    match_threshold: float,
    match_count: int,
    filter_media_type: str | None = None,
) -> list[dict[str, Any]]:
    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        raise HTTPException(
            status_code=503,
            detail="Supabase credentials are not configured on AI service.",
        )

    payload: dict[str, Any] = {
        "query_embedding": embedding,
        "match_threshold": match_threshold,
        "match_count": match_count,
    }
    if filter_media_type:
        norm = filter_media_type.strip().lower()
        if norm in {"movie", "tv", "anime", "game"}:
            payload["filter_media_type"] = norm

    headers = {
        "apikey": SUPABASE_SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
        "Content-Type": "application/json",
    }

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            f"{SUPABASE_URL}/rest/v1/rpc/match_locations",
            json=payload,
            headers=headers,
        )

    if resp.status_code >= 400:
        raise HTTPException(
            status_code=502,
            detail=f"Supabase match_locations RPC error ({resp.status_code}).",
        )

    rows = resp.json()
    if not isinstance(rows, list):
        return []

    results: list[dict[str, Any]] = []
    for row in rows:
        results.append(
            {
                "location_id": row.get("location_id") or row.get("id"),
                "title": row.get("title") or row.get("movie_title") or "Untitled",
                "media_type": row.get("media_type") or "movie",
                "similarity": round(float(row.get("similarity", 0.0)), 4),
            }
        )
    return results


@app.get("/health")
async def health():
    return {"ok": True, **clip_engine.status()}


@app.post("/ai/vibe-search", dependencies=[Depends(verify_ai_secret)])
async def vibe_search(body: VibeSearchRequest):
    started = time.perf_counter()
    clean_query = body.query.strip()
    if len(clean_query) < 2 or len(clean_query) > 300:
        raise HTTPException(
            status_code=400, detail="Query must be between 2 and 300 characters."
        )

    match_count = max(1, min(int(body.limit), 12))
    embedding = clip_engine.encode_text(clean_query)
    results = await _call_match_locations_rpc(
        embedding=embedding,
        match_threshold=0.16,
        match_count=match_count,
        filter_media_type=body.mediaType,
    )
    latency_ms = int((time.perf_counter() - started) * 1000)
    return {"results": results, "latency_ms": latency_ms}


@app.post("/ai/match-screenshot", dependencies=[Depends(verify_ai_secret)])
async def match_screenshot(file: UploadFile = File(...)):
    started = time.perf_counter()
    raw_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
    _validate_image_upload(raw_bytes, MAX_UPLOAD_BYTES)

    embedding = clip_engine.encode_image(raw_bytes)
    results = await _call_match_locations_rpc(
        embedding=embedding,
        match_threshold=0.18,
        match_count=8,
    )
    latency_ms = int((time.perf_counter() - started) * 1000)
    return {"results": results, "latency_ms": latency_ms}


@app.post("/ai/verify-recreation", dependencies=[Depends(verify_ai_secret)])
async def verify_recreation(
    user_file: UploadFile = File(...),
    reference_url: str = Form(...),
    location_id: str | None = Form(default=None),
    update_db: str | None = Form(default=None),
):
    started = time.perf_counter()
    safe_ref_url = _validate_reference_url(reference_url)

    user_bytes = await user_file.read(MAX_UPLOAD_BYTES + 1)
    _validate_image_upload(user_bytes, MAX_UPLOAD_BYTES)

    async with httpx.AsyncClient(timeout=10.0, follow_redirects=False) as client:
        ref_resp = await client.get(safe_ref_url)

    if ref_resp.status_code != 200:
        raise HTTPException(
            status_code=400,
            detail=f"Could not download reference image (HTTP {ref_resp.status_code}).",
        )
    ref_bytes = ref_resp.content
    _validate_image_upload(ref_bytes, MAX_REFERENCE_BYTES)

    vec_user = np.asarray(clip_engine.encode_image(user_bytes), dtype=np.float32)
    vec_ref = np.asarray(clip_engine.encode_image(ref_bytes), dtype=np.float32)
    raw_score = float(np.dot(vec_user, vec_ref))
    score = max(0.0, min(1.0, raw_score))
    percent = int(round(score * 100))
    verified = score >= SCENE_VERIFY_THRESHOLD

    should_update_db = (update_db or "").strip().lower() in {"1", "true", "yes"}
    clean_row_id = (location_id or "").strip().removeprefix("community-")
    is_valid_uuid = bool(
        re.fullmatch(
            r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}",
            clean_row_id,
        )
    )
    if (
        verified
        and should_update_db
        and is_valid_uuid
        and SUPABASE_URL
        and SUPABASE_SERVICE_ROLE_KEY
    ):
        headers = {
            "apikey": SUPABASE_SERVICE_ROLE_KEY,
            "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
            "Content-Type": "application/json",
            "Prefer": "return=minimal",
        }
        async with httpx.AsyncClient(timeout=10.0) as client:
            await client.patch(
                f"{SUPABASE_URL}/rest/v1/community_locations?id=eq.{clean_row_id}",
                json={"scene_verified": True},
                headers=headers,
            )

    latency_ms = int((time.perf_counter() - started) * 1000)
    return {
        "score": round(score, 4),
        "percent": percent,
        "verified": verified,
        "threshold": SCENE_VERIFY_THRESHOLD,
        "latency_ms": latency_ms,
    }
