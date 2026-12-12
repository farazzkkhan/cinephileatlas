# CinephileAtlas Implementation Plan (v4 — Midnight Cinema UI & Unified MapHUD)

## 1. Control Audit & Layout Cleanup
### Previous Scattered Controls Found
- `SearchBox.tsx`: `fixed top-3 left-3...`
- `FilterChips.tsx`: `fixed top-4 left-[440px]...`
- `CompareLegendBar.tsx`: `fixed top-[4.5rem]...`
- `App.tsx`: Top-Right Sign In / Avatar pill (`fixed right-3 md:top-4 md:right-[264px]`) and Passport + Add stack (`fixed bottom-5 left-3 md:top-4 md:right-4`)
- `TourBar.tsx`: `fixed bottom-[7.75rem] left-3...`
- `MapControls.tsx`: `fixed bottom-5 right-3...`

### Unified `src/components/MapHUD.tsx` (4 Strict Non-Overlapping Zones)
`MapHUD` renders a single `fixed inset-0 pointer-events-none z-20 p-3 sm:p-4 flex flex-col justify-between` shell with `pointer-events-auto` only on its interactive groups:
1. **Top-Left:** Compact `CinephileAtlasLogo` + frosted-glass Search Bar + **Filters** pill (with active badge) + **Collections** pill. (On `< 768px`, stacked neatly under the slim top header row.)
2. **Top-Right:** Horizontal pill group with **Play Game / Daily Challenge** (Oscar-gold/crimson glow), **Leaderboard** trophy button, and **Profile / Passport Pill** (chosen Hero/Villain `<CinemaAvatar />`, `@username`, XP badge, pending request dot — or **Sign In** for guests).
3. **Bottom-Left:** Collapsible Map Legend (`Movies` / `TV` / `Anime`) on desktop, or active **City Walking Tour** / **Compare Maps** bar (shifting right when the desktop Detail Drawer is open).
4. **Bottom-Right:** Clean vertical rail (`44×44px` minimum tap targets + hover tooltips): **Cinema Dark / Classic Atlas Theme Toggle**, **Zoom +/-**, **Reset Globe**, **Walking Tours**, **Filmed Near Me**, **Surprise Me**, and bold crimson **+ Add Location**.

---

## 2. Visual System ("IMAX / Midnight Cinema")
- **Fonts:** `Outfit` (display headers), `Inter` (body), `JetBrains Mono` (coordinates, XP, stamps) loaded in `index.html`.
- **Surfaces:** Deep obsidian frosted glass (`bg-zinc-950/85 backdrop-blur-xl border border-white/10 shadow-2xl`), Cinema Crimson (`#E11D48` / `#DC2626`) CTAs, Oscar Gold (`#F59E0B`) for XP, Ranks, Badges, and Game highlights.
- **Map Themes:** **Cinema Dark** midnight JSON Google Maps theme by default (`CINEMA_DARK_MAP_STYLES`), toggleable in 1 tap to **Classic Atlas** (Satellite Hybrid).
- **Tactile Cinema Details:** Perforated film-strip borders & rotated ink-style city/GPS stamps in `PassportDrawer`, gold-sparkle / stamp-thud `CelebrationToast`, `CollectionsDrawer` themed sets, and `GameModal` Daily Challenge ("Guess the Filming Spot").

---

## 3. Hero & Villain Avatar Gallery (`src/data/cinemaAvatars.ts` + `src/components/CinemaAvatar.tsx`)
- 16 custom-illustrated inline SVG portraits (8 Heroes + 8 Villains), selectable in `PassportDrawer` and `UsernameOnboardingModal`, persisted as `cinema-avatar:<id>` in `public.profiles.avatar_url`, and rendered everywhere (`MapHUD`, `PassportDrawer`, `LeaderboardModal`, Friends search/list/compare).

---

## 4. Friends Empty State Fix
- Normalize searched handle (`trim().replace(/^@+/, '')`), render `No explorers found matching the username @${cleanQuery}`, and provide a 1-click **Copy Invite Link** button underneath.


---

## 5. Shareable Public Explorer Profiles (`/u/:username`)
### Routing & Persistence
- History API routing in `App.tsx` (`parseProfileUsernameFromPath`, `window.history.pushState`, `popstate`) supporting `/u/:username` without unmounting `GlobeMap` so **Back to Map** returns immediately to `/` with zero reload.
- `vercel.json` SPA rewrite (`/(.*) -> /index.html`) so direct `/u/:username` links open in new tabs cleanly.
- `socialService.ts`: `fetchPublicExplorerProfile(username, viewerUserId)` fetches case-insensitive profile (`.ilike('username', username)`), `passport_entries`, `user_badges`, `daily_challenge_attempts` count, global XP rank, and `friendships` relationship state.
- `supabase/schema.sql`: Allows public `select` count on `daily_challenge_attempts` so profiles display Daily Challenges Completed accurately.

### `src/components/UserProfilePage.tsx`
- Full-viewport Midnight Cinema overlay (`z-40`) with sticky top bar (`← Back to Map`, `@username`, **Share Profile**).
- 3D tilt Hero Header (`TiltCard3D`, `<CinemaAvatar />`, `@username`, display name, home city, Rank XP progress bar) with context-aware buttons:
  - Other users: Smart Friend Status (`Add Friend` / `Request Sent` / `Accept Request` / `Friends ✓`) + **Compare on Map**.
  - Own profile: **Copy My Profile Link** + inline **Edit Avatar & City** (`AvatarPicker` + home city editor).
- 2x2 / 4-column Stats Grid (Total XP + Global Rank, Visited Spots with category counts, GPS Stamps, Daily Challenges Completed), Trophy Case (`user_badges` glowing medallions including `open_world_explorer`), and interactive Passport Tabs (**Visited** with category chips `All`/`Movies`/`TV`/`Anime`/`Games`, **Recreated Shots** gallery, **Bucket List**), where clicking any spot flies the map straight to that pin and opens its drawer.
- Accessible from `PassportDrawer` (**View My Public Profile** + **Share Link**, Friends list, Search results, Requests) and all 3 tabs of `LeaderboardModal`.
