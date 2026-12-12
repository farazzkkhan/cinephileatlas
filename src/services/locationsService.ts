import seedLocations from '../data/filmingLocations.json';
import type { FilmingLocation, FilterChip } from '../types/location';

/**
 * Repository interface designed so the data source can be swapped
 * from local JSON to Firebase Firestore without changing UI components.
 */
export interface LocationsRepository {
  getAll(): Promise<FilmingLocation[]>;
  getByMovie(movieTitle: string): Promise<FilmingLocation[]>;
  search(query: string, filter: FilterChip): Promise<FilmingLocation[]>;
}

const normalizedSeed: FilmingLocation[] = seedLocations as FilmingLocation[];

export function matchesFilter(location: FilmingLocation, filter: FilterChip): boolean {
  if (filter === 'All') return true;
  if (filter === 'Shot ≠ Set') return Boolean(location.shotDiffersFromSet || location.isStandIn);
  return location.genres.includes(filter);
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
