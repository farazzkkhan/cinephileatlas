import { useCallback, useEffect, useMemo, useState } from 'react';
import { CURATED_COLLECTIONS } from '../data/collections';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  fetchCommunityLocations,
  mapCommunityRowToLocation,
  type CommunityLocationRow,
} from '../services/communityLocationsService';
import {
  locationsService,
  matchesEraFilter,
  matchesFilter,
  matchesMediaFilter,
  matchesPassportFilter,
  matchesQuery,
} from '../services/locationsService';
import { submissionsService } from '../services/submissionsService';
import type {
  CollectionId,
  EraFilter,
  FilmingLocation,
  FilterChip,
  MediaFilter,
  PassportFilter,
} from '../types/location';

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

export interface UseLocationsOptions {
  activeFilter: FilterChip;
  mediaFilter: MediaFilter;
  eraFilter: EraFilter;
  passportFilter: PassportFilter;
  activeCollectionId: CollectionId | null;
  visitedIds: string[];
  bucketListIds: string[];
  searchQuery: string;
}

export function useLocations({
  activeFilter,
  mediaFilter,
  eraFilter,
  passportFilter,
  activeCollectionId,
  visitedIds,
  bucketListIds,
  searchQuery,
}: UseLocationsOptions) {
  const [seedLocations, setSeedLocations] = useState<FilmingLocation[]>([]);
  const [dynamicLocations, setDynamicLocations] = useState<FilmingLocation[]>([]);
  const [communityLocations, setCommunityLocations] = useState<FilmingLocation[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const communityFetch = isSupabaseConfigured
      ? fetchCommunityLocations()
      : submissionsService.getCommunityLocations();

    Promise.all([locationsService.getAll(), communityFetch]).then(([seed, community]) => {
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

  // Subscribe to live INSERT / DELETE events on public.community_locations
  useEffect(() => {
    if (!supabase || !isSupabaseConfigured) return;
    const client = supabase;

    const channel = client
      .channel('community-locations-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'community_locations' },
        (payload) => {
          const row = payload.new as CommunityLocationRow | null;
          if (!row?.id || row.is_hidden) return;
          const mapped = mapCommunityRowToLocation(row);
          setCommunityLocations((prev) => [mapped, ...prev.filter((l) => l.id !== mapped.id)]);
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'community_locations' },
        (payload) => {
          const row = payload.new as CommunityLocationRow | null;
          if (!row?.id) return;
          const rawId = String(row.id);
          const prefixed = rawId.startsWith('community-') ? rawId : `community-${rawId}`;
          if (row.is_hidden) {
            setCommunityLocations((prev) =>
              prev.filter(
                (l) => l.id !== rawId && l.id !== prefixed && l.communityRowId !== rawId
              )
            );
          } else {
            const mapped = mapCommunityRowToLocation(row);
            setCommunityLocations((prev) => [mapped, ...prev.filter((l) => l.id !== mapped.id)]);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'community_locations' },
        (payload) => {
          const oldId = (payload.old as { id?: string } | null)?.id;
          if (!oldId) return;
          const prefixed = oldId.startsWith('community-') ? oldId : `community-${oldId}`;
          setCommunityLocations((prev) =>
            prev.filter((l) => l.id !== oldId && l.id !== prefixed && l.communityRowId !== oldId)
          );
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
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

  const removeCommunityLocation = useCallback((locationId: string) => {
    const bareId = locationId.replace(/^community-/, '');
    setCommunityLocations((prev) =>
      prev.filter(
        (l) => l.id !== locationId && l.id !== bareId && l.communityRowId !== bareId
      )
    );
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

  const visitedSet = useMemo(() => new Set(visitedIds), [visitedIds]);
  const bucketListSet = useMemo(() => new Set(bucketListIds), [bucketListIds]);

  const activeCollection = useMemo(
    () => CURATED_COLLECTIONS.find((c) => c.id === activeCollectionId) ?? null,
    [activeCollectionId]
  );

  const filteredLocations = useMemo(
    () =>
      allLocations.filter(
        (loc) =>
          matchesFilter(loc, activeFilter) &&
          matchesMediaFilter(loc, mediaFilter) &&
          matchesEraFilter(loc, eraFilter) &&
          matchesPassportFilter(loc, passportFilter, visitedSet, bucketListSet) &&
          (!activeCollection || activeCollection.predicate(loc))
      ),
    [
      allLocations,
      activeFilter,
      mediaFilter,
      eraFilter,
      passportFilter,
      visitedSet,
      bucketListSet,
      activeCollection,
    ]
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

  const getCityLocations = useCallback(
    (city: string): FilmingLocation[] => {
      const target = city.trim().toLowerCase();
      if (!target) return [];
      return allLocations.filter((loc) => loc.realCity.toLowerCase() === target);
    },
    [allLocations]
  );

  const getTitleLocations = useCallback(
    (title: string): FilmingLocation[] => {
      const target = title.trim().toLowerCase();
      if (!target) return [];
      return allLocations.filter((loc) => loc.movieTitle.toLowerCase() === target);
    },
    [allLocations]
  );

  const topTourCities = useMemo(() => {
    const counts = new Map<string, { city: string; country: string; count: number }>();
    for (const loc of allLocations) {
      const key = loc.realCity.trim().toLowerCase();
      if (!key) continue;
      const existing = counts.get(key);
      if (!existing) {
        counts.set(key, { city: loc.realCity, country: loc.realCountry, count: 1 });
      } else {
        existing.count += 1;
      }
    }

    const featured = ['London', 'New York', 'Paris', 'Tokyo', 'Los Angeles', 'Chicago', 'Rome'];
    const result: Array<{ city: string; country: string; count: number }> = [];
    const used = new Set<string>();

    for (const name of featured) {
      const entry = counts.get(name.toLowerCase());
      if (entry && entry.count >= 2) {
        result.push(entry);
        used.add(name.toLowerCase());
      }
    }

    const remaining = Array.from(counts.entries())
      .filter(([k, v]) => !used.has(k) && v.count >= 2)
      .sort((a, b) => b[1].count - a[1].count)
      .map(([, v]) => v);

    return [...result, ...remaining].slice(0, 8);
  }, [allLocations]);

  return {
    allLocations,
    filteredLocations,
    searchSuggestions,
    getSiblingLocations,
    getCityLocations,
    getTitleLocations,
    topTourCities,
    addLocations,
    addCommunityLocation,
    removeCommunityLocation,
    isLoading,
  };
}
