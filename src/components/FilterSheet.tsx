import { memo } from 'react';
import { Bookmark, CheckCircle2, RotateCcw, Sparkles, X } from 'lucide-react';
import type {
  EraFilter,
  FilterChip,
  MediaFilter,
  PassportFilter,
} from '../types/location';
import { getMediaPinStyle } from '../utils/mediaPinStyle';

interface FilterSheetProps {
  isOpen: boolean;
  onClose: () => void;
  activeFilter: FilterChip;
  onSelectFilter: (filter: FilterChip) => void;
  mediaFilter: MediaFilter;
  onSelectMediaFilter: (filter: MediaFilter) => void;
  eraFilter: EraFilter;
  onSelectEraFilter: (era: EraFilter) => void;
  passportFilter: PassportFilter;
  onSelectPassportFilter: (pf: PassportFilter) => void;
  onResetAll: () => void;
  totalCount: number;
}

const CATEGORY_FILTERS: FilterChip[] = ['All', 'Shot ≠ Set', 'Action', 'Sci-Fi', 'Drama'];
const MEDIA_FILTERS: MediaFilter[] = ['All', 'Movies', 'TV Shows', 'Anime', 'Games'];
const ERA_FILTERS: EraFilter[] = ['All Eras', '70s', '80s', '90s', '2000s', '2010s', '2020s'];

export const FilterSheet = memo(function FilterSheet({
  isOpen,
  onClose,
  activeFilter,
  onSelectFilter,
  mediaFilter,
  onSelectMediaFilter,
  eraFilter,
  onSelectEraFilter,
  passportFilter,
  onSelectPassportFilter,
  onResetAll,
  totalCount,
}: FilterSheetProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end md:items-center justify-center md:p-6 pointer-events-auto">
      <div
        style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
        className="w-full md:max-w-md bg-zinc-950/95 backdrop-blur-xl text-zinc-100 rounded-t-3xl md:rounded-3xl shadow-2xl border border-white/15 max-h-[85vh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white">Filter Atlas</h2>
            <p className="text-xs font-mono text-amber-300">
              {totalCount.toLocaleString()} matching filming spots
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResetAll}
              className="min-h-[40px] px-3 rounded-xl text-xs font-semibold text-zinc-300 hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close filters"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-zinc-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto atlas-scroll px-5 py-4 space-y-5">
          {/* Media Type */}
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
              Media Type & Pin Color
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {MEDIA_FILTERS.map((m) => {
                const active = mediaFilter === m;
                const dotHex =
                  m === 'Movies'
                    ? getMediaPinStyle('movie').fill
                    : m === 'TV Shows'
                      ? getMediaPinStyle('tv').fill
                      : m === 'Anime'
                        ? getMediaPinStyle('anime').fill
                        : m === 'Games'
                          ? getMediaPinStyle('game').fill
                          : '#A1A1AA';

                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onSelectMediaFilter(m)}
                    className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                      active
                        ? 'bg-rose-600 text-white border-rose-400'
                        : 'bg-zinc-900 text-zinc-200 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <span
                      style={{ backgroundColor: dotHex }}
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/30"
                    />
                    <span>{m}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Era / Decade */}
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
              Release Decade
            </div>
            <div className="flex flex-wrap gap-2">
              {ERA_FILTERS.map((era) => {
                const active = eraFilter === era;
                return (
                  <button
                    key={era}
                    type="button"
                    onClick={() => onSelectEraFilter(era)}
                    className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-zinc-950 border-amber-300 font-bold'
                        : 'bg-zinc-900 text-zinc-200 border-white/10 hover:border-white/25'
                    }`}
                  >
                    {era}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Genre & Shot != Set */}
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
              Category & Genre
            </div>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_FILTERS.map((cat) => {
                const active = activeFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => onSelectFilter(cat)}
                    className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-zinc-950 border-white'
                        : 'bg-zinc-900 text-zinc-200 border-white/10 hover:border-white/25'
                    }`}
                  >
                    {cat === 'Shot ≠ Set' && (
                      <Sparkles
                        className={`w-3.5 h-3.5 ${active ? 'text-amber-600' : 'text-amber-400'}`}
                      />
                    )}
                    <span>{cat}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Passport Map Filter */}
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
              My Passport Filter
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onSelectPassportFilter('all')}
                className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                  passportFilter === 'all'
                    ? 'bg-white text-zinc-950 border-white'
                    : 'bg-zinc-900 text-zinc-200 border-white/10'
                }`}
              >
                All Pins
              </button>
              <button
                type="button"
                onClick={() => onSelectPassportFilter('visited')}
                className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                  passportFilter === 'visited'
                    ? 'bg-emerald-600 text-white border-emerald-400'
                    : 'bg-zinc-900 text-zinc-200 border-white/10'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Visited
              </button>
              <button
                type="button"
                onClick={() => onSelectPassportFilter('bucketList')}
                className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                  passportFilter === 'bucketList'
                    ? 'bg-amber-500 text-zinc-950 border-amber-300'
                    : 'bg-zinc-900 text-zinc-200 border-white/10'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                Bucket
              </button>
            </div>
          </div>
        </div>

        <div className="px-5 pt-3 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[46px] rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold cursor-pointer transition-colors"
          >
            Show {totalCount.toLocaleString()} Spots on Globe
          </button>
        </div>
      </div>
    </div>
  );
});
