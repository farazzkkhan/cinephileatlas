import { memo } from 'react';
import { AlertCircle, ArrowRight, LocateFixed, MapPin, X } from 'lucide-react';
import type { FilmingLocation } from '../types/location';
import { formatDistance } from '../utils/geoUtils';
import { normalizeMediaType } from '../utils/mediaPinStyle';

export interface NearbySpotItem {
  location: FilmingLocation;
  distanceKm: number;
}

interface NearMeSheetProps {
  isOpen: boolean;
  isLocating: boolean;
  error: string | null;
  nearbySpots: NearbySpotItem[];
  onClose: () => void;
  onSelectLocation: (location: FilmingLocation) => void;
}

export const NearMeSheet = memo(function NearMeSheet({
  isOpen,
  isLocating,
  error,
  nearbySpots,
  onClose,
  onSelectLocation,
}: NearMeSheetProps) {
  if (!isOpen) return null;

  return (
    <div
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      className="fixed bottom-0 inset-x-0 md:bottom-6 md:left-4 md:right-auto md:w-[392px] z-40 pointer-events-auto"
    >
      <div className="bg-zinc-950/95 backdrop-blur-xl text-zinc-100 rounded-t-3xl md:rounded-2xl shadow-2xl border border-white/15 overflow-hidden max-h-[58vh] flex flex-col">
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center">
              <LocateFixed className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-white">Nearest Filming Spots</h2>
              <p className="text-[11px] font-mono text-zinc-400">
                {isLocating
                  ? 'Finding your GPS coordinates…'
                  : error
                    ? 'Location access needed'
                    : `Closest ${nearbySpots.length} spots from you`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close nearby spots"
            className="w-10 h-10 rounded-full text-zinc-400 hover:bg-white/10 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto atlas-scroll p-3 space-y-2">
          {error ? (
            <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <div className="font-semibold mb-0.5">Location Permission Unavailable</div>
                <div>{error}</div>
              </div>
            </div>
          ) : isLocating ? (
            <div className="py-8 text-center text-xs text-zinc-400">
              Checking your device GPS location…
            </div>
          ) : (
            nearbySpots.map(({ location, distanceKm }) => {
              const mediaType = normalizeMediaType(location.mediaType);
              const badgeColor =
                mediaType === 'tv'
                  ? 'bg-blue-500/20 text-blue-400'
                  : mediaType === 'anime'
                    ? 'bg-purple-500/20 text-purple-400'
                    : mediaType === 'game'
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'bg-rose-500/20 text-rose-400';

              return (
                <button
                  key={location.id}
                  type="button"
                  onClick={() => {
                    onSelectLocation(location);
                    onClose();
                  }}
                  className="w-full text-left p-3 rounded-xl border border-white/10 bg-zinc-900/75 hover:border-blue-400/50 hover:bg-zinc-900 transition-all flex items-center justify-between gap-2.5 cursor-pointer"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`mt-0.5 shrink-0 w-7 h-7 rounded-full flex items-center justify-center ${badgeColor}`}
                    >
                      <MapPin className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {location.movieTitle}
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {location.realSpot} · {location.realCity}
                      </div>
                      <div className="text-[11px] font-mono font-semibold text-blue-400 mt-0.5">
                        {formatDistance(distanceKm)} away
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-zinc-500 shrink-0" />
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
});
