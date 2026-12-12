import type { MediaType } from '../types/location';

export interface TmdbMovieMetadata {
  posterUrl: string | null;
  backdropUrl: string | null;
  overview: string | null;
  rating: number | null;
  youtubeTrailerKey: string | null;
}

const metadataCache = new Map<string, TmdbMovieMetadata>();

interface TmdbSearchResultItem {
  id: number;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string | null;
  vote_average?: number | null;
  release_date?: string;
  first_air_date?: string;
  title?: string;
  name?: string;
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

interface TmdbVideosResponse {
  results?: Array<{
    key?: string;
    site?: string;
    type?: string;
    official?: boolean;
  }>;
}

export async function fetchTmdbMovieMetadata(
  title: string,
  releaseYear?: number,
  mediaType: MediaType = 'movie'
): Promise<TmdbMovieMetadata> {
  const apiKey = import.meta.env.VITE_TMDB_API_KEY?.trim();
  if (!apiKey || mediaType === 'game') {
    return {
      posterUrl: null,
      backdropUrl: null,
      overview: null,
      rating: null,
      youtubeTrailerKey: null,
    };
  }

  const endpointKind = mediaType === 'tv' ? 'tv' : 'movie';
  const cacheKey = `${endpointKind}::${title.toLowerCase().trim()}::${releaseYear ?? 'any'}`;
  const cached = metadataCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const params = new URLSearchParams({
      api_key: apiKey,
      query: title,
      include_adult: 'false',
    });
    if (releaseYear && endpointKind === 'movie') {
      params.set('year', String(releaseYear));
    } else if (releaseYear && endpointKind === 'tv') {
      params.set('first_air_date_year', String(releaseYear));
    }

    let response = await fetch(
      `https://api.themoviedb.org/3/search/${endpointKind}?${params.toString()}`
    );
    let bestMatch: TmdbSearchResultItem | undefined;

    if (response.ok) {
      const data = (await response.json()) as TmdbSearchResponse;
      bestMatch =
        data.results?.find((item) => Boolean(item.poster_path)) ?? data.results?.[0];
    }

    if (!bestMatch && releaseYear) {
      const fallbackParams = new URLSearchParams({
        api_key: apiKey,
        query: title,
        include_adult: 'false',
      });
      response = await fetch(
        `https://api.themoviedb.org/3/search/${endpointKind}?${fallbackParams.toString()}`
      );
      if (response.ok) {
        const fallbackData = (await response.json()) as TmdbSearchResponse;
        bestMatch =
          fallbackData.results?.find((item) => Boolean(item.poster_path)) ??
          fallbackData.results?.[0];
      }
    }

    // Fallback to TV search for anime series if movie search returned nothing
    let resolvedKind: 'movie' | 'tv' = endpointKind;
    if (!bestMatch && mediaType === 'anime') {
      const tvParams = new URLSearchParams({
        api_key: apiKey,
        query: title,
        include_adult: 'false',
      });
      const tvRes = await fetch(`https://api.themoviedb.org/3/search/tv?${tvParams.toString()}`);
      if (tvRes.ok) {
        const tvData = (await tvRes.json()) as TmdbSearchResponse;
        bestMatch = tvData.results?.find((item) => Boolean(item.poster_path)) ?? tvData.results?.[0];
        if (bestMatch) resolvedKind = 'tv';
      }
    }

    let backdropPath = bestMatch?.backdrop_path ?? null;
    let youtubeTrailerKey: string | null = null;

    if (bestMatch?.id) {
      const [imgRes, vidRes] = await Promise.allSettled([
        fetch(
          `https://api.themoviedb.org/3/${resolvedKind}/${bestMatch.id}/images?api_key=${encodeURIComponent(
            apiKey
          )}&include_image_language=en,null`
        ),
        fetch(
          `https://api.themoviedb.org/3/${resolvedKind}/${bestMatch.id}/videos?api_key=${encodeURIComponent(
            apiKey
          )}`
        ),
      ]);

      if (imgRes.status === 'fulfilled' && imgRes.value.ok) {
        const imgData = (await imgRes.value.json()) as TmdbImagesResponse;
        const topStill = imgData.backdrops?.find((b) => Boolean(b.file_path));
        if (topStill?.file_path) {
          backdropPath = topStill.file_path;
        }
      }

      if (vidRes.status === 'fulfilled' && vidRes.value.ok) {
        const vidData = (await vidRes.value.json()) as TmdbVideosResponse;
        const ytVideos = (vidData.results ?? []).filter(
          (v) => v.site?.toLowerCase() === 'youtube' && Boolean(v.key)
        );
        const preferred =
          ytVideos.find((v) => v.type === 'Trailer' && v.official) ??
          ytVideos.find((v) => v.type === 'Trailer') ??
          ytVideos.find((v) => v.type === 'Teaser') ??
          ytVideos[0];
        youtubeTrailerKey = preferred?.key ?? null;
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
      youtubeTrailerKey,
    };

    metadataCache.set(cacheKey, result);
    return result;
  } catch {
    const empty: TmdbMovieMetadata = {
      posterUrl: null,
      backdropUrl: null,
      overview: null,
      rating: null,
      youtubeTrailerKey: null,
    };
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
