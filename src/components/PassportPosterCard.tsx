import { memo } from 'react';
import { Award, Camera, Trash2 } from 'lucide-react';
import { normalizeImageUrl } from '../services/posterService';
import type { FilmingLocation } from '../types/location';
import { getMediaPinStyle } from '../utils/mediaPinStyle';
import { MediaPoster } from './MediaPoster';

interface PassportPosterCardProps {
  location: FilmingLocation;
  gpsVerified?: boolean;
  recreatedPhotoUrl?: string | null;
  onClick: () => void;
  onRemove?: () => void;
}

export const PassportPosterCard = memo(function PassportPosterCard({
  location,
  gpsVerified = false,
  recreatedPhotoUrl,
  onClick,
  onRemove,
}: PassportPosterCardProps) {
  const style = getMediaPinStyle(location.mediaType);
  const normalizedRecreated = normalizeImageUrl(recreatedPhotoUrl);

  return (
    <div className="group relative flex flex-col min-w-0">
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left flex flex-col gap-1.5 cursor-pointer focus:outline-none"
      >
        <div className="relative w-full transition-transform duration-200 group-hover:-translate-y-0.5">
          <MediaPoster
            title={location.movieTitle}
            mediaType={location.mediaType}
            releaseYear={location.releaseYear}
            genre={location.genres[0]}
            posterUrl={location.tmdbPosterUrl}
            variant="poster-fluid"
            alt={`${location.movieTitle} poster`}
            imgClassName="group-hover:scale-105 transition-transform duration-300"
          >
            {/* Subtle top/bottom vignette for clean badge legibility */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/35" />

            {/* Top-left category pill */}
            <span className="pointer-events-none absolute top-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-zinc-950/80 backdrop-blur-xs border border-white/10 text-[9px] font-bold uppercase tracking-wider text-zinc-100">
              <span
                style={{ backgroundColor: style.fill }}
                className="w-1.5 h-1.5 rounded-full shrink-0"
              />
              <span>{style.shortLabel}</span>
            </span>

            {/* GPS Verified gold stamp */}
            {gpsVerified && (
              <span
                className={`pointer-events-none absolute ${
                  onRemove ? 'bottom-1.5 left-1.5' : 'top-1.5 right-1.5'
                } px-1.5 py-0.5 rounded-full bg-amber-400/95 text-zinc-950 text-[9px] font-mono font-extrabold inline-flex items-center gap-0.5 shadow-sm`}
              >
                <Award className="w-2.5 h-2.5" />
                <span>GPS</span>
              </span>
            )}

            {/* User's recreated shot circular inset badge */}
            {normalizedRecreated && (
              <div
                title="Recreated shot logged"
                className="pointer-events-none absolute bottom-1.5 right-1.5 flex items-center"
              >
                <div className="relative w-7 h-7 rounded-full overflow-hidden border-2 border-white/90 shadow-lg bg-zinc-900">
                  <img
                    src={normalizedRecreated}
                    alt="Your recreated shot"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <span className="-ml-2 mt-3.5 w-4 h-4 rounded-full bg-rose-600 border border-white text-white flex items-center justify-center shadow-xs">
                  <Camera className="w-2.5 h-2.5" />
                </span>
              </div>
            )}
          </MediaPoster>
        </div>

        {/* Crisp Title + City/Country + Category Dot/Year underneath */}
        <div className="px-0.5 space-y-0.5 min-w-0">
          <div className="text-xs font-bold text-white leading-snug line-clamp-2 group-hover:text-amber-300 transition-colors">
            {location.movieTitle}
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-zinc-400 min-w-0">
            <span
              style={{ backgroundColor: style.fill }}
              className="w-1.5 h-1.5 rounded-full shrink-0"
            />
            <span className="truncate">
              {location.realCity}, {location.realCountry}
            </span>
            <span className="font-mono text-zinc-500 shrink-0">· {location.releaseYear}</span>
          </div>
        </div>
      </button>

      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`Remove ${location.movieTitle} from list`}
          title="Remove from list"
          className="absolute top-1.5 right-1.5 z-10 w-7 h-7 rounded-full bg-zinc-950/80 hover:bg-rose-600 text-zinc-300 hover:text-white border border-white/15 backdrop-blur-xs flex items-center justify-center transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
});
