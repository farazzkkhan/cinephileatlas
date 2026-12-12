# FilmAtlas Implementation Plan

## 1. Overview
FilmAtlas is a full-screen (`100vw x 100vh`), Google Maps–style interactive web application for exploring real-world movie filming locations around the globe, highlighting where productions actually shot versus where their stories are set.

---

## 2. Folder Structure

```text
FilmAtlas/
├── .env.example                  # Template for VITE_GOOGLE_MAPS_API_KEY & VITE_TMDB_API_KEY
├── .gitignore
├── index.html                    # Mobile-ready viewport meta tags, title, manifest link
├── package.json
├── public/
│   ├── manifest.webmanifest      # PWA/mobile web app manifest
│   └── favicon.svg               # FilmAtlas pin/reel vector icon
├── src/
│   ├── main.tsx                  # React root entry point
│   ├── App.tsx                   # Top-level app orchestration & APIProvider wrapper
│   ├── index.css                 # Tailwind CSS import + custom scrollbar/sheet styles
│   ├── types/
│   │   └── location.ts           # TypeScript interfaces for FilmingLocation, FilterType, etc.
│   ├── data/
│   │   └── filmingLocations.json # 24+ global filming locations across 6 continents
│   ├── services/
│   │   ├── locationsService.ts   # Data access abstraction (JSON seed today, Firestore-ready)
│   │   └── tmdbService.ts        # Optional TMDB movie poster fetcher with in-memory cache
│   ├── hooks/
│   │   └── useLocations.ts       # React hook for loading, filtering, and searching locations
│   └── components/
│       ├── SetupBanner.tsx       # Clean dismissible banner when VITE_GOOGLE_MAPS_API_KEY is missing
│       ├── GlobeMap.tsx          # Full-screen Google Map, MarkerClusterer, camera fly-to, fallback globe
│       ├── SearchBox.tsx         # Floating Google Maps–style search bar with autocomplete
│       ├── FilterChips.tsx       # Quick filter pills (All, Shot ≠ Set, Action, Sci-Fi, Drama)
│       ├── MapControls.tsx       # Bottom-right Reset Globe View, Map Type toggle, and Zoom +/-
│       ├── DetailDrawer.tsx      # Responsive container: desktop left slide-out + mobile bottom sheet
│       ├── StreetViewEmbed.tsx   # Embedded interactive Google Street View panorama + fallback
│       └── MoviePosterCard.tsx   # TMDB poster with stylized fallback card
├── tailwind.config.js / vite.config.ts
└── tsconfig.json
```

---

## 3. Components & Responsibilities

### `App.tsx`
- Reads `VITE_GOOGLE_MAPS_API_KEY` from `import.meta.env`.
- Wraps the map experience in `@vis.gl/react-google-maps` `APIProvider` when the key is present (or renders an interactive dark-atlas preview + `SetupBanner` if missing, so search/filtering/drawer inspection still works).
- Coordinates selected location, active filter chip, search query, map type (`hybrid` vs. `roadmap`), and camera target state.

### `GlobeMap.tsx`
- Renders a full-viewport (`100vw x 100vh`) Google Map initialized at globe/world zoom (`center: { lat: 22, lng: 12 }`, `zoom: 2.3`, `mapTypeId: 'hybrid'`, `disableDefaultUI: true`).
- Uses `@googlemaps/markerclusterer` (`MarkerClusterer`) with custom red Google Maps–style SVG pins and clean numbered cluster badges so dense hubs (London, NYC, Chicago, Paris) cluster when zoomed out and split as the user zooms in.
- Smoothly pans and zooms (`panTo` + zoom) to a location when selected via click, search autocomplete, or "Other Locations in This Movie".

### `SearchBox.tsx`
- Floating top-left Google Maps–style search input featuring the **FilmAtlas** icon/wordmark.
- Supports instant autocomplete matching across:
  - `movieTitle` (e.g., *Spider-Man: Brand New Day*)
  - `realCity` / `realCountry` / `realSpot` (e.g., *London*)
  - `movieSetting` (e.g., *New York*)
- Supports keyboard navigation (`ArrowUp`, `ArrowDown`, `Enter`, `Escape`) and clear button.

### `FilterChips.tsx`
- Floating pill filters positioned cleanly beside the search bar on desktop and horizontally scrollable underneath on mobile:
  - `All`
  - `Shot ≠ Set`
  - `Action`
  - `Sci-Fi`
  - `Drama`

### `MapControls.tsx`
- Floating bottom-right controls:
  - **Reset Globe View** button (returns to world zoom & clears focus)
  - **Map Type Toggle** (`Satellite` / `Map`) switching between `hybrid` and `roadmap`
  - **Zoom In (`+`) / Zoom Out (`-`)** buttons

### `DetailDrawer.tsx` + `StreetViewEmbed.tsx` + `MoviePosterCard.tsx`
- **Desktop (`>= 768px`)**: Sleek left slide-out panel (`400px` wide) docked cleanly beneath the floating top-left search bar.
- **Mobile (`< 768px`)**: Smooth bottom sheet with expand/collapse handle and touch-friendly controls.
- **Contents**:
  - `MoviePosterCard`: Fetches movie poster from TMDB (`VITE_TMDB_API_KEY`) or renders a stylized cinema poster card fallback.
  - Header with movie title, release year, and genre pills.
  - **"Shot Here vs. Set Here" Comparison Card**: Contrasts `Shot in` (real spot, city, country) vs. `Set in` (in-movie story setting), highlighting stand-in locations.
  - **Scene Note**: 2–3 sentence description of the exact scene filmed there.
  - **Tabs (`Overview` / `Street View`)**: Embeds an interactive `google.maps.StreetViewPanorama` at `(lat, lng)` (with graceful imagery-unavailable handling) plus a direct **Open in Google Maps** external link.
  - **Other Locations in This Movie**: Clickable cards for sibling filming pins in the same movie to jump scene-to-scene.

---

## 4. Data Flow

```text
src/data/filmingLocations.json
        │
        ▼
src/services/locationsService.ts   ◄── Swappable repository interface (JSON now → Firestore later)
        │
        ▼
src/hooks/useLocations.ts          ◄── Loads locations, applies filter chip & search query
        │
        ├──► GlobeMap.tsx          ◄── Renders filtered pins via MarkerClusterer; click selects pin
        ├──► SearchBox.tsx         ◄── Instant autocomplete; selection flies camera + selects pin
        ├──► FilterChips.tsx       ◄── Updates active filter chip
        └──► DetailDrawer.tsx      ◄── Displays selected pin, sibling movie pins, Street View & TMDB poster
```

1. On mount, `useLocations` calls `locationsService.getLocations()`.
2. `FilterChips` narrows the active dataset by `All`, `Shot ≠ Set` (`shotDiffersFromSet === true`), or genre (`Action`, `Sci-Fi`, `Drama`), dynamically updating the clustered pins on `GlobeMap`.
3. Typing in `SearchBox` queries `locationsService.searchLocations` (or filters in-memory index) across movie title, real city/spot, and story setting.
4. Selecting a marker or search suggestion sets `selectedLocation`, triggering `GlobeMap` to fly the camera to `(lat, lng)` at street/landmark zoom (`zoom: 16`) and opening `DetailDrawer`.
5. Inside `DetailDrawer`, `tmdbService` optionally resolves the poster URL (cached per `movieTitle + releaseYear`), `StreetViewEmbed` initializes `StreetViewPanorama` on tab switch, and `locationsService.getRelatedLocations` populates "Other Locations in This Movie".
