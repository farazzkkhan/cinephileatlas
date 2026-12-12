import type { CollectionId, FilmingLocation } from '../types/location';

export interface CuratedCollection {
  id: CollectionId;
  title: string;
  subtitle: string;
  accent: string;
  focusCenter: { lat: number; lng: number; zoom: number };
  predicate: (loc: FilmingLocation) => boolean;
}

export const CURATED_COLLECTIONS: CuratedCollection[] = [
  {
    id: 'gta6-leonida',
    title: 'GTA 6 in Real Life',
    subtitle: 'Miami, Florida Keys & Everglades spots inspiring Leonida and Vice City',
    accent: 'emerald',
    focusCenter: { lat: 25.77, lng: -80.22, zoom: 11 },
    predicate: (loc) =>
      loc.movieTitle.toLowerCase().includes('grand theft auto vi'),
  },
  {
    id: 'shot-set-illusions',
    title: 'Shot ≠ Set Illusions',
    subtitle: 'Stand-in cities pretending to be somewhere else entirely',
    accent: 'amber',
    focusCenter: { lat: 46, lng: -20, zoom: 3.1 },
    predicate: (loc) => Boolean(loc.shotDiffersFromSet || loc.isStandIn),
  },
  {
    id: 'anime-japan',
    title: 'Anime Pilgrimages in Japan',
    subtitle: 'Real stairs, rail crossings & neon streets from iconic anime',
    accent: 'purple',
    focusCenter: { lat: 35.5, lng: 139.6, zoom: 10 },
    predicate: (loc) =>
      (loc.mediaType ?? 'movie') === 'anime' &&
      (loc.realCountry.toLowerCase().includes('japan') ||
        loc.realCountry.toLowerCase().includes('taiwan')),
  },
  {
    id: 'scifi-superhero',
    title: 'Sci-Fi & Superhero Hubs',
    subtitle: 'Worlds of Dune, Inception, Spider-Man, Blade Runner & The Matrix',
    accent: 'blue',
    focusCenter: { lat: 36, lng: -25, zoom: 2.7 },
    predicate: (loc) =>
      loc.genres.includes('Sci-Fi') ||
      loc.movieTitle.toLowerCase().includes('spider-man') ||
      loc.movieTitle.toLowerCase().includes('dark knight'),
  },
  {
    id: 'classic-80s-90s',
    title: 'Classic 80s & 90s Legends',
    subtitle: 'Timeless cinema landmarks filmed between 1980 and 1999',
    accent: 'rose',
    focusCenter: { lat: 34, lng: -40, zoom: 2.7 },
    predicate: (loc) => loc.releaseYear >= 1980 && loc.releaseYear <= 1999,
  },
];
