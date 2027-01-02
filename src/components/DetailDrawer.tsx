import { memo, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Bookmark,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Compass,
  ExternalLink,
  EyeOff,
  Film,
  Flag,
  Footprints,
  Loader2,
  LocateFixed,
  Lock,
  LogIn,
  MapPin,
  Play,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Ticket,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { aiVerifyRecreation, type AiVerifyResponse } from '../services/aiSearchService';
import {
  REPORT_REASONS,
  submitLocationReport,
  type ReportReason,
} from '../services/moderationService';
import {
  normalizeImageUrl,
} from '../services/posterService';
import {
  fetchPinVerification,
  type LocationRelationType,
  type PinVerificationRecord,
} from '../services/pinVerificationService';
import {
  fetchTitleDetails,
  type TitleDetails,
} from '../services/titleMetadataService';
import { fetchTmdbMovieMetadata, type TmdbMovieMetadata } from '../services/tmdbService';
import {
  adjustCachedLocationStats,
  fetchLocationStats,
  type LocationStats,
} from '../services/userProgressService';
import type { FilmingLocation } from '../types/location';
import { formatDistance, haversineDistanceKm } from '../utils/geoUtils';
import { getMediaPinStyle, normalizeMediaType } from '../utils/mediaPinStyle';
import type { PassportEntry } from '../utils/gamification';
import { MediaPoster } from './MediaPoster';
import { MovieVsRealSlider } from './MovieVsRealSlider';
import { RecreateShotModal } from './RecreateShotModal';
import { StreetViewEmbed } from './StreetViewEmbed';
import { extractYoutubeId, TrailerModal } from './TrailerModal';

export type MobileSheetState = 'peek' | 'half' | 'full';

interface DetailDrawerProps {
  location: FilmingLocation | null;
  mobileSheetState: MobileSheetState;
  onMobileSheetStateChange: (state: MobileSheetState) => void;
  siblingLocations: FilmingLocation[];
  cityLocationCount: number;
  hasApiKey: boolean;
  googleMapsApiKey: string;
  passportEntry?: PassportEntry;
  onToggleVisited: (location: FilmingLocation) => void;
  onToggleBucketList: (location: FilmingLocation) => void;
  onGpsVerifyLocation: (location: FilmingLocation) => void;
  onSaveRecreatedShot: (location: FilmingLocation, thumbnailDataUrl: string) => Promise<void>;
  onStartCityTour: (city: string, startStop: FilmingLocation) => void;
  onStartTitleTour: (title: string, startStop: FilmingLocation) => void;
  onClose: () => void;
  onSelectLocation: (location: FilmingLocation) => void;
  coLocatedCount?: number;
  onBackToCoLocated?: () => void;
  onOpenProfile?: (username: string) => void;
  onHideCommunityLocation?: (location: FilmingLocation) => Promise<void>;
  onDeleteCommunityLocation?: (location: FilmingLocation) => Promise<void>;
  onSceneVerified?: (location: FilmingLocation, proofUrl: string) => void;
  onNotify?: (title: string, subtitle?: string) => void;
}

type DrawerTab = 'overview' | 'streetview';
const GPS_VERIFY_RADIUS_METERS = 250;

function LetterboxdDots() {
  return (
    <svg
      width="16"
      height="6"
      viewBox="0 0 18 6"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="3" cy="3" r="2.6" fill="#FF8000" />
      <circle cx="9" cy="3" r="2.6" fill="#00E054" />
      <circle cx="15" cy="3" r="2.6" fill="#40BCF4" />
    </svg>
  );
}

function formatLocationRelation(relation: LocationRelationType): string {
  switch (relation) {
    case 'shot_on_location':
      return 'Shot on Location';
    case 'real_life_inspiration':
      return 'Real-Life Inspiration';
    case 'set_here_filmed_elsewhere':
      return 'Set Here / Filmed Elsewhere';
    default:
      return 'Cross-Checked';
  }
}

export const DetailDrawer = memo(function DetailDrawer({
  location,
  mobileSheetState,
  onMobileSheetStateChange,
  siblingLocations,
  cityLocationCount,
  hasApiKey,
  googleMapsApiKey,
  passportEntry,
  onToggleVisited,
  onToggleBucketList,
  onGpsVerifyLocation,
  onSaveRecreatedShot,
  onStartCityTour,
  onStartTitleTour,
  onClose,
  onSelectLocation,
  coLocatedCount,
  onBackToCoLocated,
  onOpenProfile,
  onHideCommunityLocation,
  onDeleteCommunityLocation,
  onSceneVerified,
  onNotify,
}: DetailDrawerProps) {
  const { session, user, profile, signInWithGoogle } = useAuth();
  const [activeTab, setActiveTab] = useState<DrawerTab>('overview');
  const [dragHeightPx, setDragHeightPx] = useState<number | null>(null);
  const [isTrailerOpen, setIsTrailerOpen] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isCheckingGps, setIsCheckingGps] = useState(false);
  const [spotLinkCopied, setSpotLinkCopied] = useState(false);

  // Moderation & Report state
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason>('Fake / Wrong Location');
  const [reportDetails, setReportDetails] = useState('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  // Admin & Author Delete/Hide state
  const [adminConfirmAction, setAdminConfirmAction] = useState<'hide' | 'delete' | null>(null);
  const [isModActionLoading, setIsModActionLoading] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isDeletingPin, setIsDeletingPin] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [gpsFeedback, setGpsFeedback] = useState<{
    kind: 'success' | 'far' | 'error';
    message: string;
  } | null>(null);

  const [tmdbMeta, setTmdbMeta] = useState<TmdbMovieMetadata>({
    posterUrl: null,
    backdropUrl: null,
    overview: null,
    rating: null,
    youtubeTrailerKey: null,
  });
  const [titleDetails, setTitleDetails] = useState<TitleDetails | null>(null);
  const [locationStats, setLocationStats] = useState<LocationStats | null>(null);
  const [pinVerification, setPinVerification] = useState<PinVerificationRecord | null>(null);
  const [showAiCrossCheckInfo, setShowAiCrossCheckInfo] = useState(false);

  // AI Recreation Verification state
  const [verifyProofFile, setVerifyProofFile] = useState<File | null>(null);
  const [verifyProofPreviewUrl, setVerifyProofPreviewUrl] = useState<string | null>(null);
  const [isVerifyingAi, setIsVerifyingAi] = useState(false);
  const [verifyAiResult, setVerifyAiResult] = useState<AiVerifyResponse | null>(null);
  const [localVerifiedOverride, setLocalVerifiedOverride] = useState<{
    proofUrl: string;
    verified: boolean;
  } | null>(null);
  const verifyFileInputRef = useRef<HTMLInputElement>(null);
  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const dragSessionRef = useRef<{
    startY: number;
    startHeight: number;
    moved: boolean;
  } | null>(null);
  const suppressPeekTapRef = useRef(false);

  useEffect(() => {
    setActiveTab('overview');
    setDragHeightPx(null);
    setIsTrailerOpen(false);
    setIsCameraOpen(false);
    setIsCheckingGps(false);
    setSpotLinkCopied(false);
    setIsReportOpen(false);
    setReportReason('Fake / Wrong Location');
    setReportDetails('');
    setIsSubmittingReport(false);
    setReportFeedback(null);
    setAdminConfirmAction(null);
    setIsModActionLoading(false);
    setConfirmingDelete(false);
    setIsDeletingPin(false);
    setDeleteError(null);
    setGpsFeedback(null);
    setVerifyProofFile(null);
    setVerifyProofPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setIsVerifyingAi(false);
    setVerifyAiResult(null);
    setLocalVerifiedOverride(null);
    scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [location?.id]);

  useEffect(() => {
    return () => {
      if (verifyProofPreviewUrl) {
        URL.revokeObjectURL(verifyProofPreviewUrl);
      }
    };
  }, [verifyProofPreviewUrl]);

  useEffect(() => {
    if (!location) return;
    let active = true;

    setLocationStats(null);
    fetchLocationStats(location.id).then((stats) => {
      if (active) setLocationStats(stats);
    });

    setPinVerification(null);
    setShowAiCrossCheckInfo(false);
    fetchPinVerification(location.id).then((rec) => {
      if (active) setPinVerification(rec);
    });

    setTitleDetails(null);
    const normalizedMt = normalizeMediaType(location.mediaType);
    if (normalizedMt !== 'game') {
      fetchTitleDetails({
        title: location.movieTitle,
        year: location.releaseYear,
        mediaType: normalizedMt,
      }).then((details) => {
        if (active) setTitleDetails(details);
      });
    }

    setTmdbMeta({
      posterUrl: location.tmdbPosterUrl ?? null,
      backdropUrl: location.tmdbBackdropUrl ?? null,
      overview: location.tmdbOverview ?? null,
      rating: location.tmdbRating ?? null,
      youtubeTrailerKey: null,
    });

    fetchTmdbMovieMetadata(
      location.movieTitle,
      location.releaseYear,
      location.mediaType ?? 'movie'
    ).then((meta) => {
      if (active) {
        setTmdbMeta({
          posterUrl: meta.posterUrl ?? location.tmdbPosterUrl ?? null,
          backdropUrl: meta.backdropUrl ?? location.tmdbBackdropUrl ?? null,
          overview: meta.overview ?? location.tmdbOverview ?? null,
          rating: meta.rating ?? location.tmdbRating ?? null,
          youtubeTrailerKey: meta.youtubeTrailerKey,
        });
      }
    });

    return () => {
      active = false;
    };
  }, [
    location?.id,
    location?.movieTitle,
    location?.releaseYear,
    location?.mediaType,
    location?.tmdbPosterUrl,
    location?.tmdbBackdropUrl,
    location?.tmdbOverview,
    location?.tmdbRating,
  ]);

  if (!location) return null;

  const isVisited = Boolean(passportEntry?.isVisited);
  const isBucketListed = Boolean(passportEntry?.isBucketList);
  const isGpsVerified = Boolean(passportEntry?.gpsVerified);
  const recreatedPhotoUrl = passportEntry?.recreatedPhotoUrl ?? null;

  const mediaType = normalizeMediaType(location.mediaType);
  const pinStyle = getMediaPinStyle(mediaType);
  const isGame = mediaType === 'game';
  const storyLocationName = location.fictionalLocation || location.movieSetting;
  const accessStatus = location.accessStatus ?? 'public';
  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${location.lat},${location.lng}`;
  const resolvedImdbUrl =
    titleDetails?.imdbUrl ??
    (location.imdbId ? `https://www.imdb.com/title/${location.imdbId}` : null);
  const resolvedTmdbRating = titleDetails?.tmdbRating ?? tmdbMeta.rating;
  const resolvedPosterUrl = titleDetails?.posterUrl ?? tmdbMeta.posterUrl ?? location.tmdbPosterUrl;
  const resolvedOverview = titleDetails?.overview ?? tmdbMeta.overview;

  // Strict Visibility Gate: comparison slider renders ONLY for verified user-uploaded scene photos
  const referenceSceneUrl =
    normalizeImageUrl(location.proofImageUrl) ||
    normalizeImageUrl(location.sceneStillUrl) ||
    normalizeImageUrl(tmdbMeta.backdropUrl) ||
    null;
  const effectiveProofUrl = localVerifiedOverride?.proofUrl ?? location.proofImageUrl;
  const effectiveSceneVerified =
    localVerifiedOverride?.verified === true || location.sceneVerified === true;
  const hasVerifiedSceneComparison = effectiveSceneVerified && Boolean(effectiveProofUrl);
  const verifiedComparisonStillUrl = hasVerifiedSceneComparison
    ? normalizeImageUrl(effectiveProofUrl)
    : null;
  const streetViewStaticUrl = googleMapsApiKey
    ? `https://maps.googleapis.com/maps/api/streetview?size=800x450&location=${location.lat},${location.lng}&return_error_code=true&key=${encodeURIComponent(
        googleMapsApiKey
      )}`
    : null;
  const realLifeUrl = normalizeImageUrl(location.realLifePhotoUrl) || streetViewStaticUrl;

  const handleVerifyProofFileChange = (file: File | null | undefined) => {
    if (!file) return;
    setVerifyAiResult(null);
    setVerifyProofFile(file);
    setVerifyProofPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  };

  const handleVerifyMatchWithAi = async () => {
    if (!verifyProofFile || !referenceSceneUrl || isVerifyingAi) return;
    setIsVerifyingAi(true);
    setVerifyAiResult(null);
    try {
      const result = await aiVerifyRecreation({
        file: verifyProofFile,
        referenceUrl: referenceSceneUrl,
        locationId: location.id,
        updateDb: Boolean(location.isCommunity || location.isCommunityPin),
        accessToken: session?.access_token,
      });
      setVerifyAiResult(result);
      if (result.verified && verifyProofPreviewUrl) {
        setLocalVerifiedOverride({ proofUrl: verifyProofPreviewUrl, verified: true });
        onSceneVerified?.(location, verifyProofPreviewUrl);
        onNotify?.(
          'AI Scene Match Verified!',
          `${result.percent}% visual similarity — comparison slider unlocked.`
        );
      }
    } finally {
      setIsVerifyingAi(false);
    }
  };

  const handleToggleVisitedClick = () => {
    if (user) {
      const visitedDelta = isVisited ? -1 : 1;
      const updated = adjustCachedLocationStats(location.id, { visitedDelta });
      setLocationStats(updated);
    }
    onToggleVisited(location);
  };

  const handleToggleBucketClick = () => {
    if (user) {
      const bucketDelta = isBucketListed ? -1 : 1;
      const updated = adjustCachedLocationStats(location.id, { bucketDelta });
      setLocationStats(updated);
    }
    onToggleBucketList(location);
  };

  const youtubeVideoId =
    extractYoutubeId(location.youtubeTrailerUrl) || tmdbMeta.youtubeTrailerKey || null;
  const youtubeSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    `${location.movieTitle} official trailer`
  )}`;

  const accessBadge =
    accessStatus === 'ticketed'
      ? {
          label: 'Ticket Required',
          className: 'bg-amber-500/15 text-amber-200 border-amber-400/35',
          icon: <Ticket className="w-3.5 h-3.5 text-amber-400 shrink-0" />,
        }
      : accessStatus === 'private_exterior'
        ? {
            label: 'Private Property – View from Street',
            className: 'bg-rose-500/15 text-rose-200 border-rose-400/35',
            icon: <Lock className="w-3.5 h-3.5 text-rose-400 shrink-0" />,
          }
        : {
            label: 'Public Access',
            className: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35',
            icon: <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />,
          };

  const handleShareSpot = async () => {
    const url = `${window.location.origin}/spot/${encodeURIComponent(location.id)}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${location.movieTitle} — CinephileAtlas`,
          text: `Check out this real-life filming spot: ${location.realSpot}`,
          url,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setSpotLinkCopied(true);
      onNotify?.('Spot link copied!', `${location.movieTitle} · ${location.realSpot}`);
      window.setTimeout(() => setSpotLinkCopied(false), 2500);
    } catch {
      onNotify?.('Share Spot', url);
    }
  };

  const handleSubmitReport = async () => {
    if (!user || isSubmittingReport) return;
    setIsSubmittingReport(true);
    setReportFeedback(null);
    try {
      const res = await submitLocationReport({
        locationId: location.id,
        locationTitle: `${location.movieTitle} — ${location.realSpot}`,
        isCommunity: Boolean(location.isCommunity || location.isCommunityPin),
        reportedBy: user.id,
        reason: reportReason,
        details: reportDetails,
      });
      setReportFeedback({
        kind: res.ok ? 'success' : 'error',
        message: res.message,
      });
      if (res.ok) {
        setReportDetails('');
      }
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const handleVerifyHere = () => {
    if (!navigator.geolocation) {
      setGpsFeedback({
        kind: 'error',
        message: 'Geolocation is not supported in this browser.',
      });
      return;
    }

    setIsCheckingGps(true);
    setGpsFeedback(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsCheckingGps(false);
        const distKm = haversineDistanceKm(
          { lat: pos.coords.latitude, lng: pos.coords.longitude },
          { lat: location.lat, lng: location.lng }
        );
        const distMeters = distKm * 1000;

        if (distMeters <= GPS_VERIFY_RADIUS_METERS) {
          if (user && !isVisited) {
            setLocationStats(adjustCachedLocationStats(location.id, { visitedDelta: 1 }));
          }
          onGpsVerifyLocation(location);
          setGpsFeedback({
            kind: 'success',
            message: `GPS Verified! (${Math.round(distMeters)} m away) — Gold Stamp + 50 XP earned.`,
          });
        } else {
          setGpsFeedback({
            kind: 'far',
            message: `You are ${formatDistance(distKm)} away. Stand within 250 m for a GPS-Verified stamp (+50 XP), or log a standard visit (+10 XP).`,
          });
        }
      },
      (err) => {
        setIsCheckingGps(false);
        setGpsFeedback({
          kind: 'error',
          message:
            err.code === err.PERMISSION_DENIED
              ? 'Location permission denied. Enable GPS access to verify on location.'
              : 'Could not read your GPS coordinates. Please try again.',
        });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  };

  const getStateHeightPx = (state: MobileSheetState): number => {
    const vh = typeof window !== 'undefined' ? window.innerHeight : 700;
    if (state === 'peek') return 76;
    if (state === 'full') return Math.round(vh * 0.88);
    return Math.round(vh * 0.45);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const startY = e.touches[0]?.clientY;
    if (startY === undefined) return;
    dragSessionRef.current = {
      startY,
      startHeight: getStateHeightPx(mobileSheetState),
      moved: false,
    };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const session = dragSessionRef.current;
    const currentY = e.touches[0]?.clientY;
    if (!session || currentY === undefined) return;
    const deltaUp = session.startY - currentY;
    if (Math.abs(deltaUp) > 6) {
      session.moved = true;
    }
    const vh = typeof window !== 'undefined' ? window.innerHeight : 700;
    const clamped = Math.max(40, Math.min(Math.round(vh * 0.9), session.startHeight + deltaUp));
    setDragHeightPx(clamped);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const session = dragSessionRef.current;
    dragSessionRef.current = null;
    if (!session) return;

    const endY = e.changedTouches[0]?.clientY ?? session.startY;
    const deltaUp = session.startY - endY;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 700;
    const finalHeight = session.startHeight + deltaUp;

    setDragHeightPx(null);

    if (session.moved) {
      suppressPeekTapRef.current = true;
      window.setTimeout(() => {
        suppressPeekTapRef.current = false;
      }, 150);
    } else {
      return;
    }

    // Flick gesture detection
    if (deltaUp > 32) {
      if (mobileSheetState === 'peek') {
        onMobileSheetStateChange(deltaUp > 180 ? 'full' : 'half');
      } else {
        onMobileSheetStateChange('full');
      }
      return;
    }

    if (deltaUp < -32) {
      if (mobileSheetState === 'full') {
        onMobileSheetStateChange(deltaUp < -220 ? 'peek' : 'half');
      } else if (mobileSheetState === 'half') {
        onMobileSheetStateChange('peek');
      } else {
        onClose();
      }
      return;
    }

    // Snap by final height if released gently
    if (finalHeight < 56) {
      onClose();
    } else if (finalHeight < vh * 0.28) {
      onMobileSheetStateChange('peek');
    } else if (finalHeight < vh * 0.66) {
      onMobileSheetStateChange('half');
    } else {
      onMobileSheetStateChange('full');
    }
  };

  const isPeekView = mobileSheetState === 'peek' && (dragHeightPx === null || dragHeightPx < 105);
  const mobileHeightClass =
    mobileSheetState === 'peek'
      ? 'h-[calc(76px+env(safe-area-inset-bottom))]'
      : mobileSheetState === 'full'
        ? 'h-[88vh]'
        : 'h-[45vh]';

  return (
    <>
      <aside
        aria-label={`${location.movieTitle} filming details`}
        style={{
          paddingBottom: 'env(safe-area-inset-bottom)',
          ...(dragHeightPx !== null
            ? { height: `calc(${dragHeightPx}px + env(safe-area-inset-bottom))` }
            : {}),
        }}
        className={`fixed z-40 md:z-30 bg-zinc-950/92 backdrop-blur-xl text-zinc-100 shadow-2xl border border-white/15 flex flex-col pointer-events-auto overflow-hidden
          ${dragHeightPx !== null ? 'transition-none' : 'transition-[height,transform] duration-300 ease-out'}
          inset-x-0 bottom-0 rounded-t-3xl ${dragHeightPx === null ? mobileHeightClass : ''}
          md:h-auto md:inset-x-auto md:top-[72px] md:left-4 md:bottom-4 md:w-[408px] md:max-h-none md:rounded-3xl`}
      >
        {/* Mobile Bottom Sheet Header / Peek Bar */}
        {isPeekView ? (
          <div
            role="button"
            tabIndex={0}
            aria-label={`Expand ${location.movieTitle} details`}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onClick={() => {
              if (suppressPeekTapRef.current) return;
              onMobileSheetStateChange('half');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onMobileSheetStateChange('half');
              }
            }}
            className="md:hidden h-[76px] px-4 flex flex-col justify-center shrink-0 cursor-pointer touch-none select-none"
          >
            <span className="w-9 h-1 rounded-full bg-white/30 mx-auto mb-2" />
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span
                  style={{ backgroundColor: pinStyle.fill }}
                  className="w-3 h-3 rounded-full shrink-0 border border-white/40"
                />
                <span className="text-sm font-bold text-white truncate">
                  {location.movieTitle}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <span className="w-8 h-8 rounded-full text-zinc-300 flex items-center justify-center">
                  <ChevronUp className="w-4 h-4" />
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                  }}
                  aria-label="Close location drawer"
                  className="w-9 h-9 rounded-full bg-white/10 text-zinc-200 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            className="md:hidden flex items-center justify-between px-4 pt-2 pb-1 shrink-0 touch-none select-none border-b border-white/5"
          >
            <button
              type="button"
              onClick={() =>
                onMobileSheetStateChange(mobileSheetState === 'full' ? 'half' : 'peek')
              }
              aria-label="Collapse sheet"
              className="w-10 h-10 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer"
            >
              <ChevronDown className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() =>
                onMobileSheetStateChange(mobileSheetState === 'full' ? 'half' : 'full')
              }
              aria-label={mobileSheetState === 'full' ? 'Snap to half sheet' : 'Expand to full sheet'}
              className="min-h-[40px] flex flex-col items-center justify-center gap-1 px-6 cursor-pointer"
            >
              <span className="w-10 h-1 rounded-full bg-white/30" />
              <span className="text-[10px] font-medium text-zinc-400 flex items-center gap-0.5">
                {mobileSheetState === 'full' ? (
                  <>
                    Half view <ChevronDown className="w-3 h-3" />
                  </>
                ) : (
                  <>
                    Full details <ChevronUp className="w-3 h-3" />
                  </>
                )}
              </span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close location drawer"
              className="w-10 h-10 rounded-full bg-white/10 text-zinc-200 hover:bg-white/20 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Scrollable Drawer Content (Hidden on mobile when in peek bar) */}
        <div
          ref={scrollBodyRef}
          className={`${
            isPeekView ? 'hidden md:block' : 'block'
          } flex-1 overflow-y-auto overscroll-contain overflow-x-hidden atlas-scroll px-5 pb-6 pt-3 md:pt-5`}
        >
          {onBackToCoLocated && coLocatedCount && coLocatedCount >= 2 && (
            <div className="mb-3">
              <button
                type="button"
                onClick={onBackToCoLocated}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-semibold text-zinc-200 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>All {coLocatedCount} titles here</span>
              </button>
            </div>
          )}

          {/* Top Poster + Title Header */}
          <div className="flex items-start gap-4">
            {titleDetails?.letterboxdUrl ? (
              <a
                href={titleDetails.letterboxdUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open ${location.movieTitle} on Letterboxd`}
                className="group relative block shrink-0 rounded-xl transition-all hover:ring-1 hover:ring-white/25"
              >
                <MediaPoster
                  key={location.id}
                  title={location.movieTitle}
                  mediaType={mediaType}
                  releaseYear={location.releaseYear}
                  genre={location.genres[0]}
                  proofImageUrl={location.proofImageUrl}
                  posterUrl={resolvedPosterUrl}
                  imageUrl={location.wikidataImageUrl}
                  variant="poster"
                >
                  <span className="pointer-events-none absolute bottom-1 right-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-zinc-950/90 backdrop-blur-md border border-white/15 text-[8px] font-bold whitespace-nowrap text-zinc-100 shadow-md">
                    <LetterboxdDots />
                    <span>Letterboxd ↗</span>
                  </span>
                </MediaPoster>
              </a>
            ) : (
              <MediaPoster
                key={location.id}
                title={location.movieTitle}
                mediaType={mediaType}
                releaseYear={location.releaseYear}
                genre={location.genres[0]}
                proofImageUrl={location.proofImageUrl}
                posterUrl={resolvedPosterUrl}
                imageUrl={location.wikidataImageUrl}
                variant="poster"
              />
            )}

            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-lg font-bold text-white leading-snug">
                  {location.movieTitle}
                </h2>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close location drawer"
                  className="hidden md:flex shrink-0 w-9 h-9 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400">
                <span>{location.releaseYear}</span>
                <span>•</span>
                <span className="font-sans">{location.continent}</span>
              </div>

              {/* Compact Rating & External Links Strip */}
              {(titleDetails?.imdbRating ||
                resolvedTmdbRating ||
                resolvedImdbUrl ||
                titleDetails?.letterboxdUrl) && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {titleDetails?.imdbRating ? (
                    resolvedImdbUrl ? (
                      <a
                        href={resolvedImdbUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={
                          titleDetails.imdbVotes
                            ? `${titleDetails.imdbVotes} IMDb votes`
                            : 'IMDb rating'
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/45 text-amber-200 text-[11px] font-bold transition-colors"
                      >
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />
                        <span>IMDb ★ {titleDetails.imdbRating.toFixed(1)}</span>
                      </a>
                    ) : (
                      <span
                        title={
                          titleDetails.imdbVotes
                            ? `${titleDetails.imdbVotes} IMDb votes`
                            : 'IMDb rating'
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/45 text-amber-200 text-[11px] font-bold"
                      >
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />
                        <span>IMDb ★ {titleDetails.imdbRating.toFixed(1)}</span>
                      </span>
                    )
                  ) : resolvedTmdbRating ? (
                    resolvedImdbUrl ? (
                      <a
                        href={resolvedImdbUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-zinc-100 text-[11px] font-semibold transition-colors"
                      >
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />
                        <span>TMDB ★ {resolvedTmdbRating.toFixed(1)}</span>
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-zinc-100 text-[11px] font-semibold">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />
                        <span>TMDB ★ {resolvedTmdbRating.toFixed(1)}</span>
                      </span>
                    )
                  ) : null}

                  {resolvedImdbUrl && !titleDetails?.imdbRating && (
                    <a
                      href={resolvedImdbUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400 hover:bg-amber-300 text-zinc-950 font-extrabold text-[10px] transition-colors"
                    >
                      IMDb ↗
                    </a>
                  )}

                  {titleDetails?.letterboxdUrl && (
                    <a
                      href={titleDetails.letterboxdUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-zinc-200 text-[11px] font-semibold transition-colors"
                    >
                      <LetterboxdDots />
                      <span>Letterboxd ↗</span>
                    </a>
                  )}
                </div>
              )}

              {/* Media Type + Genre + Community + GPS Stamp Badges */}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    mediaType === 'tv'
                      ? 'bg-blue-500/20 text-blue-300 border-blue-400/35'
                      : mediaType === 'anime'
                        ? 'bg-purple-500/20 text-purple-300 border-purple-400/35'
                        : mediaType === 'game'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35'
                          : 'bg-rose-500/20 text-rose-300 border-rose-400/35'
                  }`}
                >
                  {pinStyle.label}
                </span>

                {isGpsVerified && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/40">
                    <Award className="w-3 h-3 text-amber-400" />
                    GPS Verified
                  </span>
                )}

                {(location.isCommunityPin || location.isCommunity) &&
                  (location.submittedByUsername ? (
                    <button
                      type="button"
                      onClick={() => onOpenProfile?.(location.submittedByUsername!)}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-400/35 cursor-pointer transition-colors"
                    >
                      <Users className="w-3 h-3 text-emerald-400" />
                      <span>Added by @{location.submittedByUsername}</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/35">
                      <Users className="w-3 h-3 text-emerald-400" />
                      Community Pin
                    </span>
                  ))}

                {location.genres.map((genre) => (
                  <span
                    key={genre}
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/10 text-zinc-200 border border-white/10"
                  >
                    {genre}
                  </span>
                ))}

                {location.shotDiffersFromSet && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-400/30">
                    <Sparkles className="w-3 h-3 text-amber-400" />
                    Shot ≠ Set
                  </span>
                )}

                {pinVerification?.status === 'verified' && (
                  <button
                    type="button"
                    onClick={() => setShowAiCrossCheckInfo((p) => !p)}
                    title={pinVerification.reasoning}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-400/35 transition-colors cursor-pointer"
                  >
                    <ShieldCheck className="w-3 h-3 text-sky-400" />
                    <span>AI Cross-Checked</span>
                  </button>
                )}
              </div>

              {pinVerification?.status === 'verified' && showAiCrossCheckInfo && (
                <div className="mt-2.5 p-2.5 rounded-xl bg-sky-950/45 border border-sky-400/30 text-[11px] space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-sky-200 font-semibold">
                    <span>{formatLocationRelation(pinVerification.location_relation)}</span>
                    <span className="font-mono text-[10px] text-sky-300/90">
                      {Math.round((pinVerification.confidence ?? 0) * 100)}% conf.
                    </span>
                  </div>
                  <p className="text-zinc-300 leading-relaxed">{pinVerification.reasoning}</p>
                  {pinVerification.evidence_urls.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {pinVerification.evidence_urls.slice(0, 3).map((url, idx) => {
                        const label = url.includes('wikidata')
                          ? 'Wikidata'
                          : url.includes('themoviedb')
                            ? 'TMDB'
                            : url.includes('wikipedia')
                              ? 'Wikipedia'
                              : `Source ${idx + 1}`;
                        return (
                          <a
                            key={url}
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/15 text-sky-200 text-[10px] font-semibold"
                          >
                            <span>{label}</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Passport Quick Toggles + Share Spot + Watch Trailer */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleToggleVisitedClick}
              className={`min-h-[44px] px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                isVisited
                  ? 'bg-emerald-600 text-white border-emerald-400 shadow-xs'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-white/10'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="truncate">{isVisited ? 'Visited' : 'Visited (+10)'}</span>
              {locationStats !== null && (
                <span className="font-mono text-[11px] opacity-85 shrink-0">
                  · {locationStats.visitedCount.toLocaleString()}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleBucketClick}
              className={`min-h-[44px] px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                isBucketListed
                  ? 'bg-amber-500 text-zinc-950 border-amber-300 font-bold shadow-xs'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-white/10'
              }`}
            >
              <Bookmark className="w-4 h-4 shrink-0" />
              <span className="truncate">Bucket List</span>
              {locationStats !== null && (
                <span className="font-mono text-[11px] opacity-85 shrink-0">
                  · {locationStats.bucketListCount.toLocaleString()}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleShareSpot()}
              className="min-h-[44px] px-2.5 rounded-xl border border-white/15 bg-zinc-900 hover:bg-zinc-800 text-zinc-100 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              {spotLinkCopied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-emerald-300">Copied!</span>
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Share Spot</span>
                </>
              )}
            </button>

            {youtubeVideoId ? (
              <button
                type="button"
                onClick={() => setIsTrailerOpen(true)}
                className="min-h-[44px] px-2.5 rounded-xl border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-rose-500 text-rose-500 shrink-0" />
                <span>Trailer</span>
              </button>
            ) : (
              <a
                href={youtubeSearchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-2.5 rounded-xl border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Play className="w-4 h-4 fill-rose-500 text-rose-500 shrink-0" />
                <span>Trailer</span>
              </a>
            )}
          </div>

          {/* GPS-Verify Stamp Button (+50 XP) */}
          <div className="mt-2">
            {isGpsVerified ? (
              <div className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-400/50 text-amber-200 text-xs font-bold flex items-center justify-center gap-2">
                <Award className="w-4 h-4 text-amber-400 shrink-0" />
                <span>GPS-Verified Stamp Earned (+50 XP)</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleVerifyHere}
                disabled={isCheckingGps}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isCheckingGps ? (
                  <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                ) : (
                  <LocateFixed className="w-4 h-4 text-amber-400" />
                )}
                <span>
                  {isCheckingGps ? 'Checking GPS Distance…' : 'Verify Here (GPS · +50 XP)'}
                </span>
              </button>
            )}

            {gpsFeedback && (
              <div
                className={`mt-2 p-3 rounded-xl border text-xs leading-relaxed ${
                  gpsFeedback.kind === 'success'
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                    : gpsFeedback.kind === 'far'
                      ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                      : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                }`}
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p>{gpsFeedback.message}</p>
                    {gpsFeedback.kind === 'far' && !isVisited && (
                      <button
                        type="button"
                        onClick={handleToggleVisitedClick}
                        className="mt-2 px-3 py-1.5 rounded-lg bg-white text-zinc-950 text-[11px] font-bold cursor-pointer"
                      >
                        Log Standard Visit (+10 XP)
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {recreatedPhotoUrl && (
            <div className="mt-3 p-2.5 rounded-xl bg-zinc-900 border border-white/10 flex items-center gap-3">
              <img
                src={recreatedPhotoUrl}
                alt="Your recreated shot"
                className="w-16 h-11 rounded-lg object-cover border border-white/15 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>Recreated Shot Saved (+100 XP)</span>
                </div>
                <div className="text-[11px] text-zinc-400">Logged in your Film Passport</div>
              </div>
            </div>
          )}

          {/* Visitor Tips & Access Status Card */}
          <div className={`mt-4 rounded-2xl border p-3.5 ${accessBadge.className}`}>
            <div className="flex items-center gap-2 text-xs font-bold">
              {accessBadge.icon}
              <span>{accessBadge.label}</span>
            </div>
            {location.visitorTip && (
              <p className="mt-1.5 text-xs leading-relaxed opacity-90 select-text">
                {location.visitorTip}
              </p>
            )}
          </div>

          {/* Overview / Street View Tabs + Open in Google Maps (Kept Intact) */}
          <div className="mt-4 flex items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div className="inline-flex rounded-xl bg-zinc-900 p-1 border border-white/10">
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === 'overview'
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Overview
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('streetview')}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === 'streetview'
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Compass className="w-3.5 h-3.5 text-blue-500" />
                Street View
              </button>
            </div>

            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-xs transition-colors shrink-0"
            >
              <span>Open in Maps</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          {activeTab === 'streetview' ? (
            <div className="mt-4 space-y-3">
              <StreetViewEmbed
                hasApiKey={hasApiKey}
                lat={location.lat}
                lng={location.lng}
                placeLabel={`${location.realSpot}, ${location.realCity}`}
              />
              <div className="text-xs text-zinc-400 flex items-center justify-between px-1">
                <span>{location.realSpot}</span>
                <span className="font-mono text-[11px] text-zinc-500">
                  {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
                </span>
              </div>
            </div>
          ) : (
            <>
              {/* Interactive Movie/In-Game vs. Real Life Slider (strictly gated on verified scene photo) */}
              {hasVerifiedSceneComparison && verifiedComparisonStillUrl && realLifeUrl && (
                <MovieVsRealSlider
                  movieStillUrl={verifiedComparisonStillUrl}
                  realLifeUrl={realLifeUrl}
                  movieTitle={location.movieTitle}
                  realSpot={location.realSpot}
                  mediaType={mediaType}
                />
              )}

              {/* Recreate the Shot Camera Overlay Button */}
              <button
                type="button"
                onClick={() => setIsCameraOpen(true)}
                className="mt-3 w-full min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>Recreate the Shot (+100 XP)</span>
              </button>

              {/* Compact AI Scene Check / Recreate Verification */}
              {referenceSceneUrl && (
                <div className="mt-3 rounded-2xl border border-white/10 bg-zinc-900/80 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300 inline-flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                      <span>AI Scene Match Check</span>
                    </span>
                    {effectiveSceneVerified && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-bold">
                        Verified
                      </span>
                    )}
                  </div>

                  <input
                    ref={verifyFileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => handleVerifyProofFileChange(e.target.files?.[0])}
                    className="hidden"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => verifyFileInputRef.current?.click()}
                      className="flex-1 min-w-[140px] min-h-[38px] px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-zinc-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      <span className="truncate">
                        {verifyProofFile ? verifyProofFile.name : 'Upload Proof Photo'}
                      </span>
                    </button>

                    {verifyProofFile && (
                      <button
                        type="button"
                        onClick={() => void handleVerifyMatchWithAi()}
                        disabled={isVerifyingAi}
                        className="min-h-[38px] px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-zinc-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {isVerifyingAi ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>{isVerifyingAi ? 'Checking AI…' : 'Verify Match with AI'}</span>
                      </button>
                    )}
                  </div>

                  {verifyAiResult && (
                    <div
                      className={`p-2.5 rounded-xl border text-xs leading-relaxed ${
                        verifyAiResult.error
                          ? 'bg-zinc-950 border-white/15 text-amber-200'
                          : verifyAiResult.verified
                            ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                            : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                      }`}
                    >
                      {verifyAiResult.error ? (
                        <span>{verifyAiResult.error}</span>
                      ) : verifyAiResult.verified ? (
                        <span>
                          <strong>{verifyAiResult.percent}% similarity</strong> (threshold{' '}
                          {Math.round(verifyAiResult.threshold * 100)}%) — Scene verified!
                          Before/After comparison unlocked.
                        </span>
                      ) : (
                        <span>
                          <strong>{verifyAiResult.percent}% similarity</strong> — Needs at least{' '}
                          {Math.round(verifyAiResult.threshold * 100)}% visual match to unlock the
                          comparison slider.
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Shot Here / Real World vs. Set Here / In-Game Name Comparison Card */}
              <div className="mt-4 rounded-2xl border border-white/10 bg-zinc-900/75 overflow-hidden">
                <div className="px-3.5 py-2 bg-white/5 border-b border-white/10 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    {isGame ? 'In-Game vs. Real Life' : 'Shot Here vs. Set Here'}
                  </span>
                  <span
                    className={`text-[11px] font-semibold ${
                      location.shotDiffersFromSet ? 'text-amber-300' : 'text-emerald-400'
                    }`}
                  >
                    {location.shotDiffersFromSet
                      ? isGame
                        ? 'Inspired Stand-In'
                        : 'Stand-In Location'
                      : isGame
                        ? '1:1 Real Landmark'
                        : 'Shot on Location'}
                  </span>
                </div>

                <div className="p-3.5 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <span
                      style={{ backgroundColor: `${pinStyle.fill}33`, color: pinStyle.fill }}
                      className="mt-0.5 shrink-0 w-7 h-7 rounded-lg flex items-center justify-center"
                    >
                      <MapPin className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                        {isGame ? 'Real-World Inspiration' : 'Shot In (Real World)'}
                      </div>
                      <div className="text-sm font-semibold text-white leading-snug">
                        {location.realSpot}
                      </div>
                      <div className="text-xs text-zinc-400">
                        {location.realCity}, {location.realCountry}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pl-2 text-zinc-600">
                    <div className="h-px flex-1 bg-white/10" />
                    <ArrowRight className="w-3.5 h-3.5 text-zinc-500 rotate-90" />
                    <div className="h-px flex-1 bg-white/10" />
                  </div>

                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 shrink-0 w-7 h-7 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center">
                      <Film className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                        {isGame ? 'In-Game Name' : 'Set In (Story World)'}
                      </div>
                      <div className="text-sm font-semibold text-white leading-snug">
                        {storyLocationName}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* City Walking Tour / Title Tour Launchers */}
              {(cityLocationCount >= 2 || siblingLocations.length >= 1) && (
                <div className="mt-4 flex flex-col gap-2">
                  {cityLocationCount >= 2 && (
                    <button
                      type="button"
                      onClick={() => onStartCityTour(location.realCity, location)}
                      className="w-full min-h-[44px] px-4 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-400/35 text-blue-200 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Footprints className="w-4 h-4 text-blue-400" />
                      <span>Walk {location.realCity} Filming Tour ({cityLocationCount} spots)</span>
                    </button>
                  )}

                  {siblingLocations.length >= 1 && (
                    <button
                      type="button"
                      onClick={() => onStartTitleTour(location.movieTitle, location)}
                      className="w-full min-h-[44px] px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Footprints className="w-4 h-4 text-zinc-400" />
                      <span>
                        Tour All Locations in This Title ({siblingLocations.length + 1} stops)
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* Scene Note */}
              <div className="mt-4">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                  <Clapperboard className="w-3.5 h-3.5 text-rose-500" />
                  <span>Scene Note</span>
                </div>
                <p className="text-sm text-zinc-300 leading-relaxed select-text">
                  {location.sceneNote}
                </p>
                <div className="mt-2 text-[11px] font-mono text-zinc-500">
                  GPS: {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
                </div>
              </div>

              {/* TMDB Synopsis when available */}
              {resolvedOverview && (
                <div className="mt-4 p-3 rounded-xl bg-zinc-900/75 border border-white/10">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Synopsis (TMDB)
                  </div>
                  <p className="text-xs text-zinc-300 leading-relaxed line-clamp-4 select-text">
                    {resolvedOverview}
                  </p>
                </div>
              )}

              {/* Quick Street View Launcher (Kept Intact) */}
              <button
                type="button"
                onClick={() => setActiveTab('streetview')}
                className="mt-4 w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-white/10 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Compass className="w-4 h-4 text-blue-400" />
                <span>Explore Interactive Street View at This Spot</span>
              </button>

              {/* One-Tap Admin Controls (Only visible when profile?.is_admin === true on community pins) */}
              {profile?.is_admin === true && (location.isCommunity || location.isCommunityPin) && (
                <div className="mt-4 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/35 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300 inline-flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Admin Controls
                    </span>
                  </div>

                  {deleteError && (
                    <div className="p-2 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                      <span>{deleteError}</span>
                    </div>
                  )}

                  {adminConfirmAction ? (
                    <div className="p-2.5 rounded-xl bg-zinc-950/80 border border-white/15 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-200">
                        {adminConfirmAction === 'hide'
                          ? 'Hide this pin from the map?'
                          : 'Permanently delete pin & photo?'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isModActionLoading}
                          onClick={() => setAdminConfirmAction(null)}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isModActionLoading}
                          onClick={async () => {
                            setIsModActionLoading(true);
                            setDeleteError(null);
                            try {
                              if (adminConfirmAction === 'hide' && onHideCommunityLocation) {
                                await onHideCommunityLocation(location);
                              } else if (
                                adminConfirmAction === 'delete' &&
                                onDeleteCommunityLocation
                              ) {
                                await onDeleteCommunityLocation(location);
                              }
                            } catch (err) {
                              setDeleteError(
                                err instanceof Error ? err.message : 'Admin action failed.'
                              );
                            } finally {
                              setIsModActionLoading(false);
                              setAdminConfirmAction(null);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                            adminConfirmAction === 'hide'
                              ? 'bg-amber-600 hover:bg-amber-500'
                              : 'bg-rose-600 hover:bg-rose-500'
                          }`}
                        >
                          {isModActionLoading && <Loader2 className="w-3 h-3 animate-spin" />}
                          <span>Confirm</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {onHideCommunityLocation && (
                        <button
                          type="button"
                          onClick={() => setAdminConfirmAction('hide')}
                          className="min-h-[40px] px-3 rounded-xl border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>Hide Pin</span>
                        </button>
                      )}
                      {onDeleteCommunityLocation && (
                        <button
                          type="button"
                          onClick={() => setAdminConfirmAction('delete')}
                          className="min-h-[40px] px-3 rounded-xl border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete Pin</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Author-Only Delete Control for Regular Community Authors */}
              {profile?.is_admin !== true &&
                user &&
                location.submittedBy &&
                user.id === location.submittedBy &&
                onDeleteCommunityLocation && (
                  <div className="mt-4 pt-3 border-t border-white/10 space-y-2">
                    {deleteError && (
                      <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                        <span>{deleteError}</span>
                      </div>
                    )}
                    {confirmingDelete ? (
                      <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-rose-200">
                          Delete this pin permanently?
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={isDeletingPin}
                            onClick={() => setConfirmingDelete(false)}
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 text-xs font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isDeletingPin}
                            onClick={async () => {
                              setIsDeletingPin(true);
                              setDeleteError(null);
                              try {
                                await onDeleteCommunityLocation(location);
                              } catch (err) {
                                setDeleteError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Could not delete pin.'
                                );
                              } finally {
                                setIsDeletingPin(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            {isDeletingPin && <Loader2 className="w-3 h-3 animate-spin" />}
                            <span>Confirm Delete</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(true)}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Pin</span>
                      </button>
                    )}
                  </div>
                )}

              {/* Discreet Report Pin Flow */}
              <div className="mt-4 pt-3 border-t border-white/10 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-zinc-500">Spot looks inaccurate or broken?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsReportOpen((p) => !p);
                      setReportFeedback(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-zinc-400 hover:text-rose-300 hover:bg-white/5 transition-colors cursor-pointer"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>Report</span>
                  </button>
                </div>

                {isReportOpen && (
                  <div className="p-3.5 rounded-2xl bg-zinc-900 border border-white/15 space-y-3">
                    {!user ? (
                      <div className="space-y-2.5 text-center py-1">
                        <p className="text-xs text-zinc-300">
                          Sign in with Google to submit a location report.
                        </p>
                        <button
                          type="button"
                          onClick={() => void signInWithGoogle()}
                          className="min-h-[40px] px-4 rounded-xl bg-white hover:bg-zinc-100 text-zinc-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <LogIn className="w-3.5 h-3.5 text-rose-600" />
                          <span>Sign in with Google</span>
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-white">Report Filming Spot</span>
                          <button
                            type="button"
                            onClick={() => setIsReportOpen(false)}
                            className="text-zinc-400 hover:text-white cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {REPORT_REASONS.map((reason) => {
                            const active = reportReason === reason;
                            return (
                              <button
                                key={reason}
                                type="button"
                                onClick={() => setReportReason(reason)}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                  active
                                    ? 'bg-rose-600 text-white border-rose-400'
                                    : 'bg-zinc-950 text-zinc-300 border-white/10 hover:border-white/25'
                                }`}
                              >
                                {reason}
                              </button>
                            );
                          })}
                        </div>

                        <input
                          type="text"
                          value={reportDetails}
                          onChange={(e) => setReportDetails(e.target.value)}
                          placeholder="Optional short note..."
                          maxLength={240}
                          className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400 select-text"
                        />

                        {reportFeedback && (
                          <div
                            className={`p-2.5 rounded-xl border text-xs ${
                              reportFeedback.kind === 'success'
                                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                                : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                            }`}
                          >
                            {reportFeedback.message}
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={isSubmittingReport}
                          onClick={() => void handleSubmitReport()}
                          className="w-full min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {isSubmittingReport && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>Submit Report</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Other Locations in This Title */}
          {siblingLocations.length > 0 && (
            <div className="mt-6 pt-4 border-t border-white/10">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2.5">
                Other Locations in This Title ({siblingLocations.length})
              </h3>
              <div className="space-y-2">
                {siblingLocations.map((sibling) => {
                  const sibColor = getMediaPinStyle(sibling.mediaType).fill;
                  return (
                    <button
                      key={sibling.id}
                      type="button"
                      onClick={() => onSelectLocation(sibling)}
                      className="w-full text-left p-3 rounded-xl border border-white/10 bg-zinc-900/70 hover:border-white/30 hover:bg-zinc-900 transition-all flex items-center justify-between gap-3 group cursor-pointer"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          style={{ backgroundColor: `${sibColor}33`, color: sibColor }}
                          className="mt-0.5 shrink-0 w-6 h-6 rounded-full flex items-center justify-center"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">
                            {sibling.realSpot}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate">
                            {sibling.realCity}, {sibling.realCountry}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-zinc-500 group-hover:text-white shrink-0 transition-transform group-hover:translate-x-0.5" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </aside>

      <TrailerModal
        isOpen={isTrailerOpen}
        onClose={() => setIsTrailerOpen(false)}
        title={location.movieTitle}
        youtubeVideoId={youtubeVideoId}
      />

      <RecreateShotModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        movieTitle={location.movieTitle}
        realSpot={location.realSpot}
        movieStillUrl={verifiedComparisonStillUrl}
        hasExistingRecreatedShot={Boolean(recreatedPhotoUrl)}
        onSaveToPassport={async (thumb) => {
          if (user && !isVisited) {
            setLocationStats(adjustCachedLocationStats(location.id, { visitedDelta: 1 }));
          }
          await onSaveRecreatedShot(location, thumb);
        }}
        onNotify={onNotify}
      />
    </>
  );
});
