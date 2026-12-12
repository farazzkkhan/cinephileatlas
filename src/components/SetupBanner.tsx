import { KeyRound, X } from 'lucide-react';
import { useState } from 'react';

export function SetupBanner() {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 md:left-auto md:right-20 md:bottom-5 md:max-w-md z-50 pointer-events-auto">
      <div className="bg-slate-900/95 backdrop-blur-md text-slate-100 border border-amber-400/40 rounded-2xl shadow-2xl p-4 flex items-start gap-3">
        <div className="shrink-0 w-9 h-9 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center">
          <KeyRound className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0 text-xs leading-relaxed">
          <div className="font-semibold text-sm text-white mb-1">
            Google Maps API Key Required for Live Globe
          </div>
          <p className="text-slate-300">
            Showing preview globe mode. Create a{' '}
            <code className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-mono text-[11px]">
              .env.local
            </code>{' '}
            file in the project root and paste:
          </p>
          <pre className="mt-2 p-2 rounded-lg bg-slate-950/90 border border-slate-800 text-[11px] font-mono text-emerald-300 overflow-x-auto select-all">
            VITE_GOOGLE_MAPS_API_KEY=your_api_key_here
          </pre>
          <p className="mt-1.5 text-slate-400">
            Optional: add{' '}
            <code className="font-mono text-slate-300">VITE_TMDB_API_KEY</code> for TMDB movie
            posters, then restart the dev server.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss setup banner"
          className="shrink-0 p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
