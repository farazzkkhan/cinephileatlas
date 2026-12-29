import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  ChevronRight,
  ChevronUp,
  MapPin,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { FilmingLocation, MediaType } from '../types/location';
import type { PassportEntry } from '../utils/gamification';
import { getMediaPinStyle, normalizeMediaType } from '../utils/mediaPinStyle';
import type { MobileSheetState } from './DetailDrawer';
import { MediaPoster } from './MediaPoster';

interface CoLocatedSheetProps {
  locations: FilmingLocation[] | null;
  mobileSheetState: MobileSheetState;
  onMobileSheetStateChange: (state: MobileSheetState) => void;
  entries: Record<string, PassportEntry>;
  onSelectLocation: (location: FilmingLocation) => void;
  onClose: () => void;
}

const CATEGORY_ORDER: MediaType[] = ['movie', 'tv', 'anime', 'game'];

function getCategoryFilterLabel(type: MediaType): string {
  switch (type) {
    case 'movie':
      return 'Movies';
    case 'tv':
      return 'TV';
    case 'anime':
      return 'Anime';
    case 'game':
      return 'Games';
  }
}

function deriveSpotHeader(locations: FilmingLocation[]): {
  title: string;
  subtitle: string;
} {
  if (locations.length === 0) {
    return { title: 'Filming Spot', subtitle: '' };
  }

  const cityCounts = new Map<string, number>();
  const spotCounts = new Map<string, number>();
  const countrySet = new Set<string>();

  for (const loc of locations) {
    const city = loc.realCity?.trim();
    const spot = loc.realSpot?.trim();
    const country = loc.realCountry?.trim();
    if (city) cityCounts.set(city, (cityCounts.get(city) ?? 0) + 1);
    if (spot) spotCounts.set(spot, (spotCounts.get(spot) ?? 0) + 1);
    if (country) countrySet.add(country);
  }

  const topCity =
    [...cityCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'Multiple Titles';
  const topSpotEntry = [...spotCounts.entries()].sort((a, b) => b[1] - a[1])[0];
  const topCountry = [...countrySet][0] ?? '';

  // Use specific landmark name when the majority share it and it differs meaningfully from the city
  if (
    topSpotEntry &&
    topSpotEntry[0].toLowerCase() !== topCity.toLowerCase() &&
    topSpotEntry[1] >= Math.ceil(locations.length * 0.5)
  ) {
    const cityLine = topCountry ? `${topCity}, ${topCountry}` : topCity;
    return {
      title: topSpotEntry[0],
      subtitle: cityLine,
    };
  }

  return {
    title: topCountry && topCountry !== topCity ? `${topCity}, ${topCountry}` : topCity,
    subtitle: 'Co-located filming spot',
  };
}

export const CoLocatedSheet = memo(function CoLocatedSheet({
  locations,
  mobileSheetState,
  onMobileSheetStateChange,
  entries,
  onSelectLocation,
  onClose,
}: CoLocatedSheetProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | MediaType>('all');
  const [dragHeightPx, setDragHeightPx] = useState<number | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const touchDragRef = useRef<{
    startY: number;
    startHeight: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
  } | null>(null);

  const groupSignature = useMemo(
    () => (locations ? locations.map((l) => l.id).join(',') : ''),
    [locations]
  );

  // Reset category filter and scroll position whenever a new cluster opens
  useEffect(() => {
    setCategoryFilter('all');
    setDragHeightPx(null);
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  }, [groupSignature]);

  const sortedLocations = useMemo(() => {
    if (!locations || locations.length === 0) return [];
    const seen = new Set<string>();
    const deduped: FilmingLocation[] = [];
    for (const loc of locations) {
      if (loc.isHidden) continue;
      if (seen.has(loc.id)) continue;
      seen.add(loc.id);
      deduped.push(loc);
    }

    return deduped.sort((a, b) => {
      const aIsCurated = !a.id.startsWith('wd-');
      const bIsCurated = !b.id.startsWith('wd-');
      if (aIsCurated !== bIsCurated) return aIsCurated ? -1 : 1;

      const yearDiff = (b.releaseYear || 0) - (a.releaseYear || 0);
      if (yearDiff !== 0) return yearDiff;

      return a.movieTitle.localeCompare(b.movieTitle);
    });
  }, [locations]);

  const categoryCounts = useMemo(() => {
    const counts: Record<MediaType, number> = {
      movie: 0,
      tv: 0,
      anime: 0,
      game: 0,
    };
    for (const loc of sortedLocations) {
      counts[normalizeMediaType(loc.mediaType)] += 1;
    }
    return counts;
  }, [sortedLocations]);

  const availableCategories = useMemo(
    () => CATEGORY_ORDER.filter((cat) => categoryCounts[cat] > 0),
    [categoryCounts]
  );

  const filteredLocations = useMemo(() => {
    if (categoryFilter === 'all') return sortedLocations;
    return sortedLocations.filter(
      (loc) => normalizeMediaType(loc.mediaType) === categoryFilter
    );
  }, [sortedLocations, categoryFilter]);

  const headerInfo = useMemo(() => deriveSpotHeader(sortedLocations), [sortedLocations]);

  if (!locations || sortedLocations.length === 0) {
    return null;
  }

  const getSnapHeightPx = (state: MobileSheetState): number => {
    const vh = typeof window !== 'undefined' ? window.innerHeight : 700;
    if (state === 'peek') return 76;
    if (state === 'full') return Math.round(vh * 0.88);
    return Math.round(vh * 0.45);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (typeof window !== 'undefined' && window.innerWidth >= 768) return;
    const touch = e.touches[0];
    if (!touch) return;
    const startHeight = dragHeightPx ?? getSnapHeightPx(mobileSheetState);
    touchDragRef.current = {
      startY: touch.clientY,
      startHeight,
      lastY: touch.clientY,
      lastTime: Date.now(),
      velocityY: 0,
    };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const drag = touchDragRef.current;
    const touch = e.touches[0];
    if (!drag || !touch) return;
    const now = Date.now();
    const dt = Math.max(1, now - drag.lastTime);
    drag.velocityY = (touch.clientY - drag.lastY) / dt;
    drag.lastY = touch.clientY;
    drag.lastTime = now;

    const deltaY = drag.startY - touch.clientY;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 700;
    const nextHeight = Math.max(48, Math.min(Math.round(vh * 0.9), drag.startHeight + deltaY));
    setDragHeightPx(nextHeight);
  };

  const handleTouchEnd = () => {
    const drag = touchDragRef.current;
    if (!drag) return;
    touchDragRef.current = null;

    const vh = typeof window !== 'undefined' ? window.innerHeight : 700;
    const finalHeight = dragHeightPx ?? getSnapHeightPx(mobileSheetState);
    const totalMoved = Math.abs(finalHeight - drag.startHeight);
    setDragHeightPx(null);

    // Tap on peek bar expands back to half
    if (totalMoved < 8 && mobileSheetState === 'peek') {
      onMobileSheetStateChange('half');
      return;
    }

    // Fast swipe gesture snapping
    if (drag.velocityY > 0.45) {
      if (mobileSheetState === 'full') onMobileSheetStateChange('half');
      else if (mobileSheetState === 'half') onMobileSheetStateChange('peek');
      else onClose();
      return;
    }
    if (drag.velocityY < -0.45) {
      if (mobileSheetState === 'peek') onMobileSheetStateChange('half');
      else onMobileSheetStateChange('full');
      return;
    }

    if (finalHeight < 56) {
      onClose();
    } else if (finalHeight < vh * 0.28) {
      onMobileSheetStateChange('peek');
    } else if (finalHeight < vh * 0.66) {
      onMobileSheetStateChange('half');
    } else {
      onMobileSheetStateChange('full');
    }
  };

  const isPeekView = mobileSheetState === 'peek' && (dragHeightPx === null || dragHeightPx < 105);
  const mobileHeightClass =
    mobileSheetState === 'peek'
      ? 'h-[calc(76px+env(safe-area-inset-bottom))]'
      : mobileSheetState === 'full'
        ? 'h-[88vh]'
        : 'h-[45vh]';

  return (
    <aside
      aria-label={`${headerInfo.title} — ${sortedLocations.length} titles`}
      style={{
        paddingBottom: 'env(safe-area-inset-bottom)',
        ...(dragHeightPx !== null
          ? { height: `calc(${dragHeightPx}px + env(safe-area-inset-bottom))` }
          : {}),
      }}
      className={`fixed z-40 md:z-30 bg-zinc-950/92 backdrop-blur-xl text-zinc-100 shadow-2xl border border-white/15 flex flex-col pointer-events-auto overflow-hidden
        ${dragHeightPx !== null ? 'transition-none' : 'transition-[height,transform] duration-300 ease-out'}
        inset-x-0 bottom-0 rounded-t-3xl ${dragHeightPx === null ? mobileHeightClass : ''}
        md:h-auto md:inset-x-auto md:top-[72px] md:left-4 md:bottom-4 md:w-[408px] md:max-h-none md:rounded-3xl`}
    >
      {/* Mobile Peek Bar OR Drag Handle */}
      {isPeekView ? (
        <div
          role="button"
          tabIndex={0}
          aria-label={`Expand ${sortedLocations.length} titles at ${headerInfo.title}`}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onClick={() => onMobileSheetStateChange('half')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onMobileSheetStateChange('half');
            }
          }}
          className="md:hidden h-[76px] px-4 pt-2 pb-3 flex flex-col justify-between cursor-pointer select-none"
        >
          <div className="flex justify-center">
            <div className="w-10 h-1 rounded-full bg-zinc-600" />
          </div>
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.8)]" />
              <span className="text-sm font-bold text-white truncate">
                {headerInfo.title} · {sortedLocations.length} titles
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onMobileSheetStateChange('half');
                }}
                aria-label="Expand list"
                className="w-9 h-9 rounded-full bg-white/10 text-zinc-200 hover:bg-white/20 flex items-center justify-center"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                aria-label="Close co-located picker"
                className="w-9 h-9 rounded-full bg-white/10 text-zinc-200 hover:bg-white/20 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="md:hidden flex items-center justify-between px-4 pt-2.5 pb-1.5 shrink-0 touch-none select-none"
        >
          <div className="w-9" />
          <div
            onClick={() =>
              onMobileSheetStateChange(mobileSheetState === 'full' ? 'half' : 'full')
            }
            className="flex-1 flex flex-col items-center py-1 cursor-pointer"
          >
            <div className="w-10 h-1 rounded-full bg-zinc-600" />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close co-located picker"
            className="w-9 h-9 rounded-full bg-white/10 text-zinc-200 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header + Inline Category Filter Strip */}
      <div
        className={`${
          isPeekView ? 'hidden md:block' : 'block'
        } shrink-0 px-5 pt-2 md:pt-5 pb-3 border-b border-white/10`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{headerInfo.subtitle}</span>
            </div>
            <h2 className="mt-0.5 text-lg font-bold text-white leading-snug truncate">
              {headerInfo.title}
            </h2>
            <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/8 border border-white/12 text-xs font-mono font-semibold text-zinc-200">
              <span>{sortedLocations.length} titles shot here</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close co-located picker"
            className="hidden md:flex shrink-0 w-9 h-9 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Inline Category Pills (only shown when 2+ categories share this spot) */}
        {availableCategories.length >= 2 && (
          <div className="mt-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                categoryFilter === 'all'
                  ? 'bg-white text-zinc-950 border-white'
                  : 'bg-white/5 text-zinc-300 border-white/10 hover:bg-white/10'
              }`}
            >
              All ({sortedLocations.length})
            </button>

            {availableCategories.map((cat) => {
              const style = getMediaPinStyle(cat);
              const isActive = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-white text-zinc-950 border-white'
                      : 'bg-white/5 text-zinc-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: style.fill }}
                  />
                  <span>{getCategoryFilterLabel(cat)}</span>
                  <span className="font-mono text-[11px] opacity-75">
                    {categoryCounts[cat]}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Scrollable Titles List */}
      <div
        ref={scrollBodyRef}
        className={`${
          isPeekView ? 'hidden md:block' : 'block'
        } flex-1 overflow-y-auto overscroll-contain overflow-x-hidden atlas-scroll px-3 sm:px-4 py-2.5 space-y-2`}
      >
        {filteredLocations.map((loc) => {
          const mediaType = normalizeMediaType(loc.mediaType);
          const style = getMediaPinStyle(mediaType);
          const entry = entries[loc.id];
          const isVisited = Boolean(entry?.isVisited);
          const isGpsVerified = Boolean(entry?.gpsVerified);
          const isBucketList = Boolean(entry?.isBucketList);

          const settingLabel = loc.fictionalLocation?.trim() || loc.movieSetting?.trim();
          const previewNote =
            loc.sceneNote?.trim() ||
            (loc.realSpot && loc.realSpot.toLowerCase() !== headerInfo.title.toLowerCase()
              ? loc.realSpot
              : settingLabel
                ? `Set in ${settingLabel}`
                : `${loc.realCity}${loc.realCountry ? `, ${loc.realCountry}` : ''}`);

          return (
            <button
              key={loc.id}
              type="button"
              onClick={() => onSelectLocation(loc)}
              className="w-full text-left flex items-center gap-3 p-2.5 rounded-2xl bg-zinc-900/75 hover:bg-zinc-800/90 active:scale-[0.99] border border-white/10 hover:border-white/20 transition-all cursor-pointer group"
            >
              {/* 2:3 Real Poster Thumbnail */}
              <div className="w-11 shrink-0">
                <MediaPoster
                  title={loc.movieTitle}
                  mediaType={mediaType}
                  releaseYear={loc.releaseYear}
                  genre={loc.genres[0]}
                  proofImageUrl={loc.proofImageUrl}
                  posterUrl={loc.tmdbPosterUrl}
                  imageUrl={loc.wikidataImageUrl}
                  variant="poster-fluid"
                />
              </div>

              {/* Metadata */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: style.fill }}
                    title={style.label}
                  />
                  <span className="text-sm font-bold text-white truncate">
                    {loc.movieTitle}
                  </span>
                  {loc.releaseYear ? (
                    <span className="text-xs font-mono text-zinc-400 shrink-0">
                      ({loc.releaseYear})
                    </span>
                  ) : null}
                </div>

                {previewNote ? (
                  <p className="mt-0.5 text-xs text-zinc-400 truncate">
                    {previewNote}
                  </p>
                ) : null}

                {/* Passport Status + Category Tag */}
                <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                  <span
                    style={{
                      color: style.fill,
                      borderColor: `${style.fill}40`,
                      backgroundColor: `${style.fill}14`,
                    }}
                    className="inline-flex items-center px-1.5 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide"
                  >
                    {style.shortLabel}
                  </span>

                  {isGpsVerified ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-amber-300 text-[10px] font-semibold">
                      <ShieldCheck className="w-3 h-3" />
                      <span>GPS Verified</span>
                    </span>
                  ) : isVisited ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[10px] font-semibold">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Visited</span>
                    </span>
                  ) : null}

                  {isBucketList ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/30 text-amber-200 text-[10px] font-semibold">
                      <Bookmark className="w-3 h-3" />
                      <span>Bucket List</span>
                    </span>
                  ) : null}
                </div>
              </div>

              <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-zinc-200 shrink-0 transition-colors" />
            </button>
          );
        })}
      </div>
    </aside>
  );
});
