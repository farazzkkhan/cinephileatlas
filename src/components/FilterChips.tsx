import { memo } from 'react';
import { Calendar, Sparkles } from 'lucide-react';
import type { EraFilter, FilterChip, MediaFilter } from '../types/location';

interface FilterChipsProps {
  activeFilter: FilterChip;
  onSelectFilter: (filter: FilterChip) => void;
  mediaFilter: MediaFilter;
  onSelectMediaFilter: (filter: MediaFilter) => void;
  eraFilter: EraFilter;
  onSelectEraFilter: (era: EraFilter) => void;
  totalCount: number;
}

const CATEGORY_FILTERS: FilterChip[] = ['All', 'Shot ≠ Set', 'Action', 'Sci-Fi', 'Drama'];
const MEDIA_FILTERS: MediaFilter[] = ['All', 'Movies', 'TV Shows', 'Anime'];
const ERA_FILTERS: EraFilter[] = ['All Eras', '70s', '80s', '90s', '2000s', '2010s', '2020s'];

export const FilterChips = memo(function FilterChips({
  activeFilter,
  onSelectFilter,
  mediaFilter,
  onSelectMediaFilter,
  eraFilter,
  onSelectEraFilter,
  totalCount,
}: FilterChipsProps) {
  return (
    <div className="hidden md:block fixed top-4 left-[440px] right-[290px] z-30 pointer-events-none">
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 pointer-events-auto">
        {/* Media Type Segmented Pills */}
        <div className="shrink-0 inline-flex items-center bg-white/95 backdrop-blur-sm rounded-full p-1 shadow-[0_2px_8px_rgba(0,0,0,0.2)] border border-slate-200/80 gap-0.5">
          {MEDIA_FILTERS.map((m) => {
            const isActive = mediaFilter === m;
            const dotColor =
              m === 'Movies'
                ? 'bg-red-500'
                : m === 'TV Shows'
                  ? 'bg-blue-600'
                  : m === 'Anime'
                    ? 'bg-purple-600'
                    : null;

            return (
              <button
                key={m}
                type="button"
                onClick={() => onSelectMediaFilter(m)}
                className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                }`}
              >
                {dotColor && <span className={`w-2 h-2 rounded-full ${dotColor}`} />}
                <span>{m}</span>
              </button>
            );
          })}
        </div>

        {/* Decade Era Selector */}
        <div className="shrink-0 relative inline-flex items-center bg-white/95 backdrop-blur-sm rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.2)] border border-slate-200/80 h-9 px-3 gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0 pointer-events-none" />
          <select
            value={eraFilter}
            onChange={(e) => onSelectEraFilter(e.target.value as EraFilter)}
            aria-label="Filter by release decade"
            className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer pr-1"
          >
            {ERA_FILTERS.map((era) => (
              <option key={era} value={era}>
                {era}
              </option>
            ))}
          </select>
        </div>

        {/* Genre & Shot ≠ Set Pills */}
        {CATEGORY_FILTERS.map((filter) => {
          const isActive = activeFilter === filter;
          return (
            <button
              key={filter}
              type="button"
              onClick={() => onSelectFilter(filter)}
              className={`shrink-0 inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-xs font-semibold shadow-[0_2px_8px_rgba(0,0,0,0.2)] border transition-all cursor-pointer ${
                isActive
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white/95 backdrop-blur-sm text-slate-700 border-slate-200/80 hover:bg-white hover:text-slate-950'
              }`}
            >
              {filter === 'Shot ≠ Set' && (
                <Sparkles
                  className={`w-3.5 h-3.5 ${isActive ? 'text-amber-300' : 'text-amber-600'}`}
                />
              )}
              <span>{filter}</span>
              {isActive && (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] bg-white/20 text-white">
                  {totalCount.toLocaleString()}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
});
