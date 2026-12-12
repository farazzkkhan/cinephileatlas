import type { FilmingLocation } from '../types/location';
import { MediaPoster } from './MediaPoster';

interface MoviePosterCardProps {
  location: FilmingLocation;
  tmdbPosterUrl?: string | null;
}

export function MoviePosterCard({ location, tmdbPosterUrl }: MoviePosterCardProps) {
  return (
    <MediaPoster
      title={location.movieTitle}
      mediaType={location.mediaType}
      releaseYear={location.releaseYear}
      genre={location.genres[0]}
      proofImageUrl={location.proofImageUrl}
      posterUrl={tmdbPosterUrl ?? location.tmdbPosterUrl}
      imageUrl={location.wikidataImageUrl}
      variant="poster"
    />
  );
}
