import { memo } from 'react';
import { Flame, Gamepad2, Sparkles, X } from 'lucide-react';

interface WelcomeToastProps {
  visible: boolean;
  onTryDailyChallenge: () => void;
  onExploreGta6: () => void;
  onDismiss: () => void;
}

export const WelcomeToast = memo(function WelcomeToast({
  visible,
  onTryDailyChallenge,
  onExploreGta6,
  onDismiss,
}: WelcomeToastProps) {
  if (!visible) return null;

  return (
    <div
      style={{ bottom: 'max(0.85rem, env(safe-area-inset-bottom))' }}
      className="fixed left-3 right-16 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-full sm:max-w-md z-30 pointer-events-auto"
    >
      <div className="bg-zinc-950/92 backdrop-blur-xl text-zinc-100 rounded-2xl shadow-2xl border border-white/15 p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <span className="mt-0.5 w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <p className="text-xs font-medium text-zinc-200 leading-relaxed">
              New here? Try today&apos;s 3-question Daily Challenge or explore GTA 6 in Real Life.
            </p>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss welcome message"
            className="w-8 h-8 -mt-1 -mr-1 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onTryDailyChallenge}
            className="min-h-[38px] px-3 rounded-full bg-gradient-to-r from-amber-500 to-rose-600 hover:brightness-110 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-md cursor-pointer transition-transform active:scale-95"
          >
            <Flame className="w-3.5 h-3.5 fill-amber-100 text-amber-100" />
            <span>Daily Challenge</span>
          </button>

          <button
            type="button"
            onClick={onExploreGta6}
            className="min-h-[38px] px-3 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-transform active:scale-95"
          >
            <Gamepad2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>GTA 6 in Real Life</span>
          </button>
        </div>
      </div>
    </div>
  );
});
