# CinephileAtlas Implementation Plan (v2 — Mobile Travel Companion)

## 1. Overview
CinephileAtlas (`cinephileatlas.com`) is a full-screen (`100vw x 100vh`), mobile-first, Google Maps–style web application for exploring 1,500+ real-world movie, TV show, and anime filming locations worldwide. This upgrade preserves all existing map, Street View, "Movie vs. Real Life" slider, Wikidata/TMDB lookup, and "+ Add Location" proof upload features while adding travel-ready discovery, personal passport tracking, walking tours, trailers, and a live camera shot-recreation overlay.

---

## 2. Schema Updates (`src/types/location.ts`)
Extend `FilmingLocation` with backward-compatible fields:
- `mediaType?: 'movie' | 'tv' | 'anime'` (defaults to `'movie'`)
- `accessStatus?: 'public' | 'ticketed' | 'private_exterior'` (defaults to `'public'`)
- `visitorTip?: string` (practical traveler guidance)
- `youtubeTrailerUrl?: string` (optional direct trailer link)

New filter & tour types:
- `MediaFilter`: `'All' | 'Movies' | 'TV Shows' | 'Anime'`
- `EraFilter`: `'All Eras' | '70s' | '80s' | '90s' | '2000s' | '2010s' | '2020s'`
- `PassportFilter`: `'all' | 'visited' | 'bucketList'`
- `ActiveTour`: `{ id: string; title: string; subtitle: string; stops: FilmingLocation[]; totalDistanceKm: number }`

---

## 3. Folder & Component Architecture

```text
src/
├── types/
│   └── location.ts                  # Extended schema, mediaType, accessStatus, filters, tours
├── data/
│   └── filmingLocations.json        # 1,500+ movies + curated TV/Anime spots + visitorTips
├── utils/
│   ├── geoUtils.ts                  # Haversine distance, km/mi formatting, nearest-neighbor tour routing
│   └── imageCompression.ts          # Proof screenshot compression
├── services/
│   ├── locationsService.ts          # Normalized JSON repository (Firestore-ready) + filter predicates
│   ├── userProgressService.ts       # Visited & Bucket List persistence (localStorage, Firebase-ready)
│   ├── tmdbService.ts               # Posters, stills (/images), synopsis, ratings, trailers (/videos)
│   ├── wikidataService.ts           # Live global Wikidata lookup
│   └── submissionsService.ts        # Firebase Firestore/Storage + local IndexedDB fallback
├── hooks/
│   └── useLocations.ts              # Unified seed + dynamic + community locations, filtering, siblings
└── components/
    ├── CinephileAtlasLogo.tsx   # Crimson pin + cinema reel SVG logo & wordmark
    ├── SearchBox.tsx                # Floating search bar + compact mobile "Filters" trigger
    ├── FilterChips.tsx              # Desktop horizontal filter strip (Media Type, Era, Genre, Shot ≠ Set)
    ├── FilterSheet.tsx              # Mobile bottom/modal filter sheet keeping 80%+ map open
    ├── GlobeMap.tsx                 # Color-coded pins (Red/Blue/Purple), Visited/Bucket badges, pulsing user dot, dashed tour polyline & numbered stops
    ├── MapControls.tsx              # Bottom-right thumb-friendly (44x44+) controls: Near Me, Surprise Me, Reset, Map Style, Zoom +/-
    ├── PassportDrawer.tsx           # Floating "Passport" trigger + drawer for Visited/Bucket List & filters
    ├── NearMeSheet.tsx              # "Nearest Filming Spots" sheet sorted by distance
    ├── TourBar.tsx                  # Floating walking tour bar + Google Maps multi-stop export + top-city launcher
    ├── DetailDrawer.tsx             # Responsive drawer/bottom sheet: Access Status card, Passport toggles, Movie vs Real slider, Recreate Shot, Trailer, Tours, Street View
    ├── MovieVsRealSlider.tsx        # Split-screen & side-by-side photo comparison
    ├── RecreateShotModal.tsx        # Full-screen live camera + ghost movie still overlay + collage capture/share
    ├── TrailerModal.tsx             # Embedded YouTube trailer player / TMDB trailer lookup
    ├── StreetViewEmbed.tsx          # Interactive Street View panorama (kept intact)
    └── AddLocationModal.tsx         # Public submission form + mediaType, accessStatus, visitorTip & mandatory proof upload
```

---

## 4. Mobile-First Layout Strategy
- **Safe Areas & Viewport:** Use `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` across floating bars, controls, and bottom sheets; enforce `overflow-x-hidden`.
- **Clean Mobile Top Bar (`< 768px`):** Search bar sits cleanly at top with a single compact **"Filters"** button (showing an active filter count badge) opening `FilterSheet.tsx`, keeping ≥80% of the viewport open map.
- **Thumb-Friendly Controls (`>= 44x44px`):** Stack `Near Me`, `Surprise Me`, `Passport`, `Tours`, and `+ Add` in ergonomic bottom corners/edges with `min-w-[44px] min-h-[44px]` tap targets.
- **Native-Style Bottom Sheet:** `DetailDrawer.tsx` supports touch drag-to-expand/collapse on mobile, smooth transitions, and clean scrolling.

---

## 5. Data Flow
1. `useLocations` loads seed locations (normalized with `mediaType`, `accessStatus`, `visitorTip`) + community submissions, and applies active `MediaFilter`, `EraFilter`, `FilterChip` (Genre / `Shot ≠ Set`), and `PassportFilter`.
2. `userProgressService` manages `visitedIds` and `bucketListIds` in `localStorage`, updating pin badges on `GlobeMap` and progress counts in `PassportDrawer` and `DetailDrawer`.
3. Selecting **City Walking Tour** (or a top-city quick tour) runs nearest-neighbor routing in `geoUtils.ts`, renders numbered pins + dashed polyline on `GlobeMap`, and opens `TourBar` with Google Maps multi-stop walking export.
4. `DetailDrawer` integrates TMDB `/videos` for `TrailerModal`, Street View Static/Wikimedia + TMDB stills for `MovieVsRealSlider`, live `getUserMedia` + canvas collage export for `RecreateShotModal`, and preserves `StreetViewEmbed` untouched.
