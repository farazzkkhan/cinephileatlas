# CinephileAtlas Autonomous Pin Verification Agent

Asynchronous audit agent that validates community submissions (`public.community_locations`) and seed entries (`src/data/filmingLocations.json`) without paid APIs, writing structured results to `public.pin_verifications`.

## Agent Loop

```
  +-------------------------------------------------------------------+
  | Queue Selection (community_locations first, then seed JSON)       |
  | - Skip reviewed_by_admin = true (unless --force)                  |
  | - Prioritize unverified -> oldest last_checked_at                 |
  +---------------------------------+---------------------------------+
                                    |
        +---------------------------+---------------------------+
        v                           v                           v
  +-----------+               +-----------+               +-----------+
  |  Tool A   |               |  Tool B   |               |  Tool C   |
  | Geoapify  |               | Haversine |               | TMDB /    |
  | or        |               | <= 25m    |               | Wikidata/ |
  | Nominatim |               | SameTitle |               | Wikipedia |
  | (>=16s)   |               | +MediaDup |               | (2 conc.) |
  +-----+-----+               +-----+-----+               +-----+-----+
        |                           |                           |
        +---------------------------+---------------------------+
                                    |
                                    v
  +-------------------------------------------------------------------+
  | Tool D: Free LLM Judge (Gemini Flash / Groq Llama 3.3)            |
  | + Deterministic Rule Fallback on HTTP 429 / offline dry-run       |
  | -> status | location_relation | confidence | reasoning | fixes    |
  +---------------------------------+---------------------------------+
                                    |
                                    v
  +-------------------------------------------------------------------+
  | Upsert Supabase public.pin_verifications (never auto-deletes)     |
  | -> "AI Cross-Checked" badge (if verified)                         |
  | -> Admin Verification Queue (flagged / needs_review)              |
  +-------------------------------------------------------------------+
```

## Policy Guardrails
- Never scrapes, caches, or sends Google Maps, Google Street View, or Places imagery/data to any LLM or CLIP model.
- Nominatim fallback strictly enforces single-threaded execution, a descriptive `User-Agent`, coordinate caching in `checks_json`, and `>= 16s` delay between calls (`< 4 req/min`).
- Never auto-deletes or silently overwrites user coordinates or titles.

## Required & Optional GitHub Actions Secrets

| Secret Name | Required | Purpose |
|---|---|---|
| `SUPABASE_URL` | Yes | Project REST URL (`https://...supabase.co`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server write access to `public.pin_verifications` |
| `GEMINI_API_KEY` | One LLM key | Free-tier Gemini 2.0 Flash structured audit |
| `GROQ_API_KEY` | Or Groq key | Free-tier Groq Llama 3.3 70B structured audit |
| `LLM_PROVIDER` | Optional | `gemini` or `groq` (auto-detected if omitted) |
| `GEOAPIFY_API_KEY` | Optional (Recommended) | Free 3,000 reverse-geocode credits/day (avoids 16s Nominatim wait) |
| `TMDB_API_KEY` | Optional | Official movie/TV release year & overview cross-check |
| `VERIFIER_CONTACT_EMAIL` | Optional | Included in Wikimedia/Nominatim `User-Agent` header |

## Dry-Run Calibration Command

Run a calibration dry-run across 12 diverse pins (iconic films, anime, GTA Vice City's Colony Hotel, Bollywood spots, and 1 deliberately wrong Null Island coordinate) **before** enabling scheduled runs:

```bash
node scripts/verify-agent/index.mjs --dry-run --calibration
```

*(Note: when `GEOAPIFY_API_KEY` is omitted, Nominatim fallback enforces a `>= 16s` delay between lookups so 12 pins take ~3 minutes; pass `--location-id <id>` for quick single-pin calibration.)*

Target a single pin:

```bash
node scripts/verify-agent/index.mjs --dry-run --location-id game-gta6-clevelander
```
