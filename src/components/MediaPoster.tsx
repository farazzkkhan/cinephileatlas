import { useEffect, useState, type ReactNode } from 'react';
import { Film, Gamepad2, Sparkles, Tv } from 'lucide-react';
import { normalizeImageUrl, resolveMediaPoster } from '../services/posterService';
import { fetchTitleDetails } from '../services/titleMetadataService';
import { getMediaPinStyle, normalizeMediaType } from '../utils/mediaPinStyle';

interface MediaPosterProps {
  title: string;
  mediaType?: string;
  releaseYear?: number;
  tmdbId?: number;
  genre?: string;
  proofImageUrl?: string | null;
  posterUrl?: string | null;
  imageUrl?: string | null;
  variant?: 'poster' | 'poster-fluid' | 'card' | 'banner' | 'thumb';
  alt?: string;
  className?: string;
  imgClassName?: string;
  children?: ReactNode;
}

export function MediaPoster({
  title,
  mediaType: rawMediaType,
  releaseYear,
  tmdbId,
  genre,
  proofImageUrl,
  posterUrl,
  imageUrl,
  variant = 'poster',
  alt,
  className = '',
  imgClassName = '',
  children,
}: MediaPosterProps) {
  const mediaType = normalizeMediaType(rawMediaType);
  const style = getMediaPinStyle(mediaType);

  const normalizedProof = normalizeImageUrl(proofImageUrl);
  const normalizedInitial = normalizedProof || normalizeImageUrl(posterUrl) || normalizeImageUrl(imageUrl);

  const [initialFailed, setInitialFailed] = useState(false);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [resolvedFailed, setResolvedFailed] = useState(false);
  const [isResolving, setIsResolving] = useState(false);

  // Reset image states whenever inputs change
  useEffect(() => {
    setInitialFailed(false);
    setResolvedUrl(null);
    setResolvedFailed(false);
    setIsResolving(false);
  }, [title, mediaType, releaseYear, normalizedInitial]);

  // Trigger cached metadata + poster resolver when initial image is missing or errored
  useEffect(() => {
    if (normalizedProof) return;
    if (normalizedInitial && !initialFailed) return;
    if (resolvedUrl !== null || resolvedFailed) return;

    let active = true;
    setIsResolving(true);

    const resolveWaterfall = async () => {
      try {
        let found: string | null = null;

        if (mediaType !== 'game') {
          const details = await fetchTitleDetails({
            tmdbId,
            title,
            year: releaseYear,
            mediaType,
          });
          found = normalizeImageUrl(details?.posterUrl);
        }

        if (!found) {
          found = await resolveMediaPoster(title, mediaType, releaseYear);
        }

        if (!active) return;
        if (found && found !== normalizedInitial) {
          setResolvedUrl(found);
        } else {
          setResolvedFailed(true);
        }
      } finally {
        if (active) setIsResolving(false);
      }
    };

    void resolveWaterfall();

    return () => {
      active = false;
    };
  }, [
    normalizedProof,
    normalizedInitial,
    initialFailed,
    resolvedUrl,
    resolvedFailed,
    tmdbId,
    title,
    mediaType,
    releaseYear,
  ]);

  const activeSrc = normalizedProof
    ? normalizedProof
    : !initialFailed && normalizedInitial
      ? normalizedInitial
      : !resolvedFailed && resolvedUrl
        ? resolvedUrl
        : null;

  const containerSizeClass =
    variant === 'card'
      ? 'relative aspect-[16/10] w-full overflow-hidden bg-zinc-950'
      : variant === 'banner'
        ? 'relative w-full h-36 sm:h-40 rounded-xl overflow-hidden bg-zinc-950 border border-white/10'
        : variant === 'thumb'
          ? 'relative shrink-0 w-8 h-12 rounded-md overflow-hidden bg-zinc-950 border border-white/15'
          : variant === 'poster-fluid'
            ? 'relative w-full aspect-[2/3] rounded-lg overflow-hidden shadow-md bg-zinc-950 border border-white/10'
            : 'relative shrink-0 w-24 h-36 rounded-xl overflow-hidden shadow-md bg-zinc-950 border border-white/15';

  const categoryIcon =
    mediaType === 'game' ? (
      <Gamepad2 className="w-4 h-4" />
    ) : mediaType === 'tv' ? (
      <Tv className="w-4 h-4" />
    ) : mediaType === 'anime' ? (
      <Sparkles className="w-4 h-4" />
    ) : (
      <Film className="w-4 h-4" />
    );

  const handleImageError = () => {
    if (normalizedProof) {
      setInitialFailed(true);
      return;
    }
    if (!initialFailed && normalizedInitial) {
      setInitialFailed(true);
    } else {
      setResolvedFailed(true);
    }
  };

  return (
    <div className={`${containerSizeClass} ${className}`}>
      {activeSrc ? (
        <img
          src={activeSrc}
          alt={alt ?? `${title} poster`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={handleImageError}
          className={`w-full h-full object-cover ${imgClassName}`}
        />
      ) : isResolving ? (
        /* Dark Obsidian Shimmer Skeleton */
        <div className="w-full h-full animate-pulse bg-zinc-900 flex flex-col justify-between p-2.5">
          <div className="h-3 w-10 rounded bg-white/10" />
          <div className="space-y-1.5">
            <div className="h-3 w-4/5 rounded bg-white/10" />
            <div className="h-2.5 w-1/2 rounded bg-white/10" />
          </div>
        </div>
      ) : (
        /* Intentional Midnight Cinema Poster Fallback Card */
        <div
          style={{
            background: `linear-gradient(155deg, ${style.fill}45 0%, #121218 52%, #09090b 100%)`,
          }}
          className="w-full h-full flex flex-col justify-between text-white relative"
        >
          <div className="h-2 w-full bg-zinc-950/60 film-perforated-top border-b border-white/10 shrink-0" />

          <div
            className={`flex-1 flex flex-col justify-between ${
              variant === 'poster' || variant === 'poster-fluid' ? 'p-2.5' : 'p-3.5'
            }`}
          >
            <div className="flex items-center justify-between text-white/80">
              <span style={{ color: style.fill }}>{categoryIcon}</span>
              {releaseYear ? (
                <span className="text-[10px] font-mono font-bold tracking-wider px-1.5 py-0.5 rounded bg-black/40 border border-white/10">
                  {releaseYear}
                </span>
              ) : null}
            </div>

            {variant === 'poster' || variant === 'poster-fluid' ? (
              <div className="space-y-1">
                <div className="font-[family-name:var(--font-editorial)] text-xs font-bold leading-tight line-clamp-3 tracking-tight drop-shadow-xs">
                  {title}
                </div>
                <div className="text-[9px] uppercase tracking-widest text-white/65 truncate">
                  {genre ?? style.label}
                </div>
              </div>
            ) : variant === 'thumb' ? null : (
              <div className="flex items-center justify-center opacity-20 pb-4">
                <span style={{ color: style.fill }} className="scale-150">
                  {categoryIcon}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {children}
    </div>
  );
}
