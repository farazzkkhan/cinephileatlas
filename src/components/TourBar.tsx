import { memo } from 'react';
import { ExternalLink, Footprints, X } from 'lucide-react';
import type { ActiveTour, FilmingLocation } from '../types/location';
import { buildGoogleMapsWalkingUrl, formatDistance } from '../utils/geoUtils';

interface TourBarProps {
  activeTour: ActiveTour;
  selectedLocationId: string | null;
  onSelectStop: (stop: FilmingLocation) => void;
  onExitTour: () => void;
}

export const TourBar = memo(function TourBar({
  activeTour,
  selectedLocationId,
  onSelectStop,
  onExitTour,
}: TourBarProps) {
  const walkingUrl = buildGoogleMapsWalkingUrl(activeTour.stops);
  const estMinutes = Math.max(5, Math.round((activeTour.totalDistanceKm / 4.8) * 60));

  return (
    <div className="w-full max-w-[540px] bg-zinc-950/90 backdrop-blur-xl text-zinc-100 rounded-2xl shadow-2xl border border-white/15 p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="shrink-0 w-9 h-9 rounded-xl bg-blue-500/20 text-blue-300 border border-blue-400/25 flex items-center justify-center">
            <Footprints className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">{activeTour.title}</div>
            <div className="text-[11px] font-mono text-zinc-400 truncate">
              {activeTour.stops.length} stops · {formatDistance(activeTour.totalDistanceKm)} · ~
              {estMinutes}m walk
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <a
            href={walkingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <span className="hidden sm:inline">Open in Google Maps</span>
            <span className="sm:hidden">Maps</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={onExitTour}
            aria-label="Exit walking tour"
            className="min-h-[36px] px-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Exit</span>
          </button>
        </div>
      </div>

      {/* Numbered Stop Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
        {activeTour.stops.map((stop, idx) => {
          const isCurrent = stop.id === selectedLocationId;
          return (
            <button
              key={stop.id}
              type="button"
              onClick={() => onSelectStop(stop)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                isCurrent
                  ? 'bg-white text-zinc-950'
                  : 'bg-zinc-900 text-zinc-200 border border-white/10 hover:bg-zinc-800'
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center ${
                  isCurrent ? 'bg-blue-600 text-white' : 'bg-blue-500/30 text-blue-200'
                }`}
              >
                {idx + 1}
              </span>
              <span className="max-w-[130px] truncate">{stop.realSpot}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
});
