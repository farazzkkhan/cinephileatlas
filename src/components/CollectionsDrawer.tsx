import { memo, useMemo } from 'react';
import { Clapperboard, Film, Gamepad2, Layers, Sparkles, X } from 'lucide-react';
import { CURATED_COLLECTIONS, type CuratedCollection } from '../data/collections';
import type { CollectionId, FilmingLocation } from '../types/location';

interface CollectionsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  allLocations: FilmingLocation[];
  activeCollectionId: CollectionId | null;
  onSelectCollection: (collection: CuratedCollection | null) => void;
}

export const CollectionsDrawer = memo(function CollectionsDrawer({
  isOpen,
  onClose,
  allLocations,
  activeCollectionId,
  onSelectCollection,
}: CollectionsDrawerProps) {
  const counts = useMemo(() => {
    const map = new Map<CollectionId, number>();
    for (const col of CURATED_COLLECTIONS) {
      map.set(col.id, allLocations.filter(col.predicate).length);
    }
    return map;
  }, [allLocations]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end md:items-center justify-center md:p-6 pointer-events-auto">
      <div
        style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        className="w-full md:max-w-lg bg-zinc-950/95 backdrop-blur-xl text-zinc-100 rounded-t-3xl md:rounded-3xl shadow-2xl border border-white/15 max-h-[84vh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-xl bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center justify-center">
              <Layers className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-white">Curated Film Collections</h2>
              <p className="text-xs text-zinc-400">
                Jump straight into themed global filming trails
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close collections"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-zinc-200 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto atlas-scroll p-5 space-y-3">
          {activeCollectionId && (
            <button
              type="button"
              onClick={() => {
                onSelectCollection(null);
                onClose();
              }}
              className="w-full min-h-[42px] rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-xs font-bold text-zinc-100 cursor-pointer"
            >
              Show All Global Pins (Clear Collection)
            </button>
          )}

          {CURATED_COLLECTIONS.map((col) => {
            const isActive = activeCollectionId === col.id;
            const count = counts.get(col.id) ?? 0;

            return (
              <button
                key={col.id}
                type="button"
                onClick={() => {
                  onSelectCollection(isActive ? null : col);
                  onClose();
                }}
                className={`w-full text-left p-4 rounded-2xl border transition-all flex items-start justify-between gap-3 cursor-pointer ${
                  isActive
                    ? 'bg-rose-600/20 border-rose-400 shadow-[0_0_18px_rgba(225,29,72,0.25)]'
                    : 'bg-zinc-900/80 border-white/10 hover:border-white/25 hover:bg-zinc-900'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`mt-0.5 shrink-0 w-9 h-9 rounded-xl border flex items-center justify-center ${
                      col.id === 'gta6-leonida'
                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-400/25'
                        : 'bg-amber-500/15 text-amber-400 border-amber-400/25'
                    }`}
                  >
                    {col.id === 'gta6-leonida' ? (
                      <Gamepad2 className="w-4 h-4" />
                    ) : col.id === 'shot-set-illusions' ? (
                      <Sparkles className="w-4 h-4" />
                    ) : col.id === 'anime-japan' ? (
                      <Clapperboard className="w-4 h-4" />
                    ) : (
                      <Film className="w-4 h-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white">{col.title}</div>
                    <div className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                      {col.subtitle}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 px-2.5 py-1 rounded-full bg-white/10 text-amber-300 font-mono text-[11px] font-bold">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
});
