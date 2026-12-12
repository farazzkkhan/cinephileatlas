import { memo } from 'react';
import { Sparkles, Stamp } from 'lucide-react';

export interface CelebrationNotice {
  id: number;
  title: string;
  subtitle: string;
  xpLabel?: string;
}

export const CelebrationToast = memo(function CelebrationToast({
  notice,
}: {
  notice: CelebrationNotice | null;
}) {
  if (!notice) return null;

  return (
    <div
      key={notice.id}
      className="fixed top-20 left-1/2 -translate-x-1/2 z-50 pointer-events-none px-4"
    >
      <div className="animate-stamp-thud bg-zinc-950/95 backdrop-blur-xl text-white rounded-2xl border-2 border-amber-400/80 shadow-[0_0_30px_rgba(245,158,11,0.4)] px-4 py-2.5 flex items-center gap-3">
        <span className="w-9 h-9 rounded-xl bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
          <Stamp className="w-5 h-5" />
        </span>
        <div className="min-w-0">
          <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
            <span>{notice.title}</span>
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="text-[11px] text-zinc-300 truncate">{notice.subtitle}</div>
        </div>
        {notice.xpLabel && (
          <span className="shrink-0 px-2.5 py-1 rounded-full bg-amber-400 text-zinc-950 font-mono text-[11px] font-extrabold">
            {notice.xpLabel}
          </span>
        )}
      </div>
    </div>
  );
});
