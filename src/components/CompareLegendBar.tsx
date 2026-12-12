import { memo } from 'react';
import { Users, X } from 'lucide-react';

interface CompareLegendBarProps {
  friendUsername: string;
  bothCount: number;
  friendOnlyCount: number;
  youOnlyCount: number;
  onExitCompare: () => void;
}

export const CompareLegendBar = memo(function CompareLegendBar({
  friendUsername,
  bothCount,
  friendOnlyCount,
  youOnlyCount,
  onExitCompare,
}: CompareLegendBarProps) {
  return (
    <div className="w-full max-w-[540px] bg-zinc-950/90 backdrop-blur-xl text-white rounded-2xl shadow-2xl border border-white/15 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex items-center gap-2">
        <Users className="w-4 h-4 text-blue-400 shrink-0" />
        <span className="text-xs font-bold">Comparing with @{friendUsername}</span>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
          Both ({bothCount})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
          @{friendUsername} ({friendOnlyCount})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
          Only You ({youOnlyCount})
        </span>
      </div>

      <button
        type="button"
        onClick={onExitCompare}
        className="px-3 py-1.5 rounded-full bg-white text-zinc-950 hover:bg-zinc-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
        <span>Exit Compare</span>
      </button>
    </div>
  );
});
