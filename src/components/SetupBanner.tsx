import { KeyRound, X } from 'lucide-react';
import { useState } from 'react';

export function SetupBanner() {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 md:left-auto md:right-20 md:bottom-5 md:max-w-md z-50 pointer-events-auto">
      <div className="bg-zinc-950/92 backdrop-blur-xl text-zinc-100 border border-amber-400/35 rounded-2xl shadow-2xl p-4 flex items-start gap-3">
        <div className="shrink-0 w-9 h-9 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center">
          <KeyRound className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0 text-xs leading-relaxed">
          <div className="font-semibold text-sm text-white mb-1">
            CinephileAtlas Live Globe Setup
          </div>
          <p className="text-zinc-300">
            Showing preview globe mode. Create a{' '}
            <code className="px-1.5 py-0.5 rounded bg-zinc-800 text-amber-300 font-mono text-[11px]">
              .env.local
            </code>{' '}
            file in the project root and paste:
          </p>
          <pre className="mt-2 p-2 rounded-lg bg-black/70 border border-white/10 text-[11px] font-mono text-emerald-300 overflow-x-auto select-all">
            VITE_GOOGLE_MAPS_API_KEY=your_api_key_here
          </pre>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss setup banner"
          className="shrink-0 p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
