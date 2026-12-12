import { memo } from 'react';
import { Dices, Globe2, Layers, Loader2, LocateFixed, Minus, Plus } from 'lucide-react';
import type { MapStyleMode } from '../types/location';

interface MapControlsProps {
  mapStyle: MapStyleMode;
  onToggleMapStyle: () => void;
  onResetGlobe: () => void;
  onSurpriseMe: () => void;
  onNearMe: () => void;
  isLocatingUser: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  hideOnMobileSheet?: boolean;
}

export const MapControls = memo(function MapControls({
  mapStyle,
  onToggleMapStyle,
  onResetGlobe,
  onSurpriseMe,
  onNearMe,
  isLocatingUser,
  onZoomIn,
  onZoomOut,
  hideOnMobileSheet = false,
}: MapControlsProps) {
  return (
    <div
      style={{ bottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
      className={`fixed right-3 md:bottom-6 md:right-5 z-25 flex flex-col items-end gap-2 pointer-events-auto transition-opacity duration-200 ${
        hideOnMobileSheet ? 'opacity-0 pointer-events-none md:opacity-100 md:pointer-events-auto' : ''
      }`}
    >
      {/* Filmed Near Me (GPS) */}
      <button
        type="button"
        onClick={onNearMe}
        disabled={isLocatingUser}
        title="Filmed Near Me"
        aria-label="Find filming spots near me"
        className="min-w-[44px] min-h-[44px] px-3.5 rounded-xl bg-white/95 backdrop-blur-md text-slate-800 hover:bg-white border border-slate-200/90 shadow-[0_2px_10px_rgba(0,0,0,0.22)] flex items-center justify-center gap-2 text-xs font-semibold transition-transform active:scale-95 cursor-pointer"
      >
        {isLocatingUser ? (
          <Loader2 className="w-4 h-4 text-blue-600 animate-spin" />
        ) : (
          <LocateFixed className="w-4 h-4 text-blue-600" />
        )}
        <span className="hidden sm:inline">Near Me</span>
      </button>

      {/* Surprise Me */}
      <button
        type="button"
        onClick={onSurpriseMe}
        title="Surprise Me — jump to a random filming spot"
        aria-label="Surprise Me"
        className="min-w-[44px] min-h-[44px] px-3.5 rounded-xl bg-white/95 backdrop-blur-md text-slate-800 hover:bg-white border border-slate-200/90 shadow-[0_2px_10px_rgba(0,0,0,0.22)] flex items-center justify-center gap-2 text-xs font-semibold transition-transform active:scale-95 cursor-pointer"
      >
        <Dices className="w-4 h-4 text-purple-600" />
        <span className="hidden sm:inline">Surprise Me</span>
      </button>

      {/* Reset Globe View */}
      <button
        type="button"
        onClick={onResetGlobe}
        title="Reset Globe View"
        aria-label="Reset Globe View"
        className="min-w-[44px] min-h-[44px] px-3.5 rounded-xl bg-white/95 backdrop-blur-md text-slate-800 hover:bg-white border border-slate-200/90 shadow-[0_2px_10px_rgba(0,0,0,0.22)] flex items-center justify-center gap-2 text-xs font-semibold transition-transform active:scale-95 cursor-pointer"
      >
        <Globe2 className="w-4 h-4 text-red-600" />
        <span className="hidden sm:inline">Reset Globe</span>
      </button>

      {/* Map Type Toggle (Satellite vs Roadmap) */}
      <button
        type="button"
        onClick={onToggleMapStyle}
        title={mapStyle === 'hybrid' ? 'Switch to Roadmap View' : 'Switch to Satellite View'}
        aria-label="Toggle map style between Satellite and Roadmap"
        className="min-w-[44px] min-h-[44px] px-3.5 rounded-xl bg-white/95 backdrop-blur-md text-slate-800 hover:bg-white border border-slate-200/90 shadow-[0_2px_10px_rgba(0,0,0,0.22)] flex items-center justify-center gap-2 text-xs font-semibold transition-transform active:scale-95 cursor-pointer"
      >
        <Layers className="w-4 h-4 text-blue-600" />
        <span className="hidden sm:inline">{mapStyle === 'hybrid' ? 'Roadmap' : 'Satellite'}</span>
      </button>

      {/* Zoom +/- */}
      <div className="bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-xl shadow-[0_2px_10px_rgba(0,0,0,0.22)] overflow-hidden flex flex-col divide-y divide-slate-200">
        <button
          type="button"
          onClick={onZoomIn}
          title="Zoom in"
          aria-label="Zoom in"
          className="w-11 h-11 flex items-center justify-center text-slate-700 hover:bg-slate-100 hover:text-slate-950 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onZoomOut}
          title="Zoom out"
          aria-label="Zoom out"
          className="w-11 h-11 flex items-center justify-center text-slate-700 hover:bg-slate-100 hover:text-slate-950 transition-colors cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
});
