import { memo } from 'react';
import { Globe2, Layers, Minus, Plus } from 'lucide-react';
import type { MapStyleMode } from '../types/location';

interface MapControlsProps {
  mapStyle: MapStyleMode;
  onToggleMapStyle: () => void;
  onResetGlobe: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  hideOnMobileSheet?: boolean;
}

export const MapControls = memo(function MapControls({
  mapStyle,
  onToggleMapStyle,
  onResetGlobe,
  onZoomIn,
  onZoomOut,
  hideOnMobileSheet = false,
}: MapControlsProps) {
  return (
    <div
      className={`fixed bottom-5 right-3 md:bottom-6 md:right-5 z-20 flex flex-col items-end gap-2.5 pointer-events-auto transition-opacity duration-200 ${
        hideOnMobileSheet ? 'opacity-0 pointer-events-none md:opacity-100 md:pointer-events-auto' : ''
      }`}
    >
      <button
        type="button"
        onClick={onResetGlobe}
        title="Reset Globe View"
        aria-label="Reset Globe View"
        className="h-10 px-3.5 rounded-xl bg-white/95 backdrop-blur-md text-slate-800 hover:bg-white border border-slate-200/90 shadow-[0_2px_10px_rgba(0,0,0,0.22)] flex items-center gap-2 text-xs font-semibold transition-transform active:scale-95 cursor-pointer"
      >
        <Globe2 className="w-4 h-4 text-red-600" />
        <span className="hidden sm:inline">Reset Globe</span>
      </button>

      <button
        type="button"
        onClick={onToggleMapStyle}
        title={mapStyle === 'hybrid' ? 'Switch to Roadmap View' : 'Switch to Satellite View'}
        aria-label="Toggle map style between Satellite and Roadmap"
        className="h-10 px-3.5 rounded-xl bg-white/95 backdrop-blur-md text-slate-800 hover:bg-white border border-slate-200/90 shadow-[0_2px_10px_rgba(0,0,0,0.22)] flex items-center gap-2 text-xs font-semibold transition-transform active:scale-95 cursor-pointer"
      >
        <Layers className="w-4 h-4 text-blue-600" />
        <span>{mapStyle === 'hybrid' ? 'Roadmap' : 'Satellite'}</span>
      </button>

      <div className="bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-xl shadow-[0_2px_10px_rgba(0,0,0,0.22)] overflow-hidden flex flex-col divide-y divide-slate-200">
        <button
          type="button"
          onClick={onZoomIn}
          title="Zoom in"
          aria-label="Zoom in"
          className="w-10 h-10 flex items-center justify-center text-slate-700 hover:bg-slate-100 hover:text-slate-950 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onZoomOut}
          title="Zoom out"
          aria-label="Zoom out"
          className="w-10 h-10 flex items-center justify-center text-slate-700 hover:bg-slate-100 hover:text-slate-950 transition-colors cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
});
