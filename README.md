# CinephileAtlas

Explore the real-world filming locations of movies, TV shows, and anime on an interactive full-screen Google Maps globe at **cinephileatlas.com**.

## Features

- **Full-Screen Google Maps Globe:** Defaults to Satellite/Hybrid mode with floating Satellite/Roadmap toggle, zoom controls, and Reset Globe view.
- **1,500+ Global Filming Locations:** Curated iconic locations merged with Wikidata's top films (`npm run fetch-movies`) and clustered with `@googlemaps/markerclusterer`.
- **Search Any Movie Live:** Instant autocomplete across movie titles, filming cities, and story settings, plus live Wikidata + TMDB lookup for any movie not yet in the local dataset.
- **Shot Here vs. Set Here & Movie vs. Real Life Slider:** Interactive before/after photo comparison slider alongside embedded Google Street View and "Open in Maps".
- **Community Submissions:** Public **+ Add Location** modal with interactive "Pick on Map" placement, mandatory screenshot proof upload, and Firebase Firestore/Storage support (with automatic local IndexedDB fallback).

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and add your keys:
   ```env
   VITE_GOOGLE_MAPS_API_KEY=your_google_maps_api_key
   VITE_TMDB_API_KEY=your_tmdb_api_key
   ```
3. Start the dev server:
   ```bash
   npm run dev
   ```
4. Refresh the Wikidata filming locations dataset (optional):
   ```bash
   npm run fetch-movies
   ```
