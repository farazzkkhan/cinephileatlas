export interface TmdbMovieMetadata {
  posterUrl: string | null;
  backdropUrl: string | null;
  overview: string | null;
  rating: number | null;
}

const metadataCache = new Map<string, TmdbMovieMetadata>();

interface TmdbSearchResultItem {
  id: number;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string | null;
  vote_average?: number | null;
  release_date?: string;
  title?: string;
}

interface TmdbSearchResponse {
  results?: TmdbSearchResultItem[];
}

interface TmdbImagesResponse {
  backdrops?: Array<{
    file_path?: string | null;
    vote_average?: number;
    width?: number;
  }>;
}

export async function fetchTmdbMovieMetadata(
  movieTitle: string,
  releaseYear?: number
): Promise<TmdbMovieMetadata> {
  const apiKey = import.meta.env.VITE_TMDB_API_KEY?.trim();
  if (!apiKey) {
    return { posterUrl: null, backdropUrl: null, overview: null, rating: null };
  }

  const cacheKey = `${movieTitle.toLowerCase().trim()}::${releaseYear ?? 'any'}`;
  const cached = metadataCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const params = new URLSearchParams({
      api_key: apiKey,
      query: movieTitle,
      include_adult: 'false',
    });
    if (releaseYear) {
      params.set('year', String(releaseYear));
    }

    const response = await fetch(`https://api.themoviedb.org/3/search/movie?${params.toString()}`);
    let bestMatch: TmdbSearchResultItem | undefined;

    if (response.ok) {
      const data = (await response.json()) as TmdbSearchResponse;
      bestMatch =
        data.results?.find((item) => Boolean(item.poster_path)) ?? data.results?.[0];
    }

    if (!bestMatch && releaseYear) {
      const fallbackParams = new URLSearchParams({
        api_key: apiKey,
        query: movieTitle,
        include_adult: 'false',
      });
      const fallbackRes = await fetch(
        `https://api.themoviedb.org/3/search/movie?${fallbackParams.toString()}`
      );
      if (fallbackRes.ok) {
        const fallbackData = (await fallbackRes.json()) as TmdbSearchResponse;
        bestMatch =
          fallbackData.results?.find((item) => Boolean(item.poster_path)) ??
          fallbackData.results?.[0];
      }
    }

    let backdropPath = bestMatch?.backdrop_path ?? null;

    // Fetch /movie/{id}/images for higher-variety real movie stills/backdrops
    if (bestMatch?.id) {
      try {
        const imgRes = await fetch(
          `https://api.themoviedb.org/3/movie/${bestMatch.id}/images?api_key=${encodeURIComponent(
            apiKey
          )}&include_image_language=en,null`
        );
        if (imgRes.ok) {
          const imgData = (await imgRes.json()) as TmdbImagesResponse;
          const topStill = imgData.backdrops?.find((b) => Boolean(b.file_path));
          if (topStill?.file_path) {
            backdropPath = topStill.file_path;
          }
        }
      } catch {
        // Keep search backdrop_path fallback
      }
    }

    const result: TmdbMovieMetadata = {
      posterUrl: bestMatch?.poster_path
        ? `https://image.tmdb.org/t/p/w500${bestMatch.poster_path}`
        : null,
      backdropUrl: backdropPath ? `https://image.tmdb.org/t/p/w780${backdropPath}` : null,
      overview: bestMatch?.overview?.trim() || null,
      rating:
        typeof bestMatch?.vote_average === 'number' && bestMatch.vote_average > 0
          ? Number(bestMatch.vote_average.toFixed(1))
          : null,
    };

    metadataCache.set(cacheKey, result);
    return result;
  } catch {
    const empty = { posterUrl: null, backdropUrl: null, overview: null, rating: null };
    metadataCache.set(cacheKey, empty);
    return empty;
  }
}

export async function fetchMoviePosterUrl(
  movieTitle: string,
  releaseYear: number
): Promise<string | null> {
  const meta = await fetchTmdbMovieMetadata(movieTitle, releaseYear);
  return meta.posterUrl;
}
