import type { MediaType } from '../types/location';
import { normalizeMediaType } from '../utils/mediaPinStyle';

const POSTER_CACHE_KEY = 'cinephileatlas_poster_cache_v2';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_CACHE_ENTRIES = 600;

interface CachedPosterEntry {
  url: string | null;
  cachedAt: number;
}

const memoryCache = new Map<string, CachedPosterEntry>();
const pendingRequests = new Map<string, Promise<string | null>>();
let cacheHydrated = false;

function hydrateMemoryCache(): void {
  if (cacheHydrated) return;
  cacheHydrated = true;
  if (typeof localStorage === 'undefined') return;

  try {
    const raw = localStorage.getItem(POSTER_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, CachedPosterEntry>;
    const now = Date.now();
    for (const [k, entry] of Object.entries(parsed)) {
      if (entry && typeof entry.cachedAt === 'number' && now - entry.cachedAt < CACHE_TTL_MS) {
        memoryCache.set(k, entry);
      }
    }
  } catch {
    // ignore malformed localStorage
  }
}

function persistMemoryCache(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const now = Date.now();
    const entries = Array.from(memoryCache.entries()).filter(
      ([, v]) => now - v.cachedAt < CACHE_TTL_MS
    );
    const trimmed = entries.slice(-MAX_CACHE_ENTRIES);
    const out: Record<string, CachedPosterEntry> = {};
    for (const [k, v] of trimmed) {
      out[k] = v;
    }
    localStorage.setItem(POSTER_CACHE_KEY, JSON.stringify(out));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Normalizes external image URLs:
 * - Converts http:// image/Wikimedia URLs to https://
 * - Adds ?width=800 to Wikimedia Special:FilePath links lacking a width parameter
 */
export function normalizeImageUrl(rawUrl?: string | null): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return null;

  let url = trimmed.replace(/^http:\/\//i, 'https://');

  if (
    /wikimedia\.org|wikipedia\.org/i.test(url) &&
    /Special:FilePath/i.test(url) &&
    !/[?&]width=/i.test(url)
  ) {
    url += url.includes('?') ? '&width=800' : '?width=800';
  }

  return url;
}

interface ItunesSearchResult {
  trackName?: string;
  collectionName?: string;
  releaseDate?: string;
  artworkUrl100?: string;
  artworkUrl60?: string;
}

interface ItunesSearchResponse {
  results?: ItunesSearchResult[];
}

async function fetchItunesPoster(
  title: string,
  mediaType: 'movie' | 'tv',
  releaseYear?: number
): Promise<string | null> {
  try {
    const entity = mediaType === 'tv' ? 'tvSeason' : 'movie';
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
      title
    )}&entity=${entity}&limit=5`;
    const res = await fetch(url);
    if (!res.ok) return null;

    const data = (await res.json()) as ItunesSearchResponse;
    const results = data.results ?? [];
    if (results.length === 0) return null;

    const targetTitle = title.trim().toLowerCase();

    let best: ItunesSearchResult | null = null;
    let bestScore = -1;

    for (const item of results) {
      const candidateTitle = (item.trackName || item.collectionName || '').trim().toLowerCase();
      if (!candidateTitle) continue;

      let score = 0;
      if (candidateTitle === targetTitle) score += 50;
      else if (candidateTitle.startsWith(targetTitle)) score += 30;
      else if (candidateTitle.includes(targetTitle) || targetTitle.includes(candidateTitle)) score += 15;

      if (releaseYear && item.releaseDate) {
        const itemYear = Number(item.releaseDate.slice(0, 4));
        if (Number.isFinite(itemYear)) {
          const diff = Math.abs(itemYear - releaseYear);
          if (diff === 0) score += 40;
          else if (diff === 1) score += 20;
          else if (diff <= 3) score += 8;
        }
      }

      if (item.artworkUrl100 || item.artworkUrl60) {
        score += 5;
      }

      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }

    const chosen = best ?? results[0];
    const art = chosen?.artworkUrl100 || chosen?.artworkUrl60;
    if (!art) return null;

    const highRes = art
      .replace(/100x100bb/i, '600x600bb')
      .replace(/60x60bb/i, '600x600bb');

    return normalizeImageUrl(highRes);
  } catch {
    return null;
  }
}

interface WikipediaSummaryResponse {
  title?: string;
  description?: string;
  extract?: string;
  originalimage?: { source?: string };
  thumbnail?: { source?: string };
}

function isRelevantWikipediaSummary(
  data: WikipediaSummaryResponse,
  mediaType: MediaType
): boolean {
  const haystack = `${data.description ?? ''} ${data.extract ?? ''}`.toLowerCase();
  if (!haystack.trim()) return false;

  switch (mediaType) {
    case 'game':
      return /\b(video game|action-adventure|role-playing|rpg|platformer|shooter|racing game|open world|console game)\b/i.test(
        haystack
      );
    case 'anime':
      return /\b(anime|manga|japanese animated|animated series|animated film|studio ghibli)\b/i.test(
        haystack
      );
    case 'tv':
      return /\b(television|tv series|miniseries|sitcom|drama series|streaming series|animated series)\b/i.test(
        haystack
      );
    case 'movie':
    default:
      return /\b(film|movie|motion picture|cinema|directed by|animated feature)\b/i.test(
        haystack
      );
  }
}

async function fetchWikipediaSummaryImage(
  pageTitle: string,
  mediaType: MediaType
): Promise<string | null> {
  try {
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(pageTitle)}`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as WikipediaSummaryResponse;
    if (!isRelevantWikipediaSummary(data, mediaType)) {
      return null;
    }
    return normalizeImageUrl(data.originalimage?.source || data.thumbnail?.source);
  } catch {
    return null;
  }
}

async function fetchWikipediaPoster(
  title: string,
  mediaType: MediaType
): Promise<string | null> {
  const hint =
    mediaType === 'tv'
      ? 'TV series'
      : mediaType === 'anime'
        ? 'anime'
        : mediaType === 'game'
          ? 'video game'
          : 'film';

  const queries = [`${title.trim()} (${hint})`, `${title.trim()} ${hint}`];

  for (const searchQuery of queries) {
    try {
      const openSearchUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
        searchQuery
      )}&limit=3&format=json&origin=*`;
      const res = await fetch(openSearchUrl);
      if (!res.ok) continue;

      const payload = (await res.json()) as [string, string[], string[], string[]];
      const pageTitles = payload?.[1] ?? [];
      for (const pageTitle of pageTitles) {
        if (!pageTitle) continue;
        const img = await fetchWikipediaSummaryImage(pageTitle, mediaType);
        if (img) return img;
      }
    } catch {
      // continue to next query
    }
  }

  return null;
}

export async function resolveMediaPoster(
  title: string,
  rawMediaType: string = 'movie',
  releaseYear?: number
): Promise<string | null> {
  const cleanTitle = title.trim();
  if (!cleanTitle) return null;

  hydrateMemoryCache();

  const mediaType = normalizeMediaType(rawMediaType);
  const cacheKey = `${mediaType}:${cleanTitle.toLowerCase()}:${releaseYear ?? ''}`;
  const now = Date.now();

  const cached = memoryCache.get(cacheKey);
  if (cached && now - cached.cachedAt < CACHE_TTL_MS) {
    return cached.url;
  }

  const existingPromise = pendingRequests.get(cacheKey);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async (): Promise<string | null> => {
    let resolved: string | null = null;

    if (mediaType === 'movie' || mediaType === 'tv') {
      resolved = await fetchItunesPoster(cleanTitle, mediaType, releaseYear);
    }

    if (!resolved) {
      resolved = await fetchWikipediaPoster(cleanTitle, mediaType);
    }

    memoryCache.set(cacheKey, { url: resolved, cachedAt: Date.now() });
    persistMemoryCache();
    return resolved;
  })().finally(() => {
    pendingRequests.delete(cacheKey);
  });

  pendingRequests.set(cacheKey, task);
  return task;
}
