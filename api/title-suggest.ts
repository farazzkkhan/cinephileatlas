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

interface TmdbMultiItem {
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

function getEnv(): Record<string, string | undefined> {
  return (
    (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } })
      .process?.env ?? {}
  );
}

function extractQueryParam(req: ApiRequest, key: string): string {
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

function parseYear(dateStr?: string): number | null {
  if (!dateStr || dateStr.length < 4) return null;
  const yr = Number(dateStr.slice(0, 4));
  return Number.isInteger(yr) && yr >= 1880 && yr <= 2035 ? yr : null;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const env = getEnv();
  const apiKey = env.TMDB_API_KEY?.trim() ?? '';
  const readToken = env.TMDB_READ_TOKEN?.trim() ?? '';

  if (!apiKey && !readToken) {
    res.status(503).json({ results: [], configured: false });
    return;
  }

  const query = extractQueryParam(req, 'q').trim();
  if (query.length < 2) {
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    res.status(200).json({ results: [] });
    return;
  }

  const params = new URLSearchParams({
    query,
    include_adult: 'false',
    language: 'en-US',
    page: '1',
  });
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (readToken) {
    headers.Authorization = `Bearer ${readToken}`;
  } else {
    params.set('api_key', apiKey);
  }

  try {
    const tmdbRes = await fetch(
      `https://api.themoviedb.org/3/search/multi?${params.toString()}`,
      { headers }
    );

    if (!tmdbRes.ok) {
      res.status(200).json({ results: [] });
      return;
    }

    const payload = (await tmdbRes.json()) as { results?: TmdbMultiItem[] };
    const normalized = (payload.results ?? [])
      .filter((item) => item.media_type === 'movie' || item.media_type === 'tv')
      .slice(0, 6)
      .map((item) => {
        const tmdbMediaType: 'movie' | 'tv' = item.media_type === 'tv' ? 'tv' : 'movie';
        const isAnime =
          item.original_language === 'ja' &&
          Array.isArray(item.genre_ids) &&
          item.genre_ids.includes(16);
        const mediaType: 'movie' | 'tv' | 'anime' = isAnime ? 'anime' : tmdbMediaType;
        const title =
          item.title?.trim() ||
          item.name?.trim() ||
          item.original_title?.trim() ||
          item.original_name?.trim() ||
          'Untitled';
        const originalTitle =
          item.original_title?.trim() || item.original_name?.trim() || title;
        const year = parseYear(item.release_date || item.first_air_date);

        return {
          tmdbId: item.id,
          title,
          originalTitle,
          mediaType,
          tmdbMediaType,
          year,
          posterUrl: item.poster_path
            ? `https://image.tmdb.org/t/p/w342${item.poster_path}`
            : null,
          tmdbRating:
            typeof item.vote_average === 'number' && item.vote_average > 0
              ? Number(item.vote_average.toFixed(1))
              : null,
          voteCount: typeof item.vote_count === 'number' ? item.vote_count : 0,
        };
      });

    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    res.status(200).json({ results: normalized });
  } catch {
    res.status(200).json({ results: [] });
  }
}
