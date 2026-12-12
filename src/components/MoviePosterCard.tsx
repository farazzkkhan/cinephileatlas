import { useState } from 'react';
import { Film, Gamepad2 } from 'lucide-react';
import type { FilmingLocation } from '../types/location';
import { getMediaPinStyle, normalizeMediaType } from '../utils/mediaPinStyle';

interface MoviePosterCardProps {
  location: FilmingLocation;
  tmdbPosterUrl?: string | null;
}

export function MoviePosterCard({ location, tmdbPosterUrl }: MoviePosterCardProps) {
  const [tmdbFailed, setTmdbFailed] = useState(false);
  const [wikiFailed, setWikiFailed] = useState(false);

  const effectiveTmdb = !tmdbFailed ? (tmdbPosterUrl ?? location.tmdbPosterUrl ?? null) : null;
  const effectiveWiki = !wikiFailed ? (location.wikidataImageUrl ?? null) : null;
  const activeUrl = effectiveTmdb || effectiveWiki;

  if (activeUrl) {
    return (
      <div className="shrink-0 w-24 h-36 rounded-xl overflow-hidden shadow-md bg-slate-900 border border-slate-200/80">
        <img
          src={activeUrl}
          alt={`${location.movieTitle} poster`}
          onError={() => {
            if (effectiveTmdb && activeUrl === effectiveTmdb) {
              setTmdbFailed(true);
            } else {
              setWikiFailed(true);
            }
          }}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  const mediaType = normalizeMediaType(location.mediaType);
  const accentColor = location.posterAccent || getMediaPinStyle(mediaType).fill;

  return (
    <div
      style={{
        background: `linear-gradient(145deg, ${accentColor} 0%, #0f172a 100%)`,
      }}
      className="shrink-0 w-24 h-36 rounded-xl overflow-hidden shadow-md border border-white/15 p-2.5 flex flex-col justify-between text-white relative"
    >
      <div className="flex items-center justify-between text-white/75">
        {mediaType === 'game' ? (
          <Gamepad2 className="w-4 h-4" />
        ) : (
          <Film className="w-4 h-4" />
        )}
        <span className="text-[10px] font-bold tracking-wider px-1.5 py-0.5 rounded bg-black/30">
          {location.releaseYear}
        </span>
      </div>

      <div className="space-y-1">
        <div className="text-[11px] font-bold leading-tight line-clamp-3 tracking-tight drop-shadow-xs">
          {location.movieTitle}
        </div>
        <div className="text-[9px] uppercase tracking-widest text-white/70 truncate">
          {location.genres[0] ?? 'Film'}
        </div>
      </div>
    </div>
  );
}
