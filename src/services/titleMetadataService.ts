import type { MediaType } from '../types/location';

export interface TitleSuggestion {
  tmdbId: number | null;
  title: string;
  originalTitle: string;
  mediaType: MediaType;
  tmdbMediaType?: 'movie' | 'tv';
  year: number | null;
  posterUrl: string | null;
  tmdbRating: number | null;
  voteCount: number;
}

export interface TitleDetails {
  tmdbId: number | null;
  tmdbMediaType: 'movie' | 'tv';
  imdbId: string | null;
  imdbRating: number | null;
  imdbVotes: string | null;
  tmdbRating: number | null;
  voteCount: number;
  posterUrl: string | null;
  overview: string | null;
  imdbUrl: string | null;
  letterboxdUrl: string | null;
}

interface TmdbMultiRaw {
  id: number;
  media_type?: string;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  original_language?: string;
  genre_ids?: number[];
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  vote_average?: number | null;
  vote_count?: number | null;
}

interface WikidataSearchItem {
  id: string;
  label?: string;
  description?: string;
}

interface CachedDetailEntry {
  details: TitleDetails | null;
  expiresAt: number;
}

const DETAILS_STORAGE_KEY = 'cinephileatlas_title_meta_v2';
const HIT_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MISS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_STORED_DETAILS = 250;

const suggestCache = new Map<string, TitleSuggestion[]>();
const detailsMemoryCache = new Map<string, CachedDetailEntry>();
const pendingDetails = new Map<string, Promise<TitleDetails | null>>();

let storageHydrated = false;

function hydrateDetailsCache(): void {
  if (storageHydrated || typeof window === 'undefined') return;
  storageHydrated = true;
  try {
    const raw = localStorage.getItem(DETAILS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, CachedDetailEntry>;
    const now = Date.now();
    for (const [k, entry] of Object.entries(parsed)) {
      if (entry && typeof entry.expiresAt === 'number' && entry.expiresAt > now) {
        detailsMemoryCache.set(k, entry);
      }
    }
  } catch {
    // Ignore corrupt localStorage entries
  }
}

function persistDetailsCache(): void {
  if (typeof window === 'undefined') return;
  try {
    const now = Date.now();
    const valid = Array.from(detailsMemoryCache.entries())
      .filter(([, entry]) => entry.expiresAt > now)
      .slice(-MAX_STORED_DETAILS);
    localStorage.setItem(DETAILS_STORAGE_KEY, JSON.stringify(Object.fromEntries(valid)));
  } catch {
    // Ignore storage quota errors
  }
}

function parseYear(dateStr?: string): number | null {
  if (!dateStr || dateStr.length < 4) return null;
  const yr = Number(dateStr.slice(0, 4));
  return Number.isInteger(yr) && yr >= 1880 && yr <= 2035 ? yr : null;
}

function normalizeTmdbMulti(items: TmdbMultiRaw[]): TitleSuggestion[] {
  return items
    .filter((item) => item.media_type === 'movie' || item.media_type === 'tv')
    .slice(0, 6)
    .map((item) => {
      const tmdbMediaType: 'movie' | 'tv' = item.media_type === 'tv' ? 'tv' : 'movie';
      const isAnime =
        item.original_language === 'ja' &&
        Array.isArray(item.genre_ids) &&
        item.genre_ids.includes(16);
      const mediaType: MediaType = isAnime ? 'anime' : tmdbMediaType;
      const title =
        item.title?.trim() ||
        item.name?.trim() ||
        item.original_title?.trim() ||
        item.original_name?.trim() ||
        'Untitled';
      const originalTitle = item.original_title?.trim() || item.original_name?.trim() || title;

      return {
        tmdbId: item.id,
        title,
        originalTitle,
        mediaType,
        tmdbMediaType,
        year: parseYear(item.release_date || item.first_air_date),
        posterUrl: item.poster_path ? `https://image.tmdb.org/t/p/w342${item.poster_path}` : null,
        tmdbRating:
          typeof item.vote_average === 'number' && item.vote_average > 0
            ? Number(item.vote_average.toFixed(1))
            : null,
        voteCount: typeof item.vote_count === 'number' ? item.vote_count : 0,
      };
    });
}

async function fetchDirectTmdbSuggestions(
  query: string,
  signal?: AbortSignal
): Promise<TitleSuggestion[]> {
  const apiKey = import.meta.env.VITE_TMDB_API_KEY?.trim();
  if (!apiKey) return [];

  const params = new URLSearchParams({
    api_key: apiKey,
    query,
    include_adult: 'false',
    language: 'en-US',
    page: '1',
  });

  const res = await fetch(`https://api.themoviedb.org/3/search/multi?${params.toString()}`, {
    signal,
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { results?: TmdbMultiRaw[] };
  return normalizeTmdbMulti(data.results ?? []);
}

async function fetchWikidataGameSuggestions(
  query: string,
  signal?: AbortSignal
): Promise<TitleSuggestion[]> {
  try {
    const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
      query
    )}&language=en&limit=4&format=json&origin=*`;
    const res = await fetch(url, { signal });
    if (!res.ok) return [];
    const data = (await res.json()) as { search?: WikidataSearchItem[] };
    const gamePattern = /video game|action-adventure|rpg|role-playing game/i;

    return (data.search ?? [])
      .filter((item) => Boolean(item.label) && gamePattern.test(item.description ?? ''))
      .slice(0, 2)
      .map((item) => ({
        tmdbId: null,
        title: item.label!.trim(),
        originalTitle: item.label!.trim(),
        mediaType: 'game' as const,
        year: null,
        posterUrl: null,
        tmdbRating: null,
        voteCount: 0,
      }));
  } catch {
    return [];
  }
}

export async function suggestTitles(
  query: string,
  signal?: AbortSignal
): Promise<TitleSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const cacheKey = trimmed.toLowerCase();
  const cached = suggestCache.get(cacheKey);
  if (cached) return cached;

  let tmdbResults: TitleSuggestion[] = [];
  let shouldTryClientFallback = false;

  try {
    const res = await fetch(`/api/title-suggest?q=${encodeURIComponent(trimmed)}`, { signal });
    const contentType = res.headers.get('content-type') ?? '';
    if (res.ok && contentType.includes('application/json')) {
      const payload = (await res.json()) as {
        results?: TitleSuggestion[];
        configured?: boolean;
      };
      if (payload.configured === false) {
        shouldTryClientFallback = true;
      } else if (Array.isArray(payload.results)) {
        tmdbResults = payload.results;
      }
    } else {
      shouldTryClientFallback = true;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    shouldTryClientFallback = true;
  }

  if (shouldTryClientFallback && !signal?.aborted) {
    tmdbResults = await fetchDirectTmdbSuggestions(trimmed, signal);
  }

  let combined = [...tmdbResults];
  if (combined.length < 3 && !signal?.aborted) {
    const gameMatches = await fetchWikidataGameSuggestions(trimmed, signal);
    for (const g of gameMatches) {
      if (
        !combined.some((existing) => existing.title.toLowerCase() === g.title.toLowerCase())
      ) {
        combined.push(g);
      }
    }
  }

  combined = combined.slice(0, 6);
  if (!signal?.aborted) {
    suggestCache.set(cacheKey, combined);
  }
  return combined;
}

function normalizeTitleText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchDirectTmdbDetails(params: {
  tmdbId?: number;
  tmdbMediaType?: 'movie' | 'tv';
  title: string;
  year?: number;
  mediaType?: MediaType;
}): Promise<TitleDetails | null> {
  const apiKey = import.meta.env.VITE_TMDB_API_KEY?.trim();
  if (!apiKey || params.mediaType === 'game') return null;

  let resolvedId = params.tmdbId;
  let resolvedMediaType: 'movie' | 'tv' =
    params.tmdbMediaType ?? (params.mediaType === 'tv' ? 'tv' : 'movie');

  if (!resolvedId) {
    const kinds: Array<'movie' | 'tv'> =
      params.mediaType === 'anime' ? ['movie', 'tv'] : [resolvedMediaType];
    const needle = normalizeTitleText(params.title);

    for (const kind of kinds) {
      const searchParams = new URLSearchParams({
        api_key: apiKey,
        query: params.title,
        include_adult: 'false',
        language: 'en-US',
      });
      if (params.year) {
        searchParams.set(kind === 'movie' ? 'year' : 'first_air_date_year', String(params.year));
      }

      let searchRes = await fetch(
        `https://api.themoviedb.org/3/search/${kind}?${searchParams.toString()}`
      );
      let items: TmdbMultiRaw[] = [];
      if (searchRes.ok) {
        const d = (await searchRes.json()) as { results?: TmdbMultiRaw[] };
        items = d.results ?? [];
      }

      if (items.length === 0 && params.year) {
        const retryParams = new URLSearchParams({
          api_key: apiKey,
          query: params.title,
          include_adult: 'false',
          language: 'en-US',
        });
        searchRes = await fetch(
          `https://api.themoviedb.org/3/search/${kind}?${retryParams.toString()}`
        );
        if (searchRes.ok) {
          const d = (await searchRes.json()) as { results?: TmdbMultiRaw[] };
          items = d.results ?? [];
        }
      }

      const confident = items.find((item) => {
        const candidates = [
          item.title,
          item.name,
          item.original_title,
          item.original_name,
        ]
          .filter((v): v is string => Boolean(v))
          .map(normalizeTitleText);
        return candidates.some((c) => c === needle || c.startsWith(needle) || needle.startsWith(c));
      });

      if (confident?.id) {
        resolvedId = confident.id;
        resolvedMediaType = kind;
        break;
      }
    }
  }

  if (!resolvedId) return null;

  const detailRes = await fetch(
    `https://api.themoviedb.org/3/${resolvedMediaType}/${resolvedId}?api_key=${encodeURIComponent(
      apiKey
    )}&append_to_response=external_ids&language=en-US`
  );
  if (!detailRes.ok) return null;

  const data = (await detailRes.json()) as {
    id: number;
    overview?: string | null;
    poster_path?: string | null;
    vote_average?: number | null;
    vote_count?: number | null;
    imdb_id?: string | null;
    external_ids?: { imdb_id?: string | null };
  };

  const imdbId = data.external_ids?.imdb_id ?? data.imdb_id ?? null;
  return {
    tmdbId: resolvedId,
    tmdbMediaType: resolvedMediaType,
    imdbId,
    imdbRating: null,
    imdbVotes: null,
    tmdbRating:
      typeof data.vote_average === 'number' && data.vote_average > 0
        ? Number(data.vote_average.toFixed(1))
        : null,
    voteCount: typeof data.vote_count === 'number' ? data.vote_count : 0,
    posterUrl: data.poster_path ? `https://image.tmdb.org/t/p/w500${data.poster_path}` : null,
    overview: data.overview?.trim() || null,
    imdbUrl: imdbId ? `https://www.imdb.com/title/${imdbId}` : null,
    letterboxdUrl:
      resolvedMediaType === 'movie' ? `https://letterboxd.com/tmdb/${resolvedId}` : null,
  };
}

export async function fetchTitleDetails(params: {
  tmdbId?: number;
  tmdbMediaType?: 'movie' | 'tv';
  title: string;
  year?: number;
  mediaType?: MediaType;
}): Promise<TitleDetails | null> {
  if (params.mediaType === 'game') {
    return null;
  }

  hydrateDetailsCache();
  const cacheKey = params.tmdbId
    ? `id:${params.tmdbMediaType ?? 'movie'}:${params.tmdbId}`
    : `${params.mediaType ?? 'movie'}:${params.title.trim().toLowerCase()}:${params.year ?? ''}`;

  const now = Date.now();
  const cached = detailsMemoryCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.details;
  }

  const inFlight = pendingDetails.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const request = (async (): Promise<TitleDetails | null> => {
    let details: TitleDetails | null = null;
    let shouldTryFallback = false;
    let resolvedFromConfiguredSource = false;

    try {
      const qs = new URLSearchParams();
      if (params.tmdbId) {
        qs.set('tmdbId', String(params.tmdbId));
        qs.set('tmdbMediaType', params.tmdbMediaType ?? (params.mediaType === 'tv' ? 'tv' : 'movie'));
      } else {
        qs.set('title', params.title.trim());
        if (params.year) qs.set('year', String(params.year));
        if (params.mediaType) qs.set('mediaType', params.mediaType);
      }

      const res = await fetch(`/api/title-details?${qs.toString()}`);
      const contentType = res.headers.get('content-type') ?? '';
      if (res.ok && contentType.includes('application/json')) {
        const payload = (await res.json()) as {
          details?: TitleDetails | null;
          configured?: boolean;
        };
        if (payload.configured === false) {
          shouldTryFallback = true;
        } else {
          details = payload.details ?? null;
          resolvedFromConfiguredSource = true;
        }
      } else {
        shouldTryFallback = true;
      }
    } catch {
      shouldTryFallback = true;
    }

    if (shouldTryFallback && import.meta.env.VITE_TMDB_API_KEY?.trim()) {
      try {
        details = await fetchDirectTmdbDetails(params);
        resolvedFromConfiguredSource = true;
      } catch {
        details = null;
      }
    }

    if (details || resolvedFromConfiguredSource) {
      const ttl = details ? HIT_TTL_MS : MISS_TTL_MS;
      detailsMemoryCache.set(cacheKey, {
        details,
        expiresAt: Date.now() + ttl,
      });
      persistDetailsCache();
    }
    return details;
  })().finally(() => {
    pendingDetails.delete(cacheKey);
  });

  pendingDetails.set(cacheKey, request);
  return request;
}
