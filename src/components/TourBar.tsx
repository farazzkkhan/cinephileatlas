import { memo, useState } from 'react';
import { ExternalLink, Footprints, Route, X } from 'lucide-react';
import type { ActiveTour, FilmingLocation } from '../types/location';
import { buildGoogleMapsWalkingUrl, formatDistance } from '../utils/geoUtils';

interface TourBarProps {
  activeTour: ActiveTour | null;
  selectedLocationId: string | null;
  isDrawerOpen: boolean;
  topTourCities: Array<{ city: string; country: string; count: number }>;
  onStartCityTour: (city: string) => void;
  onSelectStop: (stop: FilmingLocation) => void;
  onExitTour: () => void;
  hideLauncherOnMobile?: boolean;
}

export const TourBar = memo(function TourBar({
  activeTour,
  selectedLocationId,
  isDrawerOpen,
  topTourCities,
  onStartCityTour,
  onSelectStop,
  onExitTour,
  hideLauncherOnMobile = false,
}: TourBarProps) {
  const [showCityMenu, setShowCityMenu] = useState(false);

  if (activeTour) {
    const walkingUrl = buildGoogleMapsWalkingUrl(activeTour.stops);
    const estMinutes = Math.max(5, Math.round((activeTour.totalDistanceKm / 4.8) * 60));

    return (
      <div
        style={{ bottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        className={`fixed left-3 right-3 md:right-auto md:w-[540px] z-35 pointer-events-auto transition-all ${
          isDrawerOpen ? 'md:left-[436px]' : 'md:left-1/2 md:-translate-x-1/2'
        }`}
      >
        <div className="bg-slate-900/95 backdrop-blur-md text-white rounded-2xl shadow-2xl border border-white/15 p-3.5 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="shrink-0 w-9 h-9 rounded-xl bg-blue-600/25 text-blue-300 flex items-center justify-center">
                <Footprints className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">{activeTour.title}</div>
                <div className="text-[11px] text-slate-300 truncate">
                  {activeTour.stops.length} stops · {formatDistance(activeTour.totalDistanceKm)} · ~
                  {estMinutes} min walk
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <a
                href={walkingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <span className="hidden sm:inline">Open Route in Google Maps</span>
                <span className="sm:hidden">Google Maps</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={onExitTour}
                aria-label="Exit walking tour"
                className="min-h-[38px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Exit Tour</span>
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
                      ? 'bg-white text-slate-900'
                      : 'bg-slate-800/90 text-slate-200 hover:bg-slate-700'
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
      </div>
    );
  }

  // Subtle floating "Tours" launcher when no tour is active
  return (
    <div
      style={{ bottom: 'max(7.75rem, calc(6.5rem + env(safe-area-inset-bottom)))' }}
      className={`fixed z-25 pointer-events-auto transition-all ${
        hideLauncherOnMobile ? 'opacity-0 pointer-events-none md:opacity-100 md:pointer-events-auto' : ''
      } left-3 md:bottom-6 ${isDrawerOpen ? 'md:left-[436px]' : 'md:left-4'}`}
    >
      <div className="relative">
        {showCityMenu && (
          <div className="mb-2 w-64 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                City Walking Tours
              </span>
              <button
                type="button"
                onClick={() => setShowCityMenu(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto atlas-scroll divide-y divide-slate-100">
              {topTourCities.map((item) => (
                <button
                  key={item.city}
                  type="button"
                  onClick={() => {
                    onStartCityTour(item.city);
                    setShowCityMenu(false);
                  }}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50/60 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{item.city}</div>
                    <div className="text-[11px] text-slate-500 truncate">{item.country}</div>
                  </div>
                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold">
                    {item.count} stops
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowCityMenu((prev) => !prev)}
          className="min-h-[44px] px-3.5 rounded-full bg-white/95 backdrop-blur-md text-slate-800 hover:bg-white border border-slate-200/90 shadow-[0_2px_10px_rgba(0,0,0,0.22)] flex items-center gap-2 text-xs font-bold cursor-pointer transition-transform active:scale-95"
        >
          <Route className="w-4 h-4 text-blue-600" />
          <span>Tours</span>
        </button>
      </div>
    </div>
  );
});
