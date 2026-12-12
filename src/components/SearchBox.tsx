import { memo, useEffect, useRef, useState } from 'react';
import { Film, Globe2, Loader2, MapPin, Search, X } from 'lucide-react';
import type { FilmingLocation } from '../types/location';
import { normalizeMediaType } from '../utils/mediaPinStyle';
import { CinephileAtlasLogo } from './CinephileAtlasLogo';

interface SearchBoxProps {
  query: string;
  onQueryChange: (value: string) => void;
  suggestions: FilmingLocation[];
  onSelectLocation: (location: FilmingLocation) => void;
  onSearchGlobalDatabase: (query: string) => Promise<{ foundCount: number; error?: string }>;
  showLogoInside?: boolean;
  rightSlot?: React.ReactNode;
}

export const SearchBox = memo(function SearchBox({
  query,
  onQueryChange,
  suggestions,
  onSelectLocation,
  onSearchGlobalDatabase,
  showLogoInside = true,
  rightSlot,
}: SearchBoxProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [isSearchingGlobal, setIsSearchingGlobal] = useState(false);
  const [globalFeedback, setGlobalFeedback] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setActiveIndex(-1);
    setGlobalFeedback(null);
  }, [query]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const trimmedQuery = query.trim();
  const showDropdown = isOpen && trimmedQuery.length > 0;
  const hasExactLocalTitle = suggestions.some(
    (s) => s.movieTitle.toLowerCase() === trimmedQuery.toLowerCase()
  );
  const showGlobalSearchAction = trimmedQuery.length >= 2 && !hasExactLocalTitle;

  const handleSelect = (location: FilmingLocation) => {
    onSelectLocation(location);
    onQueryChange(location.movieTitle);
    setIsOpen(false);
    inputRef.current?.blur();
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
      if (suggestions.length > 0) {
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
          <>
            {/* Mobile (< 768px): Compact CA monogram badge inside search pill */}
            <div
              className="flex md:hidden items-center pr-2 border-r border-white/15 shrink-0"
              title="CinephileAtlas"
            >
              <CinephileAtlasLogo size={20} monogramOnly={true} />
            </div>

            {/* Desktop (>= 768px): Full CinephileAtlas wordmark */}
            <div
              className="hidden md:flex items-center pr-2.5 border-r border-white/15 shrink-0"
              title="CinephileAtlas"
            >
              <CinephileAtlasLogo size={24} showWordmark={true} compactWordmark={true} />
            </div>
          </>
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
          placeholder="Search movie, TV, anime, city..."
          aria-label="Search filming locations by title, real city, or in-movie setting"
          className="flex-1 min-w-0 bg-transparent text-[13px] sm:text-sm text-zinc-100 placeholder:text-zinc-400 focus:outline-none select-text"
        />

        {query ? (
          <button
            type="button"
            onClick={() => {
              onQueryChange('');
              setGlobalFeedback(null);
              setIsOpen(false);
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

        {rightSlot && <div className="md:hidden shrink-0 flex items-center">{rightSlot}</div>}
      </div>

      {/* Autocomplete Dropdown (floats above Row 2 action strip) */}
      {showDropdown && (
        <div className="absolute left-0 right-0 top-full mt-2 bg-zinc-950/95 backdrop-blur-xl rounded-2xl shadow-2xl border border-white/15 overflow-hidden max-h-[60vh] overflow-y-auto atlas-scroll z-50">
          {suggestions.length > 0 && (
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
                      className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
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
          )}

          {suggestions.length === 0 && !showGlobalSearchAction && (
            <div className="px-4 py-5 text-center text-sm text-zinc-400">
              Keep typing to search CinephileAtlas…
            </div>
          )}

          {showGlobalSearchAction && (
            <div
              className={`p-3 ${
                suggestions.length > 0 ? 'border-t border-white/10 bg-zinc-900/60' : ''
              }`}
            >
              {suggestions.length === 0 && (
                <p className="text-xs text-zinc-400 mb-2.5 px-1">
                  Not in local pins. Query Wikidata & TMDB live:
                </p>
              )}

              <button
                type="button"
                onClick={() => void handleGlobalSearch()}
                disabled={isSearchingGlobal}
                className="w-full px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-rose-800 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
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
