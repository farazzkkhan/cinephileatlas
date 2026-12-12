import { memo } from 'react';
import { ExternalLink, Play, X } from 'lucide-react';

interface TrailerModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  youtubeVideoId: string | null;
}

export function extractYoutubeId(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu.be')) {
      return parsed.pathname.replace('/', '').trim() || null;
    }
    if (parsed.searchParams.has('v')) {
      return parsed.searchParams.get('v')?.trim() || null;
    }
    const embedMatch = parsed.pathname.match(/\/embed\/([^/?]+)/);
    if (embedMatch) return embedMatch[1];
  } catch {
    return null;
  }
  return null;
}

export const TrailerModal = memo(function TrailerModal({
  isOpen,
  onClose,
  title,
  youtubeVideoId,
}: TrailerModalProps) {
  if (!isOpen || !youtubeVideoId) return null;

  const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(youtubeVideoId)}`;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 pointer-events-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl bg-slate-900 rounded-2xl overflow-hidden shadow-2xl border border-white/15"
      >
        <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-white/10">
          <div className="flex items-center gap-2 text-white min-w-0">
            <Play className="w-4 h-4 text-red-500 fill-red-500 shrink-0" />
            <span className="text-sm font-bold truncate">{title} — Trailer</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1"
            >
              <span>YouTube</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close trailer modal"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="relative w-full aspect-video bg-black">
          <iframe
            src={`https://www.youtube.com/embed/${encodeURIComponent(
              youtubeVideoId
            )}?autoplay=1&rel=0`}
            title={`${title} trailer`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0"
          />
        </div>
      </div>
    </div>
  );
});
