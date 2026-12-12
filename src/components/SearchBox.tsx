import { memo, useEffect, useRef, useState } from 'react';
import { Film, Globe2, Loader2, MapPin, Search, X } from 'lucide-react';
import type { FilmingLocation } from '../types/location';
import { FilmAtlasLogo } from './FilmAtlasLogo';

interface SearchBoxProps {
  query: string;
  onQueryChange: (value: string) => void;
  suggestions: FilmingLocation[];
  onSelectLocation: (location: FilmingLocation) => void;
  onSearchGlobalDatabase: (query: string) => Promise<{ foundCount: number; error?: string }>;
}

export const SearchBox = memo(function SearchBox({
  query,
  onQueryChange,
  suggestions,
  onSelectLocation,
  onSearchGlobalDatabase,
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
    <div
      ref={containerRef}
      className="fixed top-3 left-3 right-3 md:top-4 md:left-4 md:right-auto md:w-[376px] z-40 pointer-events-auto"
    >
      <div className="bg-white rounded-full shadow-[0_2px_12px_rgba(0,0,0,0.22)] border border-slate-200/80 flex items-center h-12 px-3 gap-2.5 transition-shadow focus-within:shadow-[0_4px_18px_rgba(0,0,0,0.28)]">
        {/* Redesigned FilmAtlas SVG Pin + Reel Logo */}
        <div
          className="flex items-center pl-0.5 pr-2.5 border-r border-slate-200 shrink-0"
          title="FilmAtlas"
        >
          <FilmAtlasLogo size={26} showWordmark={true} compactWordmark={true} />
        </div>

        {/* Search Input */}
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
          placeholder="Search any movie, city, or setting..."
          aria-label="Search filming locations by movie title, real city, or in-movie setting"
          className="flex-1 min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none select-text"
        />

        {/* Clear or Search Icon */}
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
            className="p-1.5 rounded-full text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <span className="p-1.5 text-slate-400 pointer-events-none">
            <Search className="w-4 h-4" />
          </span>
        )}
      </div>

      {/* Autocomplete Suggestions + Global Wikidata Lookup Dropdown */}
      {showDropdown && (
        <div className="mt-2 bg-white rounded-2xl shadow-[0_6px_24px_rgba(0,0,0,0.22)] border border-slate-200/90 overflow-hidden max-h-[62vh] overflow-y-auto atlas-scroll">
          {suggestions.length > 0 && (
            <ul role="listbox" className="divide-y divide-slate-100">
              {suggestions.map((loc, index) => {
                const isActive = index === activeIndex;
                return (
                  <li key={loc.id} role="option" aria-selected={isActive}>
                    <button
                      type="button"
                      onClick={() => handleSelect(loc)}
                      onMouseEnter={() => setActiveIndex(index)}
                      className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                        isActive ? 'bg-slate-100' : 'hover:bg-slate-50'
                      }`}
                    >
                      <span className="mt-0.5 shrink-0 w-7 h-7 rounded-full bg-red-50 text-red-600 flex items-center justify-center">
                        <MapPin className="w-4 h-4" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-slate-900 truncate">
                            {loc.movieTitle}
                          </span>
                          <span className="text-xs text-slate-400 shrink-0">
                            {loc.releaseYear}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 truncate mt-0.5">
                          <span className="font-medium text-slate-700">{loc.realSpot}</span> ·{' '}
                          {loc.realCity}, {loc.realCountry}
                        </div>
                        {loc.shotDiffersFromSet && (
                          <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200/70 px-1.5 py-0.5 rounded-md max-w-full truncate">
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
            <div className="px-4 py-5 text-center text-sm text-slate-500">
              Keep typing to search FilmAtlas…
            </div>
          )}

          {showGlobalSearchAction && (
            <div
              className={`p-3 ${
                suggestions.length > 0 ? 'border-t border-slate-100 bg-slate-50/80' : ''
              }`}
            >
              {suggestions.length === 0 && (
                <p className="text-xs text-slate-500 mb-2.5 px-1">
                  Not found in local pins. Query Wikidata & TMDB live:
                </p>
              )}

              <button
                type="button"
                onClick={() => void handleGlobalSearch()}
                disabled={isSearchingGlobal}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-700 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                {isSearchingGlobal ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                    <span>Searching global database…</span>
                  </>
                ) : (
                  <>
                    <Globe2 className="w-4 h-4 text-red-400 shrink-0" />
                    <span className="truncate">
                      Search global database for &ldquo;{trimmedQuery}&rdquo;
                    </span>
                  </>
                )}
              </button>

              {globalFeedback && (
                <p className="mt-2 px-1 text-xs text-amber-700 font-medium text-center">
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
