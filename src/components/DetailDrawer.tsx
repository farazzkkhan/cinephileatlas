import { memo, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Compass,
  ExternalLink,
  Film,
  Footprints,
  Lock,
  MapPin,
  Play,
  ShieldCheck,
  Sparkles,
  Star,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import { fetchTmdbMovieMetadata, type TmdbMovieMetadata } from '../services/tmdbService';
import type { FilmingLocation } from '../types/location';
import { MoviePosterCard } from './MoviePosterCard';
import { MovieVsRealSlider } from './MovieVsRealSlider';
import { RecreateShotModal } from './RecreateShotModal';
import { StreetViewEmbed } from './StreetViewEmbed';
import { extractYoutubeId, TrailerModal } from './TrailerModal';

interface DetailDrawerProps {
  location: FilmingLocation | null;
  siblingLocations: FilmingLocation[];
  cityLocationCount: number;
  hasApiKey: boolean;
  googleMapsApiKey: string;
  isVisited: boolean;
  isBucketListed: boolean;
  onToggleVisited: (id: string) => void;
  onToggleBucketList: (id: string) => void;
  onStartCityTour: (city: string, startStop: FilmingLocation) => void;
  onStartTitleTour: (title: string, startStop: FilmingLocation) => void;
  onClose: () => void;
  onSelectLocation: (location: FilmingLocation) => void;
}

type DrawerTab = 'overview' | 'streetview';

export const DetailDrawer = memo(function DetailDrawer({
  location,
  siblingLocations,
  cityLocationCount,
  hasApiKey,
  googleMapsApiKey,
  isVisited,
  isBucketListed,
  onToggleVisited,
  onToggleBucketList,
  onStartCityTour,
  onStartTitleTour,
  onClose,
  onSelectLocation,
}: DetailDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>('overview');
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [isTrailerOpen, setIsTrailerOpen] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [tmdbMeta, setTmdbMeta] = useState<TmdbMovieMetadata>({
    posterUrl: null,
    backdropUrl: null,
    overview: null,
    rating: null,
    youtubeTrailerKey: null,
  });
  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const touchStartYRef = useRef<number | null>(null);

  useEffect(() => {
    setActiveTab('overview');
    setMobileExpanded(false);
    setIsTrailerOpen(false);
    setIsCameraOpen(false);
    scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [location?.id]);

  useEffect(() => {
    if (!location) return;
    let active = true;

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

  const mediaType = location.mediaType ?? 'movie';
  const accessStatus = location.accessStatus ?? 'public';
  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${location.lat},${location.lng}`;
  const imdbUrl = location.imdbId ? `https://www.imdb.com/title/${location.imdbId}/` : null;

  const movieStillUrl = location.sceneStillUrl || tmdbMeta.backdropUrl || null;
  const streetViewStaticUrl = googleMapsApiKey
    ? `https://maps.googleapis.com/maps/api/streetview?size=800x450&location=${location.lat},${location.lng}&return_error_code=true&key=${encodeURIComponent(
        googleMapsApiKey
      )}`
    : null;
  const realLifeUrl = location.realLifePhotoUrl || streetViewStaticUrl;

  const youtubeVideoId =
    extractYoutubeId(location.youtubeTrailerUrl) || tmdbMeta.youtubeTrailerKey || null;
  const youtubeSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    `${location.movieTitle} official trailer`
  )}`;

  const accessBadge =
    accessStatus === 'ticketed'
      ? {
          label: 'Ticket Required',
          className: 'bg-amber-50 text-amber-800 border-amber-200',
          icon: <Ticket className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
        }
      : accessStatus === 'private_exterior'
        ? {
            label: 'Private Property – View from Street',
            className: 'bg-red-50 text-red-800 border-red-200',
            icon: <Lock className="w-3.5 h-3.5 text-red-600 shrink-0" />,
          }
        : {
            label: 'Public Access',
            className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
            icon: <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />,
          };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const endY = e.changedTouches[0]?.clientY ?? touchStartYRef.current;
    const delta = touchStartYRef.current - endY;
    if (delta > 40) setMobileExpanded(true);
    else if (delta < -40) setMobileExpanded(false);
    touchStartYRef.current = null;
  };

  return (
    <>
      <aside
        aria-label={`${location.movieTitle} filming details`}
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        className={`fixed z-40 md:z-30 bg-white shadow-[0_-8px_30px_rgba(0,0,0,0.28)] md:shadow-[4px_0_24px_rgba(0,0,0,0.2)] flex flex-col pointer-events-auto transition-all duration-300 ease-out overflow-x-hidden
          inset-x-0 bottom-0 rounded-t-3xl ${mobileExpanded ? 'max-h-[88vh]' : 'max-h-[62vh]'}
          md:inset-x-auto md:top-0 md:left-0 md:bottom-0 md:w-[420px] md:max-h-none md:rounded-none md:pt-[74px] md:border-r md:border-slate-200/90`}
      >
        {/* Mobile Bottom Sheet Drag/Swipe Handle */}
        <div
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="md:hidden flex items-center justify-between px-4 pt-2.5 pb-1 shrink-0"
        >
          <span className="w-11" />
          <button
            type="button"
            onClick={() => setMobileExpanded((prev) => !prev)}
            aria-label={mobileExpanded ? 'Collapse sheet' : 'Expand sheet'}
            className="min-h-[44px] flex flex-col items-center justify-center gap-1 px-6 cursor-pointer"
          >
            <span className="w-10 h-1 rounded-full bg-slate-300" />
            <span className="text-[10px] font-medium text-slate-400 flex items-center gap-0.5">
              {mobileExpanded ? (
                <>
                  Collapse <ChevronDown className="w-3 h-3" />
                </>
              ) : (
                <>
                  Expand <ChevronUp className="w-3 h-3" />
                </>
              )}
            </span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close location drawer"
            className="w-11 h-11 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Drawer Content */}
        <div
          ref={scrollBodyRef}
          className="flex-1 overflow-y-auto overflow-x-hidden atlas-scroll px-5 pb-6 md:pt-2"
        >
          {/* Top Poster + Title Header */}
          <div className="flex items-start gap-4">
            <MoviePosterCard
              key={location.id}
              location={location}
              tmdbPosterUrl={tmdbMeta.posterUrl}
            />

            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-lg font-bold text-slate-900 leading-snug">
                  {location.movieTitle}
                </h2>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close location drawer"
                  className="hidden md:flex shrink-0 w-9 h-9 rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-100 items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                <span>{location.releaseYear}</span>
                <span>•</span>
                <span>{location.continent}</span>
                {tmdbMeta.rating && (
                  <>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                      {tmdbMeta.rating}
                    </span>
                  </>
                )}
                {imdbUrl && (
                  <a
                    href={imdbUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-1.5 py-0.5 rounded bg-amber-300/90 text-slate-950 font-bold text-[10px] hover:bg-amber-400 transition-colors"
                  >
                    IMDb
                  </a>
                )}
              </div>

              {/* Media Type + Genre + Community Badges */}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                    mediaType === 'tv'
                      ? 'bg-blue-50 text-blue-700 border border-blue-200'
                      : mediaType === 'anime'
                        ? 'bg-purple-50 text-purple-700 border border-purple-200'
                        : 'bg-red-50 text-red-700 border border-red-200'
                  }`}
                >
                  {mediaType === 'tv' ? 'TV Show' : mediaType === 'anime' ? 'Anime' : 'Movie'}
                </span>

                {location.isCommunityPin && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/80">
                    <Users className="w-3 h-3 text-emerald-600" />
                    Community Pin
                  </span>
                )}

                {location.genres.map((genre) => (
                  <span
                    key={genre}
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200/70"
                  >
                    {genre}
                  </span>
                ))}

                {location.shotDiffersFromSet && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/80">
                    <Sparkles className="w-3 h-3 text-amber-600" />
                    Shot ≠ Set
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Passport Quick Toggles + Watch Trailer */}
          <div className="mt-4 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onToggleVisited(location.id)}
              className={`min-h-[44px] px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                isVisited
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{isVisited ? 'Visited' : 'Visited'}</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleBucketList(location.id)}
              className={`min-h-[44px] px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                isBucketListed
                  ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              <Bookmark className="w-4 h-4 shrink-0" />
              <span>Bucket List</span>
            </button>

            {youtubeVideoId ? (
              <button
                type="button"
                onClick={() => setIsTrailerOpen(true)}
                className="min-h-[44px] px-2.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-red-600 text-red-600 shrink-0" />
                <span>Trailer</span>
              </button>
            ) : (
              <a
                href={youtubeSearchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-2.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Play className="w-4 h-4 fill-red-600 text-red-600 shrink-0" />
                <span>Trailer</span>
              </a>
            )}
          </div>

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
          <div className="mt-4 flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === 'overview'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Overview
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('streetview')}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === 'streetview'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Compass className="w-3.5 h-3.5 text-blue-600" />
                Street View
              </button>
            </div>

            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors shrink-0"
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
              <div className="text-xs text-slate-500 flex items-center justify-between px-1">
                <span>{location.realSpot}</span>
                <span className="font-mono text-[11px] text-slate-400">
                  {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
                </span>
              </div>
            </div>
          ) : (
            <>
              {/* Interactive Movie vs. Real Life Photo Comparison Slider */}
              <MovieVsRealSlider
                movieStillUrl={movieStillUrl}
                realLifeUrl={realLifeUrl}
                movieTitle={location.movieTitle}
                realSpot={location.realSpot}
              />

              {/* Recreate the Shot Camera Overlay Button */}
              <button
                type="button"
                onClick={() => setIsCameraOpen(true)}
                className="mt-3 w-full min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4 text-red-400" />
                <span>Recreate the Shot (Camera Overlay)</span>
              </button>

              {/* Shot Here vs. Set Here Comparison Card */}
              <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/90 overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-100/90 border-b border-slate-200/80 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Shot Here vs. Set Here
                  </span>
                  <span
                    className={`text-[11px] font-semibold ${
                      location.shotDiffersFromSet ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {location.shotDiffersFromSet ? 'Stand-In Location' : 'Shot on Location'}
                  </span>
                </div>

                <div className="p-3.5 space-y-3">
                  {/* Real Filming Location */}
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 shrink-0 w-7 h-7 rounded-lg bg-red-100 text-red-600 flex items-center justify-center">
                      <MapPin className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        Shot In (Real World)
                      </div>
                      <div className="text-sm font-semibold text-slate-900 leading-snug">
                        {location.realSpot}
                      </div>
                      <div className="text-xs text-slate-600">
                        {location.realCity}, {location.realCountry}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pl-2 text-slate-300">
                    <div className="h-px flex-1 bg-slate-200" />
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 rotate-90" />
                    <div className="h-px flex-1 bg-slate-200" />
                  </div>

                  {/* In-Movie Setting */}
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 shrink-0 w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                      <Film className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        Set In (Story World)
                      </div>
                      <div className="text-sm font-semibold text-slate-900 leading-snug">
                        {location.movieSetting}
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
                      className="w-full min-h-[44px] px-4 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Footprints className="w-4 h-4 text-blue-600" />
                      <span>Walk {location.realCity} Filming Tour ({cityLocationCount} spots)</span>
                    </button>
                  )}

                  {siblingLocations.length >= 1 && (
                    <button
                      type="button"
                      onClick={() => onStartTitleTour(location.movieTitle, location)}
                      className="w-full min-h-[44px] px-4 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Footprints className="w-4 h-4 text-slate-600" />
                      <span>
                        Tour All Locations in This Title ({siblingLocations.length + 1} stops)
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* Scene Note */}
              <div className="mt-4">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  <Clapperboard className="w-3.5 h-3.5 text-red-600" />
                  <span>Scene Note</span>
                </div>
                <p className="text-sm text-slate-700 leading-relaxed select-text">
                  {location.sceneNote}
                </p>
                <div className="mt-2 text-[11px] font-mono text-slate-400">
                  GPS: {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
                </div>
              </div>

              {/* TMDB Synopsis when available */}
              {tmdbMeta.overview && (
                <div className="mt-4 p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Synopsis (TMDB)
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-4 select-text">
                    {tmdbMeta.overview}
                  </p>
                </div>
              )}

              {/* Quick Street View Launcher (Kept Intact) */}
              <button
                type="button"
                onClick={() => setActiveTab('streetview')}
                className="mt-4 w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Compass className="w-4 h-4 text-blue-600" />
                <span>Explore Interactive Street View at This Spot</span>
              </button>
            </>
          )}

          {/* Other Locations in This Title */}
          {siblingLocations.length > 0 && (
            <div className="mt-6 pt-4 border-t border-slate-200">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                Other Locations in This Title ({siblingLocations.length})
              </h3>
              <div className="space-y-2">
                {siblingLocations.map((sibling) => (
                  <button
                    key={sibling.id}
                    type="button"
                    onClick={() => onSelectLocation(sibling)}
                    className="w-full text-left p-3 rounded-xl border border-slate-200/90 hover:border-red-300 hover:bg-red-50/40 transition-all flex items-center justify-between gap-3 group cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="mt-0.5 shrink-0 w-6 h-6 rounded-full bg-red-100 text-red-600 flex items-center justify-center">
                        <MapPin className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate group-hover:text-red-700">
                          {sibling.realSpot}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {sibling.realCity}, {sibling.realCountry}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-red-600 shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Embedded YouTube Trailer Modal */}
      <TrailerModal
        isOpen={isTrailerOpen}
        onClose={() => setIsTrailerOpen(false)}
        title={location.movieTitle}
        youtubeVideoId={youtubeVideoId}
      />

      {/* Full-Screen Live Camera "Recreate the Shot" Overlay */}
      <RecreateShotModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        movieTitle={location.movieTitle}
        realSpot={location.realSpot}
        movieStillUrl={movieStillUrl}
      />
    </>
  );
});
