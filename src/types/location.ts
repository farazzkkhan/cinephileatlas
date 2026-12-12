export type FilterChip = 'All' | 'Shot ≠ Set' | 'Action' | 'Sci-Fi' | 'Drama';

export type MapStyleMode = 'hybrid' | 'roadmap';

export interface FilmingLocation {
  id: string;
  movieTitle: string;
  releaseYear: number;
  genres: string[];
  realSpot: string;
  realCity: string;
  realCountry: string;
  continent: string;
  movieSetting: string;
  shotDiffersFromSet: boolean;
  isStandIn?: boolean;
  lat: number;
  lng: number;
  sceneNote: string;
  posterAccent: string;
  imdbId?: string;
  wikidataImageUrl?: string;
  wikidataQid?: string;
  sceneStillUrl?: string;
  realLifePhotoUrl?: string;
  tmdbPosterUrl?: string | null;
  tmdbBackdropUrl?: string | null;
  tmdbOverview?: string | null;
  tmdbRating?: number | null;
  isDynamicLookup?: boolean;
  isCommunityPin?: boolean;
  createdAt?: string;
}
