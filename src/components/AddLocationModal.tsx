import { memo, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Crosshair,
  Film,
  Globe2,
  ImagePlus,
  Loader2,
  LogIn,
  MapPin,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { createCommunityLocation } from '../services/communityLocationsService';
import { verifyScenePhotoWithAI } from '../services/sceneVerificationService';
import {
  detectShotDiffersFromSet,
  isFirebaseConfigured,
  submissionsService,
} from '../services/submissionsService';
import type { AccessStatus, AddLocationPrefill, FilmingLocation, MediaType } from '../types/location';

interface AddLocationModalProps {
  isOpen: boolean;
  initialPrefill?: AddLocationPrefill | null;
  isPickingOnMap: boolean;
  pickedCoords: { lat: number; lng: number } | null;
  hasGoogleMapsKey: boolean;
  onTogglePickOnMap: (picking: boolean) => void;
  onCoordsPicked: (coords: { lat: number; lng: number }, panMap?: boolean) => void;
  onClose: () => void;
  onLocationSubmitted: (location: FilmingLocation) => void;
  onOpenPrivacy?: (e?: React.MouseEvent<HTMLAnchorElement>) => void;
}

const GENRE_OPTIONS = [
  'Action',
  'Sci-Fi',
  'Drama',
  'Thriller',
  'Comedy',
  'Fantasy',
  'Romance',
  'Horror',
];

const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const AddLocationModal = memo(function AddLocationModal({
  isOpen,
  initialPrefill,
  isPickingOnMap,
  pickedCoords,
  hasGoogleMapsKey,
  onTogglePickOnMap,
  onCoordsPicked,
  onClose,
  onLocationSubmitted,
  onOpenPrivacy,
}: AddLocationModalProps) {
  const { user, profile, isSupabaseReady, signInWithGoogle } = useAuth();
  const [movieTitle, setMovieTitle] = useState('');
  const [releaseYear, setReleaseYear] = useState(String(new Date().getFullYear()));
  const [mediaType, setMediaType] = useState<MediaType>('movie');
  const [accessStatus, setAccessStatus] = useState<AccessStatus>('public');
  const [visitorTip, setVisitorTip] = useState('');
  const [genre, setGenre] = useState('Action');
  const [realLocationName, setRealLocationName] = useState('');
  const [movieSetting, setMovieSetting] = useState('');
  const [sceneNote, setSceneNote] = useState('');
  const [youtubeTrailerUrl, setYoutubeTrailerUrl] = useState('');
  const [addressQuery, setAddressQuery] = useState('');
  const [isGeocoding, setIsGeocoding] = useState(false);

  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [prefillPosterUrl, setPrefillPosterUrl] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStage, setSubmitStage] = useState<
    'idle' | 'verifying' | 'uploading' | 'publishing'
  >('idle');

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen || !initialPrefill?.title?.trim()) return;
    setMovieTitle(initialPrefill.title.trim());
    if (initialPrefill.releaseYear) {
      setReleaseYear(String(initialPrefill.releaseYear));
    }
    if (initialPrefill.mediaType) {
      setMediaType(initialPrefill.mediaType);
    }
    setPrefillPosterUrl(initialPrefill.posterUrl ?? null);
  }, [isOpen, initialPrefill]);

  useEffect(() => {
    return () => {
      if (proofPreviewUrl) {
        URL.revokeObjectURL(proofPreviewUrl);
      }
    };
  }, [proofPreviewUrl]);

  if (!isOpen) return null;

  const trimmedMovieSetting = movieSetting.trim();
  const shotDiffersFromSet = trimmedMovieSetting
    ? detectShotDiffersFromSet(realLocationName, trimmedMovieSetting)
    : false;

  const handleProofSelection = (file: File | null | undefined) => {
    if (!file) return;
    setValidationError(null);

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setValidationError('Proof screenshot must be a JPG, PNG, or WebP image.');
      return;
    }

    if (file.size > MAX_PROOF_BYTES) {
      setValidationError('Proof screenshot exceeds the 5MB maximum file size.');
      return;
    }

    if (proofPreviewUrl) {
      URL.revokeObjectURL(proofPreviewUrl);
    }

    setProofFile(file);
    setProofPreviewUrl(URL.createObjectURL(file));
  };

  const clearProof = () => {
    if (proofPreviewUrl) {
      URL.revokeObjectURL(proofPreviewUrl);
    }
    setProofFile(null);
    setProofPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleAddressLookup = async () => {
    const q = addressQuery.trim();
    if (!q || isGeocoding) return;

    setIsGeocoding(true);
    setValidationError(null);

    try {
      if (hasGoogleMapsKey && typeof google !== 'undefined' && google.maps?.Geocoder) {
        const geocoder = new google.maps.Geocoder();
        const result = await geocoder.geocode({ address: q });
        const first = result.results?.[0];
        if (first?.geometry?.location) {
          const lat = first.geometry.location.lat();
          const lng = first.geometry.location.lng();
          onCoordsPicked({ lat, lng }, true);
          if (!realLocationName.trim() && first.formatted_address) {
            setRealLocationName(first.formatted_address);
          }
          setIsGeocoding(false);
          return;
        }
      }

      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`
      );
      if (res.ok) {
        const items = (await res.json()) as Array<{
          lat: string;
          lon: string;
          display_name?: string;
        }>;
        if (items[0]) {
          const lat = Number(items[0].lat);
          const lng = Number(items[0].lon);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            onCoordsPicked({ lat, lng }, true);
            if (!realLocationName.trim() && items[0].display_name) {
              setRealLocationName(items[0].display_name.split(',').slice(0, 3).join(','));
            }
            setIsGeocoding(false);
            return;
          }
        }
      }

      setValidationError(`Could not find coordinates for "${q}". Try "Pick on Map" instead.`);
    } catch {
      setValidationError('Address lookup failed. Use "Pick on Map" to click the exact spot.');
    } finally {
      setIsGeocoding(false);
    }
  };

  const resetForm = () => {
    setMovieTitle('');
    setReleaseYear(String(new Date().getFullYear()));
    setMediaType('movie');
    setAccessStatus('public');
    setVisitorTip('');
    setGenre('Action');
    setRealLocationName('');
    setMovieSetting('');
    setSceneNote('');
    setYoutubeTrailerUrl('');
    setAddressQuery('');
    setPrefillPosterUrl(null);
    clearProof();
    setValidationError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!movieTitle.trim()) {
      setValidationError('Please enter the Movie, TV Show, Anime, or Video Game Title.');
      return;
    }

    const parsedYear = Number(releaseYear);
    if (!Number.isInteger(parsedYear) || parsedYear < 1890 || parsedYear > 2035) {
      setValidationError('Please enter a valid Release Year (1890–2035).');
      return;
    }

    if (!realLocationName.trim()) {
      setValidationError('Please enter the Exact Real-World Filming Spot.');
      return;
    }

    if (!pickedCoords) {
      setValidationError(
        'Please place the Exact Camera Spot on Map using "Pick on Map" or searching an address.'
      );
      return;
    }

    if (!proofFile) {
      setValidationError(
        'The screenshot from the movie / show is required! Please attach a JPG, PNG, or WebP frame (max 5MB).'
      );
      return;
    }

    const effectiveMovieSetting = trimmedMovieSetting || realLocationName.trim();
    const effectiveSceneNote =
      sceneNote.trim() || `Filmed on location at ${realLocationName.trim()}.`;

    setIsSubmitting(true);
    setSubmitStage('verifying');
    try {
      const aiCheck = await verifyScenePhotoWithAI(proofFile, {
        title: movieTitle.trim(),
        locationName: realLocationName.trim(),
        mediaType,
      });

      setSubmitStage('uploading');
      let created: FilmingLocation;
      if (isSupabaseReady) {
        if (!user) {
          setValidationError('Please sign in with Google to publish pins globally.');
          return;
        }
        created = await createCommunityLocation({
          userId: user.id,
          username: profile?.username ?? null,
          movieTitle,
          releaseYear: parsedYear,
          mediaType,
          accessStatus,
          visitorTip,
          youtubeTrailerUrl,
          genre,
          realLocationName,
          movieSetting: effectiveMovieSetting,
          shotDiffersFromSet,
          sceneNote: effectiveSceneNote,
          lat: pickedCoords.lat,
          lng: pickedCoords.lng,
          proofFile,
          sceneVerified: aiCheck.approved,
          onStageChange: (stage) => setSubmitStage(stage),
        });
      } else {
        setSubmitStage('publishing');
        created = await submissionsService.submitLocation({
          movieTitle,
          releaseYear: parsedYear,
          mediaType,
          accessStatus,
          visitorTip,
          youtubeTrailerUrl,
          genre,
          realLocationName,
          movieSetting: effectiveMovieSetting,
          shotDiffersFromSet,
          sceneNote: effectiveSceneNote,
          lat: pickedCoords.lat,
          lng: pickedCoords.lng,
          proofFile,
          sceneVerified: aiCheck.approved,
        });
      }

      if (prefillPosterUrl && !created.tmdbPosterUrl) {
        created = { ...created, tmdbPosterUrl: prefillPosterUrl };
      }

      resetForm();
      onTogglePickOnMap(false);
      onLocationSubmitted(created);
    } catch (err) {
      setValidationError(
        err instanceof Error ? err.message : 'Failed to save location. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
      setSubmitStage('idle');
    }
  };

  if (isPickingOnMap) {
    return (
      <div
        style={{ bottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
        className="fixed left-1/2 -translate-x-1/2 z-50 w-[92vw] max-w-md pointer-events-auto"
      >
        <div className="bg-zinc-950/95 backdrop-blur-xl text-white rounded-2xl shadow-2xl border border-white/15 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="shrink-0 w-9 h-9 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center">
              <Crosshair className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-white">
                Click anywhere on the map to drop pin
              </div>
              <div className="text-[11px] text-zinc-300 font-mono truncate">
                {pickedCoords
                  ? `Selected: ${pickedCoords.lat.toFixed(5)}, ${pickedCoords.lng.toFixed(5)}`
                  : 'Waiting for map click…'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onTogglePickOnMap(false)}
            className="shrink-0 min-h-[40px] px-3.5 py-2 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold cursor-pointer transition-colors"
          >
            Done Picking
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 md:p-6 pointer-events-auto">
      <div className="bg-zinc-950/95 backdrop-blur-xl text-zinc-100 w-full max-w-xl max-h-[92vh] rounded-3xl shadow-2xl border border-white/15 flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center justify-center">
              <MapPin className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-white">Add Filming Location</h2>
              <p className="text-xs text-zinc-400">
                Pin a real spot on CinephileAtlas with screenshot proof
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onTogglePickOnMap(false);
              onClose();
            }}
            aria-label="Close submission form"
            className="w-10 h-10 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isSupabaseReady && !user ? (
          <div className="p-6 sm:p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/20 border border-rose-400/35 text-rose-400 flex items-center justify-center mx-auto">
              <Globe2 className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base sm:text-lg font-extrabold text-white">
                Sign In to Publish Globally
              </h3>
              <p className="text-xs sm:text-sm text-zinc-400 max-w-sm mx-auto leading-relaxed">
                Every pin and screenshot submitted on CinephileAtlas goes live for explorers
                worldwide and is credited to your <span className="text-amber-300 font-mono">@username</span>.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="w-full sm:w-auto min-h-[46px] px-5 rounded-2xl bg-white hover:bg-zinc-100 text-zinc-950 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-lg cursor-pointer"
              >
                <LogIn className="w-4 h-4 text-rose-600" />
                <span>Sign in with Google</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-2xl border border-white/15 text-zinc-300 hover:bg-white/10 text-xs font-semibold cursor-pointer"
              >
                Maybe Later
              </button>
            </div>
            <div className="pt-1">
              <a
                href="/privacy"
                onClick={onOpenPrivacy}
                className="text-[11px] text-zinc-400 hover:text-zinc-200 underline underline-offset-2"
              >
                Privacy Policy
              </a>
            </div>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto atlas-scroll p-5 space-y-4">
          {validationError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs font-medium flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Step 1: Map Pin Placement */}
          <div className="p-3.5 rounded-2xl bg-zinc-900/90 border border-white/10 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <label className="text-xs font-bold text-zinc-100 block">
                  Exact Camera Spot on Map *
                </label>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Tap the map to place the pin as close as possible to where the scene was filmed.
                </p>
              </div>
              {pickedCoords && (
                <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 rounded-md">
                  <CheckCircle2 className="w-3 h-3" />
                  {pickedCoords.lat.toFixed(4)}, {pickedCoords.lng.toFixed(4)}
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => onTogglePickOnMap(true)}
                className="shrink-0 min-h-[42px] px-3.5 py-2 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Crosshair className="w-3.5 h-3.5 text-rose-600" />
                <span>{pickedCoords ? 'Repick on Map' : 'Pick on Map'}</span>
              </button>

              <div className="flex-1 flex gap-1.5">
                <input
                  type="text"
                  value={addressQuery}
                  onChange={(e) => setAddressQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddressLookup();
                    }
                  }}
                  placeholder="Or search address / landmark..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-zinc-950 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400 select-text"
                />
                <button
                  type="button"
                  onClick={() => void handleAddressLookup()}
                  disabled={isGeocoding}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-zinc-800 border border-white/15 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  {isGeocoding ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>Find</span>
                </button>
              </div>
            </div>
          </div>

          {/* Step 2: Title, Category, Release Year */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <label className="block text-xs font-semibold text-zinc-200 mb-1">
                Movie, TV Show, Anime, or Game Title *
              </label>
              <input
                type="text"
                value={movieTitle}
                onChange={(e) => setMovieTitle(e.target.value)}
                placeholder="e.g., Spider-Man: Brand New Day"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400 select-text"
              />
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-semibold text-zinc-200 mb-1">
                Category (Movie, TV, Anime, or Game) *
              </label>
              <select
                value={mediaType}
                onChange={(e) => setMediaType(e.target.value as MediaType)}
                className="w-full px-2.5 py-2 rounded-xl border border-white/15 text-sm text-white bg-zinc-900 focus:outline-none focus:border-amber-400"
              >
                <option value="movie">Movie</option>
                <option value="tv">TV Show</option>
                <option value="anime">Anime</option>
                <option value="game">Video Game</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-zinc-200 mb-1">
                Release Year *
              </label>
              <input
                type="number"
                min={1890}
                max={2035}
                value={releaseYear}
                onChange={(e) => setReleaseYear(e.target.value)}
                placeholder="e.g., 2026"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400 select-text"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-200 mb-1">Genre *</label>
              <select
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-white/15 text-sm text-white bg-zinc-900 focus:outline-none focus:border-amber-400"
              >
                {GENRE_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-200 mb-1">
                Can Travelers Visit This Spot? (Access Status) *
              </label>
              <select
                value={accessStatus}
                onChange={(e) => setAccessStatus(e.target.value as AccessStatus)}
                className="w-full px-2.5 py-2 rounded-xl border border-white/15 text-sm text-white bg-zinc-900 focus:outline-none focus:border-amber-400"
              >
                <option value="public">Public Access</option>
                <option value="ticketed">Ticket Required</option>
                <option value="private_exterior">Private Property (View from Street)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-200 mb-1">
                Exact Real-World Filming Spot *
              </label>
              <input
                type="text"
                value={realLocationName}
                onChange={(e) => setRealLocationName(e.target.value)}
                placeholder="e.g., St. Paul's Cathedral Steps, London"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400 select-text"
              />
              <p className="text-[11px] text-zinc-400 mt-1">
                Name the actual street, landmark, or building where the cameras were set up.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-200 mb-1">
                Fictional Location in the Story (Optional)
              </label>
              <input
                type="text"
                value={movieSetting}
                onChange={(e) => setMovieSetting(e.target.value)}
                placeholder="e.g., Midtown Manhattan, New York"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400 select-text"
              />
              <p className="text-[11px] text-zinc-400 mt-1">
                Fill this in if the real location doubled for a different city in the movie.
              </p>
            </div>
          </div>

          {realLocationName.trim() && trimmedMovieSetting && (
            <div className="flex items-center gap-2 text-xs">
              {shotDiffersFromSet ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/30 font-semibold">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  Auto-flagged: Shot ≠ Set (Stand-in location)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30 font-semibold">
                  <Film className="w-3.5 h-3.5 text-emerald-400" />
                  Auto-flagged: Shot on Location
                </span>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-zinc-200 mb-1">
              Practical Tip for Visiting Travelers
            </label>
            <input
              type="text"
              value={visitorTip}
              onChange={(e) => setVisitorTip(e.target.value)}
              placeholder="e.g., Free public steps; visit before 9 AM for an empty shot."
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400 select-text"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-200 mb-1">
              What Happens in This Scene?
            </label>
            <textarea
              rows={3}
              value={sceneNote}
              onChange={(e) => setSceneNote(e.target.value)}
              placeholder="e.g., Peter Parker swings past the cathedral during the opening chase."
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400 resize-none select-text"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-200 mb-1">
              YouTube Scene Clip or Official Trailer Link (Optional)
            </label>
            <input
              type="url"
              value={youtubeTrailerUrl}
              onChange={(e) => setYoutubeTrailerUrl(e.target.value)}
              placeholder="https://youtube.com/watch?v=..."
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400 select-text"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-xs font-semibold text-zinc-200">
                The screenshot from the movie / show *
              </label>
              <span className="text-[11px] text-zinc-500 shrink-0">JPG, PNG, WebP · Max 5MB</span>
            </div>
            <p className="text-[11px] text-zinc-400 mb-2">
              Upload an actual frame from the scene. This image appears on the left side of the
              &lsquo;Movie vs. Real Life&rsquo; comparison slider.
            </p>

            {proofPreviewUrl && proofFile ? (
              <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-black">
                <img
                  src={proofPreviewUrl}
                  alt="Uploaded proof preview"
                  className="w-full h-44 object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent p-3 flex items-center justify-between gap-2 text-white">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{proofFile.name}</div>
                    <div className="text-[10px] text-zinc-300">
                      {(proofFile.size / 1024 / 1024).toFixed(2)} MB · Ready as &ldquo;In the
                      Movie&rdquo; frame
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={clearProof}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(true);
                }}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(false);
                  handleProofSelection(e.dataTransfer.files?.[0]);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`rounded-2xl border-2 border-dashed p-5 text-center transition-colors cursor-pointer ${
                  isDraggingFile
                    ? 'border-rose-500 bg-rose-500/10'
                    : 'border-white/20 hover:border-white/35 bg-zinc-900/60'
                }`}
              >
                <div className="w-10 h-10 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center mx-auto mb-2">
                  <ImagePlus className="w-5 h-5" />
                </div>
                <p className="text-xs font-semibold text-zinc-200">
                  Drag & drop a scene frame here, or click to upload
                </p>
                <p className="text-[11px] text-zinc-500 mt-1">
                  Powers the &ldquo;In the Movie&rdquo; photo comparison slider.
                </p>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => handleProofSelection(e.target.files?.[0])}
              className="hidden"
            />
          </div>

          {isSubmitting && (
            <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-200 text-xs font-semibold flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-amber-400 shrink-0" />
              <span>
                {submitStage === 'verifying'
                  ? 'Checking scene match with AI...'
                  : submitStage === 'uploading'
                    ? 'Compressing & uploading screenshot...'
                    : 'Publishing to global Atlas...'}
              </span>
            </div>
          )}

          <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-3">
            <span className="text-[11px] text-zinc-500">
              {isSupabaseReady
                ? 'Publishes live to global Supabase Atlas'
                : isFirebaseConfigured()
                  ? 'Syncs to Firebase Firestore & Storage'
                  : 'Local mode: saved to browser IndexedDB'}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  onTogglePickOnMap(false);
                  onClose();
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-white/15 text-zinc-300 hover:bg-white/10 disabled:opacity-50 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-rose-900 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
              >
                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {isSubmitting
                    ? submitStage === 'verifying'
                      ? 'Checking AI…'
                      : submitStage === 'uploading'
                        ? 'Uploading…'
                        : 'Publishing…'
                    : 'Publish Pin'}
                </span>
              </button>
            </div>
          </div>
        </form>
        )}
      </div>
    </div>
  );
});
