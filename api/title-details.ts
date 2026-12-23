interface ApiRequest {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
  url?: string;
}

interface ApiResponse {
  status(code: number): ApiResponse;
  setHeader(name: string, value: string): ApiResponse;
  json(body: unknown): void;
}

interface TmdbSearchItem {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  vote_count?: number;
}

interface TmdbDetailResponse {
  id: number;
  overview?: string | null;
  poster_path?: string | null;
  vote_average?: number | null;
  vote_count?: number | null;
  imdb_id?: string | null;
  external_ids?: {
    imdb_id?: string | null;
  };
}

interface OmdbResponse {
  Response?: string;
  imdbRating?: string;
  imdbVotes?: string;
}

function getEnv(): Record<string, string | undefined> {
  return (
    (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } })
      .process?.env ?? {}
  );
}

function getParam(req: ApiRequest, key: string): string {
  const raw = req.query?.[key];
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw) && raw[0]) return raw[0];
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      return parsed.searchParams.get(key) ?? '';
    } catch {
      return '';
    }
  }
  return '';
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isConfidentTitleMatch(
  item: TmdbSearchItem,
  targetTitle: string,
  targetYear: number | null
): boolean {
  const needle = normalizeText(targetTitle);
  if (!needle) return false;
  const candidates = [
    item.title,
    item.name,
    item.original_title,
    item.original_name,
  ]
    .filter((v): v is string => Boolean(v))
    .map(normalizeText);

  const exactOrPrefix = candidates.some(
    (c) => c === needle || c.startsWith(needle) || needle.startsWith(c)
  );
  if (!exactOrPrefix) return false;

  if (targetYear) {
    const dateStr = item.release_date || item.first_air_date;
    if (dateStr && dateStr.length >= 4) {
      const yr = Number(dateStr.slice(0, 4));
      if (Number.isInteger(yr) && Math.abs(yr - targetYear) > 2) {
        return false;
      }
    }
  }
  return true;
}

async function fetchTmdbJson<T>(
  path: string,
  params: URLSearchParams,
  apiKey: string,
  readToken: string
): Promise<T | null> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (readToken) {
    headers.Authorization = `Bearer ${readToken}`;
  } else {
    params.set('api_key', apiKey);
  }
  const response = await fetch(`https://api.themoviedb.org/3${path}?${params.toString()}`, {
    headers,
  });
  if (!response.ok) return null;
  return (await response.json()) as T;
}

async function findTmdbMatchByTitle(
  title: string,
  year: number | null,
  mediaType: string,
  apiKey: string,
  readToken: string
): Promise<{ tmdbId: number; tmdbMediaType: 'movie' | 'tv' } | null> {
  const primaryKind: 'movie' | 'tv' = mediaType === 'tv' ? 'tv' : 'movie';
  const kindsToTry: Array<'movie' | 'tv'> =
    mediaType === 'anime' ? ['movie', 'tv'] : [primaryKind];

  for (const kind of kindsToTry) {
    const params = new URLSearchParams({
      query: title,
      include_adult: 'false',
      language: 'en-US',
    });
    if (year) {
      params.set(kind === 'movie' ? 'year' : 'first_air_date_year', String(year));
    }

    let data = await fetchTmdbJson<{ results?: TmdbSearchItem[] }>(
      `/search/${kind}`,
      params,
      apiKey,
      readToken
    );

    if ((!data?.results || data.results.length === 0) && year) {
      const retryParams = new URLSearchParams({
        query: title,
        include_adult: 'false',
        language: 'en-US',
      });
      data = await fetchTmdbJson<{ results?: TmdbSearchItem[] }>(
        `/search/${kind}`,
        retryParams,
        apiKey,
        readToken
      );
    }

    const match = (data?.results ?? []).find((item) =>
      isConfidentTitleMatch(item, title, year)
    );
    if (match?.id) {
      return { tmdbId: match.id, tmdbMediaType: kind };
    }
  }

  return null;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const env = getEnv();
  const apiKey = env.TMDB_API_KEY?.trim() ?? '';
  const readToken = env.TMDB_READ_TOKEN?.trim() ?? '';
  const omdbKey = env.OMDB_API_KEY?.trim() ?? '';

  if (!apiKey && !readToken) {
    res.status(503).json({ details: null, configured: false });
    return;
  }

  const mediaTypeParam = getParam(req, 'mediaType').trim().toLowerCase();
  if (mediaTypeParam === 'game') {
    res.setHeader('Cache-Control', 'public, s-maxage=604800, stale-while-revalidate=2592000');
    res.status(200).json({ details: null });
    return;
  }

  const rawId = Number(getParam(req, 'tmdbId'));
  const rawTmdbMedia = getParam(req, 'tmdbMediaType').trim().toLowerCase();
  const titleParam = getParam(req, 'title').trim();
  const yearNum = Number(getParam(req, 'year'));
  const targetYear =
    Number.isInteger(yearNum) && yearNum >= 1880 && yearNum <= 2035 ? yearNum : null;

  try {
    let resolvedId: number | null = Number.isInteger(rawId) && rawId > 0 ? rawId : null;
    let resolvedMediaType: 'movie' | 'tv' = rawTmdbMedia === 'tv' ? 'tv' : 'movie';

    if (!resolvedId) {
      if (!titleParam) {
        res.status(200).json({ details: null });
        return;
      }
      const match = await findTmdbMatchByTitle(
        titleParam,
        targetYear,
        mediaTypeParam || 'movie',
        apiKey,
        readToken
      );
      if (!match) {
        res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
        res.status(200).json({ details: null });
        return;
      }
      resolvedId = match.tmdbId;
      resolvedMediaType = match.tmdbMediaType;
    }

    const detailParams = new URLSearchParams({
      append_to_response: 'external_ids',
      language: 'en-US',
    });
    const tmdbData = await fetchTmdbJson<TmdbDetailResponse>(
      `/${resolvedMediaType}/${resolvedId}`,
      detailParams,
      apiKey,
      readToken
    );

    if (!tmdbData) {
      res.status(200).json({ details: null });
      return;
    }

    const imdbId = tmdbData.external_ids?.imdb_id ?? tmdbData.imdb_id ?? null;
    const tmdbRating =
      typeof tmdbData.vote_average === 'number' && tmdbData.vote_average > 0
        ? Number(tmdbData.vote_average.toFixed(1))
        : null;
    const voteCount = typeof tmdbData.vote_count === 'number' ? tmdbData.vote_count : 0;
    const posterUrl = tmdbData.poster_path
      ? `https://image.tmdb.org/t/p/w500${tmdbData.poster_path}`
      : null;
    const overview = tmdbData.overview?.trim() || null;
    const imdbUrl = imdbId ? `https://www.imdb.com/title/${imdbId}` : null;
    const letterboxdUrl =
      resolvedMediaType === 'movie' ? `https://letterboxd.com/tmdb/${resolvedId}` : null;

    let imdbRating: number | null = null;
    let imdbVotes: string | null = null;

    if (omdbKey && imdbId) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      try {
        const omdbRes = await fetch(
          `https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&apikey=${encodeURIComponent(
            omdbKey
          )}`,
          { signal: controller.signal }
        );
        if (omdbRes.ok) {
          const omdbData = (await omdbRes.json()) as OmdbResponse;
          if (omdbData.Response === 'True' && omdbData.imdbRating && omdbData.imdbRating !== 'N/A') {
            const parsedRating = Number(omdbData.imdbRating);
            if (Number.isFinite(parsedRating) && parsedRating > 0) {
              imdbRating = parsedRating;
              imdbVotes =
                omdbData.imdbVotes && omdbData.imdbVotes !== 'N/A' ? omdbData.imdbVotes : null;
            }
          }
        }
      } catch {
        // Ignore OMDb timeout/errors; keep imdbRating null cleanly
      } finally {
        clearTimeout(timeoutId);
      }
    }

    res.setHeader('Cache-Control', 'public, s-maxage=604800, stale-while-revalidate=2592000');
    res.status(200).json({
      details: {
        tmdbId: resolvedId,
        tmdbMediaType: resolvedMediaType,
        imdbId,
        imdbRating,
        imdbVotes,
        tmdbRating,
        voteCount,
        posterUrl,
        overview,
        imdbUrl,
        letterboxdUrl,
      },
    });
  } catch {
    res.status(200).json({ details: null });
  }
}
