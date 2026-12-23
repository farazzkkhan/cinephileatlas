export type MediaType = 'movie' | 'tv' | 'anime' | 'game';

export type AccessStatus = 'public' | 'ticketed' | 'private_exterior';

export type FilterChip = 'All' | 'Shot ≠ Set' | 'Action' | 'Sci-Fi' | 'Drama';

export type MediaFilter = 'All' | 'Movies' | 'TV Shows' | 'Anime' | 'Games';

export type EraFilter =
  | 'All Eras'
  | '70s'
  | '80s'
  | '90s'
  | '2000s'
  | '2010s'
  | '2020s';

export type PassportFilter = 'all' | 'visited' | 'bucketList';

export type MapStyleMode = 'cinema-dark' | 'classic-atlas';

export type CollectionId =
  | 'gta6-leonida'
  | 'shot-set-illusions'
  | 'anime-japan'
  | 'scifi-superhero'
  | 'classic-80s-90s';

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
  fictionalLocation?: string;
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
  proofImageUrl?: string;
  sceneVerified?: boolean;
  realLifePhotoUrl?: string;
  tmdbPosterUrl?: string | null;
  tmdbBackdropUrl?: string | null;
  tmdbOverview?: string | null;
  tmdbRating?: number | null;
  isDynamicLookup?: boolean;
  isCommunityPin?: boolean;
  isCommunity?: boolean;
  isHidden?: boolean;
  communityRowId?: string;
  submittedBy?: string;
  submittedByUsername?: string | null;
  createdAt?: string;
}

export interface ActiveTour {
  id: string;
  title: string;
  subtitle: string;
  stops: FilmingLocation[];
  totalDistanceKm: number;
}

export interface AddLocationPrefill {
  title: string;
  releaseYear?: number;
  mediaType?: MediaType;
  posterUrl?: string | null;
}
