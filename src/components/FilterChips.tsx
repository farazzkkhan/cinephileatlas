import { memo } from 'react';
import { Sparkles } from 'lucide-react';
import type { FilterChip } from '../types/location';

interface FilterChipsProps {
  activeFilter: FilterChip;
  onSelectFilter: (filter: FilterChip) => void;
  totalCount: number;
}

const FILTERS: FilterChip[] = ['All', 'Shot ≠ Set', 'Action', 'Sci-Fi', 'Drama'];

export const FilterChips = memo(function FilterChips({
  activeFilter,
  onSelectFilter,
  totalCount,
}: FilterChipsProps) {
  return (
    <div className="fixed top-[68px] left-3 right-3 md:top-5 md:left-[404px] md:right-4 z-30 pointer-events-none">
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 pointer-events-auto">
        {FILTERS.map((filter) => {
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
