import seedLocations from '../data/filmingLocations.json';
import type {
  EraFilter,
  FilmingLocation,
  FilterChip,
  MediaFilter,
  PassportFilter,
} from '../types/location';
import { normalizeMediaType } from '../utils/mediaPinStyle';

/**
 * Repository interface designed so the data source can be swapped
 * from local JSON to Firebase Firestore without changing UI components.
 */
export interface LocationsRepository {
  getAll(): Promise<FilmingLocation[]>;
  getByMovie(movieTitle: string): Promise<FilmingLocation[]>;
  search(query: string, filter: FilterChip): Promise<FilmingLocation[]>;
}

export function normalizeLocation(loc: FilmingLocation): FilmingLocation {
  return {
    ...loc,
    mediaType: normalizeMediaType(loc.mediaType),
    accessStatus: loc.accessStatus ?? 'public',
    movieSetting: loc.movieSetting || loc.fictionalLocation || loc.realCity,
  };
}

const normalizedSeed: FilmingLocation[] = (seedLocations as FilmingLocation[]).map(
  normalizeLocation
);

export function matchesFilter(location: FilmingLocation, filter: FilterChip): boolean {
  if (filter === 'All') return true;
  if (filter === 'Shot ≠ Set') return Boolean(location.shotDiffersFromSet || location.isStandIn);
  return location.genres.includes(filter);
}

export function matchesMediaFilter(location: FilmingLocation, mediaFilter: MediaFilter): boolean {
  if (mediaFilter === 'All') return true;
  const type = normalizeMediaType(location.mediaType);
  if (mediaFilter === 'Movies') return type === 'movie';
  if (mediaFilter === 'TV Shows') return type === 'tv';
  if (mediaFilter === 'Anime') return type === 'anime';
  if (mediaFilter === 'Games') return type === 'game';
  return true;
}

export function matchesEraFilter(location: FilmingLocation, eraFilter: EraFilter): boolean {
  if (eraFilter === 'All Eras') return true;
  const y = location.releaseYear;
  switch (eraFilter) {
    case '70s':
      return y >= 1970 && y <= 1979;
    case '80s':
      return y >= 1980 && y <= 1989;
    case '90s':
      return y >= 1990 && y <= 1999;
    case '2000s':
      return y >= 2000 && y <= 2009;
    case '2010s':
      return y >= 2010 && y <= 2019;
    case '2020s':
      return y >= 2020 && y <= 2029;
    default:
      return true;
  }
}

export function matchesPassportFilter(
  location: FilmingLocation,
  passportFilter: PassportFilter,
  visitedSet: Set<string>,
  bucketListSet: Set<string>
): boolean {
  if (passportFilter === 'all') return true;
  if (passportFilter === 'visited') return visitedSet.has(location.id);
  if (passportFilter === 'bucketList') return bucketListSet.has(location.id);
  return true;
}

export function matchesQuery(location: FilmingLocation, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;

  return (
    location.movieTitle.toLowerCase().includes(q) ||
    location.realCity.toLowerCase().includes(q) ||
    location.realCountry.toLowerCase().includes(q) ||
    location.realSpot.toLowerCase().includes(q) ||
    location.movieSetting.toLowerCase().includes(q) ||
    (location.fictionalLocation?.toLowerCase().includes(q) ?? false) ||
    location.continent.toLowerCase().includes(q)
  );
}

class LocalJsonLocationsRepository implements LocationsRepository {
  async getAll(): Promise<FilmingLocation[]> {
    return normalizedSeed;
  }

  async getByMovie(movieTitle: string): Promise<FilmingLocation[]> {
    return normalizedSeed.filter(
      (loc) => loc.movieTitle.toLowerCase() === movieTitle.toLowerCase()
    );
  }

  async search(query: string, filter: FilterChip): Promise<FilmingLocation[]> {
    return normalizedSeed.filter(
      (loc) => matchesFilter(loc, filter) && matchesQuery(loc, query)
    );
  }
}

export const locationsService: LocationsRepository = new LocalJsonLocationsRepository();
