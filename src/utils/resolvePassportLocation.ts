import { normalizeLocation } from '../services/locationsService';
import type { FilmingLocation } from '../types/location';

/**
 * Builds a fast lookup index mapping normalized static/seed locations AND
 * Supabase community_locations by id, prefixed `community-<id>`, and bare row id.
 */
export function buildResolvedLocationIndex(
  allLocations: FilmingLocation[],
  extraCommunityLocations: FilmingLocation[] = []
): Map<string, FilmingLocation> {
  const index = new Map<string, FilmingLocation>();

  const register = (rawLoc: FilmingLocation) => {
    const loc = normalizeLocation(rawLoc);
    index.set(loc.id, loc);
    if (loc.communityRowId) {
      index.set(loc.communityRowId, loc);
      index.set(`community-${loc.communityRowId}`, loc);
    } else if (loc.id.startsWith('community-')) {
      index.set(loc.id.replace(/^community-/, ''), loc);
    }
  };

  for (const loc of allLocations) register(loc);
  for (const loc of extraCommunityLocations) register(loc);
  return index;
}

/**
 * Resolves a passport_entries.location_id against filmingLocations.json and
 * loaded Supabase community_locations (handling both prefixed and bare IDs).
 */
export function resolvePassportLocation(
  locationId: string,
  allLocations: FilmingLocation[],
  extraCommunityLocations: FilmingLocation[] = []
): FilmingLocation | null {
  if (!locationId) return null;
  const trimmed = locationId.trim();
  const bare = trimmed.replace(/^community-/, '');

  const searchSources = [extraCommunityLocations, allLocations];
  for (const source of searchSources) {
    const match = source.find(
      (loc) =>
        loc.id === trimmed ||
        loc.id === bare ||
        loc.id === `community-${bare}` ||
        loc.communityRowId === bare
    );
    if (match) {
      return normalizeLocation(match);
    }
  }

  return null;
}
