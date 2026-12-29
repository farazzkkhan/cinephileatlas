from __future__ import annotations

import argparse
import json
import os
import time
from pathlib import Path
from typing import Any

import httpx
import numpy as np
from dotenv import load_dotenv

from clip_engine import clip_engine

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
ROOT_DIR = Path(__file__).resolve().parent.parent
SEED_JSON_PATH = ROOT_DIR / "src" / "data" / "filmingLocations.json"


def normalize_media_type(raw: Any) -> str:
    val = str(raw or "").strip().lower()
    if val in {"tv", "tv show", "tv_show", "series"}:
        return "tv"
    if val == "anime":
        return "anime"
    if val in {"game", "games", "video game", "video_game"}:
        return "game"
    return "movie"


def build_semantic_text(loc: dict[str, Any]) -> str:
    title = loc.get("movieTitle") or loc.get("movie_title") or loc.get("title") or ""
    media_type = normalize_media_type(loc.get("mediaType") or loc.get("media_type"))
    real_spot = loc.get("realSpot") or loc.get("real_spot") or ""
    real_city = loc.get("realCity") or loc.get("real_city") or ""
    real_country = loc.get("realCountry") or loc.get("real_country") or ""
    setting = (
        loc.get("fictionalLocation")
        or loc.get("fictional_location")
        or loc.get("movieSetting")
        or loc.get("movie_setting")
        or ""
    )
    genres = loc.get("genres") or ([loc["genre"]] if loc.get("genre") else [])
    scene_note = loc.get("sceneNote") or loc.get("scene_note") or ""
    vibe_tags = loc.get("vibeTags") or loc.get("vibe_tags") or []

    parts = [
        f"{title} ({media_type})",
        f"Filmed at {real_spot}, {real_city}, {real_country}".strip(", "),
    ]
    if setting:
        parts.append(f"Setting: {setting}")
    if genres:
        parts.append(f"Genres: {', '.join(str(g) for g in genres)}")
    if vibe_tags:
        parts.append(f"Visual vibe: {', '.join(str(v) for v in vibe_tags)}")
    if scene_note:
        parts.append(str(scene_note).strip())
    return ". ".join(p for p in parts if p)


def pick_https_image_url(loc: dict[str, Any]) -> str | None:
    for key in (
        "proofImageUrl",
        "proof_image_url",
        "sceneStillUrl",
        "scene_still_url",
        "tmdbBackdropUrl",
        "tmdbPosterUrl",
        "wikidataImageUrl",
    ):
        val = loc.get(key)
        if isinstance(val, str) and val.strip().startswith("https://"):
            return val.strip()
    return None


def fetch_community_rows(client: httpx.Client) -> list[dict[str, Any]]:
    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        return []
    headers = {
        "apikey": SUPABASE_SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
    }
    resp = client.get(
        f"{SUPABASE_URL}/rest/v1/community_locations?select=*&or=(is_hidden.eq.false,is_hidden.is.null)",
        headers=headers,
    )
    if resp.status_code >= 400:
        print(f"[warn] Could not fetch community_locations: HTTP {resp.status_code}")
        return []
    rows = resp.json()
    if not isinstance(rows, list):
        return []
    normalized: list[dict[str, Any]] = []
    for row in rows:
        rid = str(row.get("id", ""))
        if not rid:
            continue
        normalized.append(
            {
                **row,
                "id": rid if rid.startswith("community-") else f"community-{rid}",
                "movieTitle": row.get("movie_title") or row.get("title") or "Untitled",
            }
        )
    return normalized


def upsert_batch_with_retry(
    client: httpx.Client, batch: list[dict[str, Any]], max_retries: int = 3
) -> None:
    headers = {
        "apikey": SUPABASE_SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates",
    }
    url = f"{SUPABASE_URL}/rest/v1/location_embeddings?on_conflict=location_id"
    for attempt in range(1, max_retries + 1):
        resp = client.post(url, json=batch, headers=headers)
        if resp.status_code < 400:
            return
        if attempt == max_retries:
            raise RuntimeError(
                f"Failed to upsert location_embeddings batch (HTTP {resp.status_code}): {resp.text}"
            )
        time.sleep(1.5 * attempt)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Index CinephileAtlas locations into Supabase pgvector (location_embeddings)."
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=0,
        help="Optional cap on number of locations to index (0 = all).",
    )
    parser.add_argument(
        "--skip-images",
        action="store_true",
        help="Skip downloading reference images and index text embeddings only.",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=50,
        help="Supabase upsert batch size (default: 50).",
    )
    args = parser.parse_args()

    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        raise SystemExit(
            "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in environment or ai-service/.env."
        )

    seed_locations: list[dict[str, Any]] = json.loads(SEED_JSON_PATH.read_text(encoding="utf-8"))

    with httpx.Client(timeout=20.0) as client:
        community_rows = fetch_community_rows(client)
        combined_by_id: dict[str, dict[str, Any]] = {}
        for item in seed_locations + community_rows:
            loc_id = str(item.get("id", "")).strip()
            if loc_id:
                combined_by_id[loc_id] = item

        items = list(combined_by_id.values())
        if args.limit > 0:
            items = items[: args.limit]

        print(
            f"[index] Encoding {len(items)} locations (skip_images={args.skip_images}, batch_size={args.batch_size})..."
        )
        clip_engine.ensure_loaded()

        pending_batch: list[dict[str, Any]] = []
        total_upserted = 0

        for idx, loc in enumerate(items, start=1):
            loc_id = str(loc["id"])
            title = str(loc.get("movieTitle") or loc.get("movie_title") or "Untitled")
            media_type = normalize_media_type(loc.get("mediaType") or loc.get("media_type"))
            semantic_text = build_semantic_text(loc)

            text_vec = np.asarray(clip_engine.encode_text(semantic_text), dtype=np.float32)
            final_vec = text_vec

            if not args.skip_images:
                img_url = pick_https_image_url(loc)
                if img_url:
                    try:
                        img_resp = client.get(img_url, timeout=10.0)
                        if img_resp.status_code == 200 and img_resp.content:
                            img_vec = np.asarray(
                                clip_engine.encode_image(img_resp.content), dtype=np.float32
                            )
                            blended = 0.6 * img_vec + 0.4 * text_vec
                            norm = float(np.linalg.norm(blended))
                            if norm > 1e-12:
                                final_vec = blended / norm
                    except Exception:
                        pass

            pending_batch.append(
                {
                    "location_id": loc_id,
                    "title": title,
                    "media_type": media_type,
                    "content_text": semantic_text,
                    "embedding": final_vec.tolist(),
                }
            )

            if len(pending_batch) >= args.batch_size or idx == len(items):
                upsert_batch_with_retry(client, pending_batch)
                total_upserted += len(pending_batch)
                print(f"[index] Upserted {total_upserted}/{len(items)} locations")
                pending_batch = []

        print(f"[index] Done. Indexed {total_upserted} locations into location_embeddings.")


if __name__ == "__main__":
    main()
