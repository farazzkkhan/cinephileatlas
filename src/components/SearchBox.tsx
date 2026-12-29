import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Film,
  Globe2,
  Loader2,
  MapPin,
  PlusCircle,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {
  aiMatchScreenshot,
  aiVibeSearch,
  type AiMatchResult,
} from '../services/aiSearchService';
import { suggestTitles, type TitleSuggestion } from '../services/titleMetadataService';
import type { AddLocationPrefill, FilmingLocation } from '../types/location';
import { getMediaPinStyle, normalizeMediaType } from '../utils/mediaPinStyle';
import { buildResolvedLocationIndex } from '../utils/resolvePassportLocation';
import { CinephileAtlasLogo } from './CinephileAtlasLogo';
import { MediaPoster } from './MediaPoster';

interface SearchBoxProps {
  query: string;
  onQueryChange: (value: string) => void;
  suggestions: FilmingLocation[];
  allLocations?: FilmingLocation[];
  onSelectLocation: (location: FilmingLocation) => void;
  onSelectSpot?: (location: FilmingLocation) => void;
  onSearchGlobalDatabase: (query: string) => Promise<{ foundCount: number; error?: string }>;
  onLogoClick?: () => void;
  onOpenAddWithPrefill?: (prefill: AddLocationPrefill) => void;
  showLogoInside?: boolean;
  rightSlot?: React.ReactNode;
}

export const SearchBox = memo(function SearchBox({
  query,
  onQueryChange,
  suggestions,
  allLocations = [],
  onSelectLocation,
  onSelectSpot,
  onSearchGlobalDatabase,
  onLogoClick,
  onOpenAddWithPrefill,
  showLogoInside = true,
  rightSlot,
}: SearchBoxProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [isSearchingGlobal, setIsSearchingGlobal] = useState(false);
  const [globalFeedback, setGlobalFeedback] = useState<string | null>(null);
  const [tier2Results, setTier2Results] = useState<TitleSuggestion[]>([]);
  const [isLoadingTier2, setIsLoadingTier2] = useState(false);

  // AI Vibe Search & Reverse Screenshot Match state
  const [aiMode, setAiMode] = useState(false);
  const [aiResults, setAiResults] = useState<AiMatchResult[]>([]);
  const [aiStatusLabel, setAiStatusLabel] = useState<string | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [isAiWaking, setIsAiWaking] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const screenshotInputRef = useRef<HTMLInputElement>(null);
  const aiAbortRef = useRef<AbortController | null>(null);

  const locationIndex = useMemo(
    () => buildResolvedLocationIndex(allLocations),
    [allLocations]
  );

  useEffect(() => {
    setActiveIndex(-1);
    setGlobalFeedback(null);
  }, [query]);

  const trimmedQuery = query.trim();

  // Tier 2 debounced remote title suggestions (~280ms)
  useEffect(() => {
    if (!isOpen || trimmedQuery.length < 2) {
      setTier2Results([]);
      setIsLoadingTier2(false);
      return;
    }

    const controller = new AbortController();
    setIsLoadingTier2(true);

    const timer = window.setTimeout(() => {
      suggestTitles(trimmedQuery, controller.signal)
        .then((items) => {
          if (!controller.signal.aborted) {
            setTier2Results(items);
          }
        })
        .catch((err) => {
          if (!(err instanceof DOMException && err.name === 'AbortError')) {
            setTier2Results([]);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsLoadingTier2(false);
          }
        });
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedQuery, isOpen]);

  const deduplicatedTier2 = useMemo(() => {
    if (tier2Results.length === 0) return [];
    return tier2Results
      .filter((remote) => {
        const remoteTitle = remote.title.toLowerCase().trim();
        return !suggestions.some((local) => {
          const localTitle = local.movieTitle.toLowerCase().trim();
          if (localTitle !== remoteTitle) return false;
          if (remote.year && local.releaseYear) {
            return Math.abs(local.releaseYear - remote.year) <= 1;
          }
          return true;
        });
      })
      .slice(0, 4);
  }, [tier2Results, suggestions]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const showDropdown =
    isOpen &&
    (trimmedQuery.length > 0 ||
      aiMode ||
      isAiLoading ||
      aiResults.length > 0 ||
      Boolean(aiError));
  const hasExactLocalTitle = suggestions.some(
    (s) => s.movieTitle.toLowerCase() === trimmedQuery.toLowerCase()
  );
  const showGlobalSearchAction = trimmedQuery.length >= 2 && !hasExactLocalTitle;

  const resolvedAiItems = useMemo(() => {
    return aiResults
      .map((item) => {
        const loc =
          locationIndex.get(item.location_id) ??
          locationIndex.get(item.location_id.replace(/^community-/, '')) ??
          null;
        return loc ? { item, loc } : null;
      })
      .filter((x): x is { item: AiMatchResult; loc: FilmingLocation } => Boolean(x));
  }, [aiResults, locationIndex]);

  const handleRunVibeSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? trimmedQuery).trim();
    if (q.length < 2) {
      setAiError('Describe a scene vibe (at least 2 characters), e.g. "rainy neon alley".');
      return;
    }

    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;

    setAiMode(true);
    setIsOpen(true);
    setIsAiLoading(true);
    setIsAiWaking(false);
    setAiError(null);
    setAiStatusLabel(`Vibe matches for "${q}"`);

    const wakeTimer = window.setTimeout(() => {
      if (!controller.signal.aborted) setIsAiWaking(true);
    }, 2800);

    try {
      const res = await aiVibeSearch({ query: q, limit: 8 }, controller.signal);
      if (controller.signal.aborted) return;
      if (res.error) {
        setAiResults([]);
        setAiError(res.error);
      } else {
        setAiResults(res.results);
        if (res.results.length === 0) {
          setAiError('No visual vibe matches found yet for that description.');
        }
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setAiError('Could not complete AI vibe search.');
      }
    } finally {
      window.clearTimeout(wakeTimer);
      if (!controller.signal.aborted) {
        setIsAiLoading(false);
        setIsAiWaking(false);
      }
    }
  };

  const handleMatchScreenshotFile = async (file: File | null | undefined) => {
    if (!file) return;
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;

    setAiMode(true);
    setIsOpen(true);
    setIsAiLoading(true);
    setIsAiWaking(false);
    setAiError(null);
    setAiStatusLabel(`Screenshot matches for "${file.name}"`);

    const wakeTimer = window.setTimeout(() => {
      if (!controller.signal.aborted) setIsAiWaking(true);
    }, 2800);

    try {
      const res = await aiMatchScreenshot(file, controller.signal);
      if (controller.signal.aborted) return;
      if (res.error) {
        setAiResults([]);
        setAiError(res.error);
      } else {
        setAiResults(res.results);
        if (res.results.length === 0) {
          setAiError('No close filming spots matched that screenshot yet.');
        }
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setAiError('Could not match screenshot.');
      }
    } finally {
      window.clearTimeout(wakeTimer);
      if (!controller.signal.aborted) {
        setIsAiLoading(false);
        setIsAiWaking(false);
      }
      if (screenshotInputRef.current) {
        screenshotInputRef.current.value = '';
      }
    }
  };

  const handleSelectAiResult = (loc: FilmingLocation) => {
    setIsOpen(false);
    inputRef.current?.blur();
    if (onSelectSpot) {
      onSelectSpot(loc);
    } else {
      onSelectLocation(loc);
    }
  };

  const handleSelect = (location: FilmingLocation) => {
    onSelectLocation(location);
    onQueryChange(location.movieTitle);
    setIsOpen(false);
    inputRef.current?.blur();
  };

  const handleOpenAddCustom = () => {
    if (!trimmedQuery) return;
    setIsOpen(false);
    inputRef.current?.blur();
    onOpenAddWithPrefill?.({ title: trimmedQuery });
  };

  const handleSelectTier2 = (item: TitleSuggestion) => {
    setIsOpen(false);
    inputRef.current?.blur();
    onOpenAddWithPrefill?.({
      title: item.title,
      releaseYear: item.year ?? undefined,
      mediaType: item.mediaType,
      posterUrl: item.posterUrl,
    });
  };

  const handleGlobalSearch = async () => {
    if (!trimmedQuery || isSearchingGlobal) return;
    setIsSearchingGlobal(true);
    setGlobalFeedback(null);

    try {
      const result = await onSearchGlobalDatabase(trimmedQuery);
      if (result.foundCount > 0) {
        setIsOpen(false);
        inputRef.current?.blur();
      } else {
        setGlobalFeedback(
          result.error ?? `No filming coordinates found on Wikidata for "${trimmedQuery}".`
        );
      }
    } finally {
      setIsSearchingGlobal(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (suggestions.length > 0) {
        setActiveIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0));
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (suggestions.length > 0) {
        setActiveIndex((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (aiMode && trimmedQuery.length >= 2) {
        void handleRunVibeSearch();
      } else if (suggestions.length > 0) {
        const target = activeIndex >= 0 ? suggestions[activeIndex] : suggestions[0];
        if (target) handleSelect(target);
      } else if (showGlobalSearchAction) {
        void handleGlobalSearch();
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      inputRef.current?.blur();
    }
  };

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0 md:w-[340px] md:flex-none">
      <div className="bg-zinc-950/90 backdrop-blur-xl rounded-full shadow-2xl border border-white/15 flex items-center h-12 md:h-11 pl-3 pr-1.5 md:px-3 gap-2 md:gap-2.5 transition-all focus-within:border-amber-400/50 focus-within:shadow-[0_0_24px_rgba(245,158,11,0.18)]">
        {showLogoInside && (
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              inputRef.current?.blur();
              onLogoClick?.();
            }}
            title="Reset Globe View"
            aria-label="Reset map to default global view"
            className="flex items-center pr-2 md:pr-2.5 border-r border-white/15 shrink-0 py-1 rounded-l-full hover:opacity-85 active:scale-95 transition-all cursor-pointer"
          >
            {/* Mobile (< 768px): Compact CA monogram badge inside search pill */}
            <span className="flex md:hidden items-center">
              <CinephileAtlasLogo size={20} monogramOnly={true} />
            </span>

            {/* Desktop (>= 768px): Full CinephileAtlas wordmark */}
            <span className="hidden md:flex items-center">
              <CinephileAtlasLogo size={24} showWordmark={true} compactWordmark={true} />
            </span>
          </button>
        )}

        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            onQueryChange(e.target.value);
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            aiMode ? 'Describe a vibe (e.g. rainy neon Tokyo)...' : 'Search movie, TV, anime, city...'
          }
          aria-label="Search filming locations by title, real city, in-movie setting, or AI vibe"
          className="flex-1 min-w-0 bg-transparent text-[13px] sm:text-sm text-zinc-100 placeholder:text-zinc-400 focus:outline-none select-text"
        />

        <input
          ref={screenshotInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => void handleMatchScreenshotFile(e.target.files?.[0])}
          className="hidden"
        />

        {query ? (
          <button
            type="button"
            onClick={() => {
              onQueryChange('');
              setGlobalFeedback(null);
              setAiResults([]);
              setAiError(null);
              setAiStatusLabel(null);
              setIsOpen(aiMode);
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="shrink-0 p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <span className="shrink-0 p-1 text-zinc-400 pointer-events-none hidden md:inline-flex">
            <Search className="w-4 h-4" />
          </span>
        )}

        <button
          type="button"
          onClick={() => {
            const next = !aiMode;
            setAiMode(next);
            if (next) {
              setIsOpen(true);
              if (trimmedQuery.length >= 2) {
                void handleRunVibeSearch();
              }
            } else {
              aiAbortRef.current?.abort();
              setAiResults([]);
              setAiError(null);
              setAiStatusLabel(null);
              setIsAiLoading(false);
            }
          }}
          title="AI Vibe & Screenshot Search"
          aria-label="Toggle AI Vibe and Screenshot Search"
          className={`shrink-0 w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            aiMode
              ? 'bg-amber-500 text-zinc-950 shadow-sm'
              : 'text-amber-300/85 hover:text-amber-200 hover:bg-white/10'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
        </button>

        {rightSlot && <div className="md:hidden shrink-0 flex items-center">{rightSlot}</div>}
      </div>

      {/* 2-Tier + AI Autocomplete Dropdown (floats cleanly above mobile soft keyboard) */}
      {showDropdown && (
        <div className="absolute left-0 right-0 top-full mt-2 bg-zinc-950/95 backdrop-blur-xl rounded-2xl shadow-2xl border border-white/15 overflow-hidden max-h-[55vh] overflow-y-auto overflow-x-hidden atlas-scroll z-50">
          {/* AI Vibe Search & Reverse Screenshot Bar */}
          {(aiMode || trimmedQuery.length >= 2) && (
            <div className="p-2.5 bg-gradient-to-r from-amber-500/10 via-rose-500/10 to-zinc-900/60 border-b border-white/10 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {trimmedQuery.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => void handleRunVibeSearch()}
                    disabled={isAiLoading}
                    className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span className="truncate">
                      Search vibes with AI: &ldquo;{trimmedQuery}&rdquo;
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => screenshotInputRef.current?.click()}
                  disabled={isAiLoading}
                  className={`${
                    trimmedQuery.length >= 2 ? 'shrink-0' : 'flex-1'
                  } min-h-[34px] px-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-zinc-100 text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer`}
                >
                  <Camera className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>Match a movie screenshot</span>
                </button>
              </div>

              {isAiLoading && (
                <div className="px-2 py-1.5 rounded-xl bg-zinc-900/80 border border-amber-400/30 text-[11px] text-amber-200 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400 shrink-0" />
                  <span>
                    {isAiWaking
                      ? 'AI engine is waking up (free tier cold start ~30–60s)...'
                      : 'Running multimodal CLIP match...'}
                  </span>
                </div>
              )}

              {aiError && !isAiLoading && (
                <div className="px-2.5 py-1.5 rounded-xl bg-zinc-900/85 border border-white/10 text-[11px] text-amber-200/90">
                  {aiError}
                </div>
              )}

              {!isAiLoading && resolvedAiItems.length > 0 && (
                <div className="rounded-xl overflow-hidden border border-white/10 bg-zinc-950/75">
                  <div className="px-2.5 py-1 bg-white/5 border-b border-white/10 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    <span className="truncate">{aiStatusLabel ?? 'AI Matches'}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setAiResults([]);
                        setAiStatusLabel(null);
                      }}
                      className="text-zinc-400 hover:text-white cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                  <ul className="divide-y divide-white/10">
                    {resolvedAiItems.map(({ item, loc }, idx) => {
                      const style = getMediaPinStyle(loc.mediaType);
                      const pct = Math.max(1, Math.min(99, Math.round(item.similarity * 100)));
                      return (
                        <li key={`ai-${loc.id}`}>
                          <button
                            type="button"
                            onClick={() => handleSelectAiResult(loc)}
                            className="w-full text-left px-3 py-2 flex items-center gap-2.5 hover:bg-white/5 transition-colors cursor-pointer"
                          >
                            <span
                              style={{ backgroundColor: style.fill }}
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-bold text-white truncate">
                                {loc.movieTitle}
                              </div>
                              <div className="text-[11px] text-zinc-400 truncate">
                                {loc.realSpot} · {loc.realCity}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                                idx === 0
                                  ? 'bg-amber-500/20 text-amber-300 border-amber-400/40'
                                  : 'bg-white/10 text-zinc-200 border-white/15'
                              }`}
                            >
                              {idx === 0 ? `Top match · ${pct}%` : `${pct}% match`}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}
          {suggestions.length > 0 && (
            <div>
              <div className="px-3.5 py-1.5 bg-white/5 border-b border-white/10 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                On CinephileAtlas
              </div>
              <ul role="listbox" className="divide-y divide-white/10">
                {suggestions.map((loc, index) => {
                  const isActive = index === activeIndex;
                  const mediaType = normalizeMediaType(loc.mediaType);
                  const pinBadgeClass =
                    mediaType === 'tv'
                      ? 'bg-blue-500/20 text-blue-400'
                      : mediaType === 'anime'
                        ? 'bg-purple-500/20 text-purple-400'
                        : mediaType === 'game'
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-rose-500/20 text-rose-400';

                  return (
                    <li key={loc.id} role="option" aria-selected={isActive}>
                      <button
                        type="button"
                        onClick={() => handleSelect(loc)}
                        onMouseEnter={() => setActiveIndex(index)}
                        className={`w-full text-left px-3.5 py-2.5 flex items-start gap-3 transition-colors cursor-pointer ${
                          isActive ? 'bg-white/10' : 'hover:bg-white/5'
                        }`}
                      >
                        <span
                          className={`mt-0.5 shrink-0 w-7 h-7 rounded-full flex items-center justify-center ${pinBadgeClass}`}
                        >
                          <MapPin className="w-4 h-4" />
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-sm text-zinc-100 truncate">
                              {loc.movieTitle}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {mediaType !== 'movie' && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                    mediaType === 'tv'
                                      ? 'bg-blue-500/25 text-blue-300'
                                      : mediaType === 'anime'
                                        ? 'bg-purple-500/25 text-purple-300'
                                        : 'bg-emerald-500/25 text-emerald-300'
                                  }`}
                                >
                                  {mediaType === 'tv'
                                    ? 'TV'
                                    : mediaType === 'anime'
                                      ? 'Anime'
                                      : 'Game'}
                                </span>
                              )}
                              <span className="text-xs font-mono text-zinc-400">
                                {loc.releaseYear}
                              </span>
                            </div>
                          </div>
                          <div className="text-xs text-zinc-400 truncate mt-0.5">
                            <span className="font-medium text-zinc-200">{loc.realSpot}</span> ·{' '}
                            {loc.realCity}, {loc.realCountry}
                          </div>
                          {loc.shotDiffersFromSet && (
                            <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-amber-300 bg-amber-500/15 border border-amber-400/25 px-1.5 py-0.5 rounded-md max-w-full truncate">
                              <Film className="w-3 h-3 shrink-0" />
                              <span className="truncate">Set in: {loc.movieSetting}</span>
                            </div>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {suggestions.length === 0 && !showGlobalSearchAction && (
            <div className="px-4 py-5 text-center text-sm text-zinc-400">
              Keep typing to search CinephileAtlas…
            </div>
          )}

          {/* Tier 2: Global Title Suggestions (Not on the map yet — Add Location) */}
          {trimmedQuery.length >= 2 &&
            onOpenAddWithPrefill &&
            (isLoadingTier2 || deduplicatedTier2.length > 0) && (
              <div className={suggestions.length > 0 ? 'border-t border-white/10' : ''}>
                <div className="px-3.5 py-1.5 bg-white/5 border-b border-white/10 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  <span>Not on the map yet — Add Location</span>
                  {isLoadingTier2 && <Loader2 className="w-3 h-3 animate-spin text-amber-300" />}
                </div>
                {deduplicatedTier2.length > 0 && (
                  <ul className="divide-y divide-white/10">
                    {deduplicatedTier2.map((item) => {
                      const badgeLabel =
                        item.mediaType === 'tv'
                          ? 'TV'
                          : item.mediaType === 'anime'
                            ? 'Anime'
                            : item.mediaType === 'game'
                              ? 'Game'
                              : 'Movie';
                      const badgeCls =
                        item.mediaType === 'tv'
                          ? 'bg-blue-500/20 text-blue-300 border-blue-400/30'
                          : item.mediaType === 'anime'
                            ? 'bg-purple-500/20 text-purple-300 border-purple-400/30'
                            : item.mediaType === 'game'
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30'
                              : 'bg-rose-500/20 text-rose-300 border-rose-400/30';

                      return (
                        <li key={`${item.mediaType}-${item.tmdbId ?? item.title}-${item.year ?? ''}`}>
                          <button
                            type="button"
                            onClick={() => handleSelectTier2(item)}
                            className="w-full text-left px-3.5 py-2 flex items-center gap-2.5 hover:bg-white/5 transition-colors cursor-pointer"
                          >
                            <MediaPoster
                              title={item.title}
                              mediaType={item.mediaType}
                              releaseYear={item.year ?? undefined}
                              posterUrl={item.posterUrl}
                              variant="thumb"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-xs sm:text-sm font-semibold text-zinc-100 truncate">
                                  {item.title}
                                </span>
                                {item.year && (
                                  <span className="text-xs font-mono text-zinc-400 shrink-0">
                                    ({item.year})
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${badgeCls}`}
                                >
                                  {badgeLabel}
                                </span>
                                {item.tmdbRating && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-amber-300">
                                    <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                                    {item.tmdbRating.toFixed(1)}
                                  </span>
                                )}
                              </div>
                            </div>
                            <span className="shrink-0 px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-400/30 text-[11px] font-bold text-rose-300">
                              + Add
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

          {trimmedQuery.length >= 2 && onOpenAddWithPrefill && (
            <div
              className={`p-3 ${
                suggestions.length > 0 || deduplicatedTier2.length > 0
                  ? 'border-t border-white/10 bg-zinc-900/40'
                  : ''
              }`}
            >
              {suggestions.length === 0 && deduplicatedTier2.length === 0 ? (
                <div className="space-y-2.5">
                  <p className="text-xs text-zinc-300 font-medium px-1">
                    Can&apos;t find &lsquo;{trimmedQuery}&rsquo; on the Atlas yet?
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenAddCustom}
                    className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                  >
                    <PlusCircle className="w-4 h-4 shrink-0" />
                    <span className="truncate">+ Add &ldquo;{trimmedQuery}&rdquo; Location</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleOpenAddCustom}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span className="truncate">
                    Missing a spot? + Add &ldquo;{trimmedQuery}&rdquo; Location
                  </span>
                </button>
              )}
            </div>
          )}

          {showGlobalSearchAction && (
            <div
              className={`p-3 ${
                suggestions.length > 0 ||
                deduplicatedTier2.length > 0 ||
                (trimmedQuery.length >= 2 && onOpenAddWithPrefill)
                  ? 'border-t border-white/10 bg-zinc-900/60'
                  : ''
              }`}
            >
              {suggestions.length === 0 && deduplicatedTier2.length === 0 && (
                <p className="text-xs text-zinc-400 mb-2 px-1">
                  Or search Wikidata &amp; TMDB live:
                </p>
              )}

              <button
                type="button"
                onClick={() => void handleGlobalSearch()}
                disabled={isSearchingGlobal}
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-60 border border-white/15 text-zinc-100 text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                {isSearchingGlobal ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                    <span>Searching global database…</span>
                  </>
                ) : (
                  <>
                    <Globe2 className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="truncate">
                      Search global database for &ldquo;{trimmedQuery}&rdquo;
                    </span>
                  </>
                )}
              </button>

              {globalFeedback && (
                <p className="mt-2 px-1 text-xs text-amber-300 font-medium text-center">
                  {globalFeedback}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
