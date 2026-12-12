import { useCallback, useEffect, useRef, useState } from 'react';
import { Columns2, MoveHorizontal, SlidersHorizontal } from 'lucide-react';
import type { MediaType } from '../types/location';

interface MovieVsRealSliderProps {
  movieStillUrl: string | null;
  realLifeUrl: string | null;
  movieTitle: string;
  realSpot: string;
  mediaType?: MediaType;
}

export function MovieVsRealSlider({
  movieStillUrl,
  realLifeUrl,
  movieTitle,
  realSpot,
  mediaType = 'movie',
}: MovieVsRealSliderProps) {
  const [sliderPercent, setSliderPercent] = useState(50);
  const [viewMode, setViewMode] = useState<'slider' | 'side-by-side'>('slider');
  const [movieError, setMovieError] = useState(false);
  const [realError, setRealError] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMovieError(false);
    setRealError(false);
    setSliderPercent(50);
  }, [movieStillUrl, realLifeUrl]);

  const updatePositionFromClientX = useCallback((clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    const clamped = Math.min(96, Math.max(4, raw));
    setSliderPercent(clamped);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    updatePositionFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    updatePositionFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsDragging(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setSliderPercent((p) => Math.max(4, p - 4));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setSliderPercent((p) => Math.min(96, p + 4));
    }
  };

  // Gracefully hide comparison if either image is missing or fails to load
  if (!movieStillUrl || !realLifeUrl || movieError || realError) {
    return null;
  }

  const isGame = mediaType === 'game';
  const sectionHeading = isGame ? 'In-Game vs. Real Life' : 'Movie vs. Real Life';
  const leftLabel = isGame ? 'In-Game' : 'In the Movie';

  return (
    <div className="mt-4">
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
          {sectionHeading}
        </span>

        <button
          type="button"
          onClick={() =>
            setViewMode((prev) => (prev === 'slider' ? 'side-by-side' : 'slider'))
          }
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-[11px] font-semibold transition-colors cursor-pointer"
        >
          {viewMode === 'slider' ? (
            <>
              <Columns2 className="w-3.5 h-3.5 text-slate-600" />
              <span>Side-by-Side</span>
            </>
          ) : (
            <>
              <SlidersHorizontal className="w-3.5 h-3.5 text-red-600" />
              <span>Split Slider</span>
            </>
          )}
        </button>
      </div>

      {viewMode === 'side-by-side' ? (
        <div className="grid grid-cols-2 gap-2">
          <div className="relative h-36 rounded-xl overflow-hidden bg-slate-900 border border-slate-200">
            <img
              src={movieStillUrl}
              alt={`${movieTitle} scene still`}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setMovieError(true)}
              className="w-full h-full object-cover"
            />
            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-xs text-white text-[10px] font-semibold">
              {leftLabel}
            </span>
          </div>
          <div className="relative h-36 rounded-xl overflow-hidden bg-slate-900 border border-slate-200">
            <img
              src={realLifeUrl}
              alt={`${realSpot} in real life`}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setRealError(true)}
              className="w-full h-full object-cover"
            />
            <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-black/75 backdrop-blur-xs text-white text-[10px] font-semibold">
              Real Life
            </span>
          </div>
        </div>
      ) : (
        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label="Compare movie still and real-life location photo"
          aria-valuemin={4}
          aria-valuemax={96}
          aria-valuenow={Math.round(sliderPercent)}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={handleKeyDown}
          className="relative w-full h-48 rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 select-none touch-none cursor-ew-resize group focus:outline-none focus:ring-2 focus:ring-red-500"
        >
          {/* Base Layer: Real Life */}
          <img
            src={realLifeUrl}
            alt={`${realSpot} in real life`}
            loading="lazy"
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => setRealError(true)}
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          />

          {/* Top Clipped Layer: In the Movie */}
          <img
            src={movieStillUrl}
            alt={`${movieTitle} scene still`}
            loading="lazy"
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => setMovieError(true)}
            style={{ clipPath: `inset(0 ${100 - sliderPercent}% 0 0)` }}
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          />

          {/* Crisp Corner Labels */}
          <span className="pointer-events-none absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-xs text-white text-[10px] font-semibold tracking-wide">
            In the Movie
          </span>
          <span className="pointer-events-none absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-xs text-white text-[10px] font-semibold tracking-wide">
            Real Life
          </span>

          {/* Vertical Divider Line + Handle */}
          <div
            style={{ left: `${sliderPercent}%` }}
            className="pointer-events-none absolute inset-y-0 -translate-x-1/2 flex flex-col items-center justify-center"
          >
            <div className="w-0.5 h-full bg-white shadow-[0_0_8px_rgba(0,0,0,0.6)]" />
            <div className="absolute w-8 h-8 rounded-full bg-white text-slate-900 shadow-[0_2px_10px_rgba(0,0,0,0.35)] border border-slate-200 flex items-center justify-center transition-transform group-hover:scale-110">
              <MoveHorizontal className="w-4 h-4" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
