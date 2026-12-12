import { memo, useMemo, useState } from 'react';
import { Bookmark, CheckCircle2, MapPin, Stamp, Trash2, X } from 'lucide-react';
import type { FilmingLocation, PassportFilter } from '../types/location';

interface PassportDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  allLocations: FilmingLocation[];
  visitedIds: string[];
  bucketListIds: string[];
  passportFilter: PassportFilter;
  onChangePassportFilter: (filter: PassportFilter) => void;
  onToggleVisited: (id: string) => void;
  onToggleBucketList: (id: string) => void;
  onSelectLocation: (location: FilmingLocation) => void;
}

export const PassportDrawer = memo(function PassportDrawer({
  isOpen,
  onClose,
  allLocations,
  visitedIds,
  bucketListIds,
  passportFilter,
  onChangePassportFilter,
  onToggleVisited,
  onToggleBucketList,
  onSelectLocation,
}: PassportDrawerProps) {
  const [tab, setTab] = useState<'visited' | 'bucketList'>('visited');

  const locationMap = useMemo(() => {
    const map = new Map<string, FilmingLocation>();
    for (const loc of allLocations) map.set(loc.id, loc);
    return map;
  }, [allLocations]);

  const visitedItems = useMemo(
    () =>
      visitedIds
        .map((id) => locationMap.get(id))
        .filter((x): x is FilmingLocation => Boolean(x)),
    [visitedIds, locationMap]
  );

  const bucketItems = useMemo(
    () =>
      bucketListIds
        .map((id) => locationMap.get(id))
        .filter((x): x is FilmingLocation => Boolean(x)),
    [bucketListIds, locationMap]
  );

  if (!isOpen) return null;

  const activeItems = tab === 'visited' ? visitedItems : bucketItems;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end md:items-center md:justify-end pointer-events-auto">
      <div
        style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        className="w-full md:w-[400px] md:h-full bg-white rounded-t-3xl md:rounded-none shadow-2xl max-h-[84vh] md:max-h-none flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-xl bg-slate-900 text-amber-300 flex items-center justify-center">
              <Stamp className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">CinephileAtlas Passport</h2>
              <p className="text-xs text-slate-500">
                {visitedItems.length} visited · {bucketItems.length} bucket list
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close passport drawer"
            className="w-11 h-11 rounded-full text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Map Filter Quick Toggle */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Map Visibility Filter
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onChangePassportFilter('all')}
              className={`min-h-[40px] px-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                passportFilter === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Show All
            </button>
            <button
              type="button"
              onClick={() => onChangePassportFilter('visited')}
              className={`min-h-[40px] px-2 rounded-xl text-xs font-semibold border inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                passportFilter === 'visited'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Visited
            </button>
            <button
              type="button"
              onClick={() => onChangePassportFilter('bucketList')}
              className={`min-h-[40px] px-2 rounded-xl text-xs font-semibold border inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                passportFilter === 'bucketList'
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              Bucket List
            </button>
          </div>
        </div>

        {/* Visited / Bucket List Tabs */}
        <div className="px-5 pt-3">
          <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setTab('visited')}
              className={`min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                tab === 'visited' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Visited ({visitedItems.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('bucketList')}
              className={`min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                tab === 'bucketList' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5 text-amber-500" />
              <span>Bucket List ({bucketItems.length})</span>
            </button>
          </div>
        </div>

        {/* Saved Locations List */}
        <div className="flex-1 overflow-y-auto atlas-scroll p-5 space-y-2.5">
          {activeItems.length === 0 ? (
            <div className="text-center py-10 px-4">
              <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                {tab === 'visited' ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : (
                  <Bookmark className="w-6 h-6" />
                )}
              </div>
              <p className="text-sm font-semibold text-slate-800">
                {tab === 'visited' ? 'No visited spots yet' : 'Your bucket list is empty'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Open any pin on the map and tap{' '}
                {tab === 'visited' ? '“Visited”' : '“Bucket List”'} to log your film travels.
              </p>
            </div>
          ) : (
            activeItems.map((loc) => (
              <div
                key={loc.id}
                className="p-3 rounded-2xl border border-slate-200 hover:border-slate-300 bg-white flex items-center justify-between gap-2.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectLocation(loc);
                    onClose();
                  }}
                  className="flex-1 min-w-0 text-left flex items-start gap-2.5 cursor-pointer"
                >
                  <span
                    className={`mt-0.5 shrink-0 w-7 h-7 rounded-full flex items-center justify-center ${
                      tab === 'visited'
                        ? 'bg-emerald-50 text-emerald-600'
                        : 'bg-amber-50 text-amber-600'
                    }`}
                  >
                    <MapPin className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">
                      {loc.movieTitle}
                    </div>
                    <div className="text-[11px] text-slate-600 truncate">
                      {loc.realSpot} · {loc.realCity}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    tab === 'visited'
                      ? onToggleVisited(loc.id)
                      : onToggleBucketList(loc.id)
                  }
                  aria-label="Remove from list"
                  className="w-10 h-10 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
});
