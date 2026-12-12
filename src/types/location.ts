export type MediaType = 'movie' | 'tv' | 'anime';

export type AccessStatus = 'public' | 'ticketed' | 'private_exterior';

export type FilterChip = 'All' | 'Shot ≠ Set' | 'Action' | 'Sci-Fi' | 'Drama';

export type MediaFilter = 'All' | 'Movies' | 'TV Shows' | 'Anime';

export type EraFilter =
  | 'All Eras'
  | '70s'
  | '80s'
  | '90s'
  | '2000s'
  | '2010s'
  | '2020s';

export type PassportFilter = 'all' | 'visited' | 'bucketList';

export type MapStyleMode = 'hybrid' | 'roadmap';

export interface FilmingLocation {
  id: string;
  movieTitle: string;
  releaseYear: number;
  mediaType?: MediaType;
  accessStatus?: AccessStatus;
  visitorTip?: string;
  youtubeTrailerUrl?: string;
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

export interface ActiveTour {
  id: string;
  title: string;
  subtitle: string;
  stops: FilmingLocation[];
  totalDistanceKm: number;
}
