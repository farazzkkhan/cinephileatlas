import { useCallback, useEffect, useMemo, useState } from 'react';
import { locationsService, matchesFilter, matchesQuery } from '../services/locationsService';
import { submissionsService } from '../services/submissionsService';
import type { FilmingLocation, FilterChip } from '../types/location';

function scoreLocationMatch(loc: FilmingLocation, q: string): number {
  const title = loc.movieTitle.toLowerCase();
  const city = loc.realCity.toLowerCase();
  const spot = loc.realSpot.toLowerCase();
  const setting = loc.movieSetting.toLowerCase();

  if (title === q) return 100;
  if (title.startsWith(q)) return 80;
  if (city === q || spot === q) return 70;
  if (title.includes(q)) return 60;
  if (city.startsWith(q) || setting.startsWith(q)) return 50;
  if (spot.includes(q) || setting.includes(q)) return 40;
  return 10;
}

export function useLocations(activeFilter: FilterChip, searchQuery: string) {
  const [seedLocations, setSeedLocations] = useState<FilmingLocation[]>([]);
  const [dynamicLocations, setDynamicLocations] = useState<FilmingLocation[]>([]);
  const [communityLocations, setCommunityLocations] = useState<FilmingLocation[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      locationsService.getAll(),
      submissionsService.getCommunityLocations(),
    ]).then(([seed, community]) => {
      if (active) {
        setSeedLocations(seed);
        setCommunityLocations(community);
        setIsLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const addLocations = useCallback((incoming: FilmingLocation[]) => {
    if (incoming.length === 0) return;
    setDynamicLocations((prev) => {
      const existingIds = new Set(prev.map((l) => l.id));
      const additions = incoming.filter((loc) => !existingIds.has(loc.id));
      return additions.length > 0 ? [...additions, ...prev] : prev;
    });
  }, []);

  const addCommunityLocation = useCallback((location: FilmingLocation) => {
    setCommunityLocations((prev) => [location, ...prev.filter((l) => l.id !== location.id)]);
  }, []);

  const allLocations = useMemo(() => {
    const merged: FilmingLocation[] = [];
    const seen = new Set<string>();

    for (const group of [communityLocations, dynamicLocations, seedLocations]) {
      for (const loc of group) {
        if (!seen.has(loc.id)) {
          seen.add(loc.id);
          merged.push(loc);
        }
      }
    }
    return merged;
  }, [communityLocations, dynamicLocations, seedLocations]);

  const filteredLocations = useMemo(
    () => allLocations.filter((loc) => matchesFilter(loc, activeFilter)),
    [allLocations, activeFilter]
  );

  const searchSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];

    const matches = allLocations.filter((loc) => matchesQuery(loc, q));
    matches.sort((a, b) => scoreLocationMatch(b, q) - scoreLocationMatch(a, q));
    return matches.slice(0, 8);
  }, [allLocations, searchQuery]);

  const getSiblingLocations = useCallback(
    (selected: FilmingLocation | null): FilmingLocation[] => {
      if (!selected) return [];
      const targetTitle = selected.movieTitle.toLowerCase();
      return allLocations.filter(
        (loc) => loc.movieTitle.toLowerCase() === targetTitle && loc.id !== selected.id
      );
    },
    [allLocations]
  );

  return {
    allLocations,
    filteredLocations,
    searchSuggestions,
    getSiblingLocations,
    addLocations,
    addCommunityLocation,
    isLoading,
  };
}
