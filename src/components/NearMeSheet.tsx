import { memo } from 'react';
import { AlertCircle, ArrowRight, LocateFixed, MapPin, X } from 'lucide-react';
import type { FilmingLocation } from '../types/location';
import { formatDistance } from '../utils/geoUtils';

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
      <div className="bg-white rounded-t-3xl md:rounded-2xl shadow-[0_-6px_28px_rgba(0,0,0,0.28)] md:shadow-[0_8px_28px_rgba(0,0,0,0.26)] border border-slate-200 overflow-hidden max-h-[58vh] flex flex-col">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
              <LocateFixed className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Nearest Filming Spots</h2>
              <p className="text-[11px] text-slate-500">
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
            className="w-10 h-10 rounded-full text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto atlas-scroll p-3 space-y-2">
          {error ? (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <div className="font-semibold mb-0.5">Location Permission Unavailable</div>
                <div>{error}</div>
              </div>
            </div>
          ) : isLocating ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Checking your device GPS location…
            </div>
          ) : (
            nearbySpots.map(({ location, distanceKm }) => {
              const mediaType = location.mediaType ?? 'movie';
              const badgeColor =
                mediaType === 'tv'
                  ? 'bg-blue-50 text-blue-600'
                  : mediaType === 'anime'
                    ? 'bg-purple-50 text-purple-600'
                    : 'bg-red-50 text-red-600';

              return (
                <button
                  key={location.id}
                  type="button"
                  onClick={() => {
                    onSelectLocation(location);
                    onClose();
                  }}
                  className="w-full text-left p-3 rounded-xl border border-slate-200/90 hover:border-blue-300 hover:bg-blue-50/40 transition-all flex items-center justify-between gap-2.5 cursor-pointer"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`mt-0.5 shrink-0 w-7 h-7 rounded-full flex items-center justify-center ${badgeColor}`}
                    >
                      <MapPin className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {location.movieTitle}
                      </div>
                      <div className="text-[11px] text-slate-600 truncate">
                        {location.realSpot} · {location.realCity}
                      </div>
                      <div className="text-[11px] font-semibold text-blue-600 mt-0.5">
                        {formatDistance(distanceKm)} away
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
});
