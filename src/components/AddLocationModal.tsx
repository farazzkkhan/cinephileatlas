import { memo, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Crosshair,
  Film,
  ImagePlus,
  Loader2,
  MapPin,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  detectShotDiffersFromSet,
  isFirebaseConfigured,
  submissionsService,
} from '../services/submissionsService';
import type { AccessStatus, FilmingLocation, MediaType } from '../types/location';

interface AddLocationModalProps {
  isOpen: boolean;
  isPickingOnMap: boolean;
  pickedCoords: { lat: number; lng: number } | null;
  hasGoogleMapsKey: boolean;
  onTogglePickOnMap: (picking: boolean) => void;
  onCoordsPicked: (coords: { lat: number; lng: number }, panMap?: boolean) => void;
  onClose: () => void;
  onLocationSubmitted: (location: FilmingLocation) => void;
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
  isPickingOnMap,
  pickedCoords,
  hasGoogleMapsKey,
  onTogglePickOnMap,
  onCoordsPicked,
  onClose,
  onLocationSubmitted,
}: AddLocationModalProps) {
  const [movieTitle, setMovieTitle] = useState('');
  const [releaseYear, setReleaseYear] = useState(String(new Date().getFullYear()));
  const [mediaType, setMediaType] = useState<MediaType>('movie');
  const [accessStatus, setAccessStatus] = useState<AccessStatus>('public');
  const [visitorTip, setVisitorTip] = useState('');
  const [genre, setGenre] = useState('Action');
  const [realLocationName, setRealLocationName] = useState('');
  const [movieSetting, setMovieSetting] = useState('');
  const [sceneNote, setSceneNote] = useState('');
  const [addressQuery, setAddressQuery] = useState('');
  const [isGeocoding, setIsGeocoding] = useState(false);

  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (proofPreviewUrl) {
        URL.revokeObjectURL(proofPreviewUrl);
      }
    };
  }, [proofPreviewUrl]);

  if (!isOpen) return null;

  const shotDiffersFromSet = detectShotDiffersFromSet(realLocationName, movieSetting);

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
    setAddressQuery('');
    clearProof();
    setValidationError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!movieTitle.trim()) {
      setValidationError('Please enter the Movie / Show / Anime Title.');
      return;
    }

    const parsedYear = Number(releaseYear);
    if (!Number.isInteger(parsedYear) || parsedYear < 1890 || parsedYear > 2035) {
      setValidationError('Please enter a valid Release Year (1890–2035).');
      return;
    }

    if (!realLocationName.trim()) {
      setValidationError('Please enter the Real-World Location Name.');
      return;
    }

    if (!movieSetting.trim()) {
      setValidationError('Please enter the In-Movie Setting.');
      return;
    }

    if (!sceneNote.trim()) {
      setValidationError('Please write a short scene description.');
      return;
    }

    if (!pickedCoords) {
      setValidationError('Please drop a pin on the map using "Pick on Map" or search an address.');
      return;
    }

    if (!proofFile) {
      setValidationError(
        'Screenshot proof is required! Please attach a JPG, PNG, or WebP frame from the title (max 5MB).'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await submissionsService.submitLocation({
        movieTitle,
        releaseYear: parsedYear,
        mediaType,
        accessStatus,
        visitorTip,
        genre,
        realLocationName,
        movieSetting,
        shotDiffersFromSet,
        sceneNote,
        lat: pickedCoords.lat,
        lng: pickedCoords.lng,
        proofFile,
      });

      resetForm();
      onTogglePickOnMap(false);
      onLocationSubmitted(created);
    } catch (err) {
      setValidationError(
        err instanceof Error ? err.message : 'Failed to save location. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isPickingOnMap) {
    return (
      <div
        style={{ bottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
        className="fixed left-1/2 -translate-x-1/2 z-50 w-[92vw] max-w-md pointer-events-auto"
      >
        <div className="bg-slate-900/95 backdrop-blur-md text-white rounded-2xl shadow-2xl border border-white/15 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="shrink-0 w-9 h-9 rounded-xl bg-red-600/20 text-red-400 flex items-center justify-center">
              <Crosshair className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-white">
                Click anywhere on the map to drop pin
              </div>
              <div className="text-[11px] text-slate-300 font-mono truncate">
                {pickedCoords
                  ? `Selected: ${pickedCoords.lat.toFixed(5)}, ${pickedCoords.lng.toFixed(5)}`
                  : 'Waiting for map click…'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onTogglePickOnMap(false)}
            className="shrink-0 min-h-[40px] px-3.5 py-2 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold cursor-pointer transition-colors"
          >
            Done Picking
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 md:p-6 pointer-events-auto">
      <div className="bg-white w-full max-w-xl max-h-[92vh] rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
              <MapPin className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">Add Filming Location</h2>
              <p className="text-xs text-slate-500">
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
            className="w-10 h-10 rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto atlas-scroll p-5 space-y-4">
          {validationError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Step 1: Map Pin Placement */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                1. Pin Location on Map *
              </label>
              {pickedCoords && (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                  <CheckCircle2 className="w-3 h-3" />
                  {pickedCoords.lat.toFixed(4)}, {pickedCoords.lng.toFixed(4)}
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => onTogglePickOnMap(true)}
                className="shrink-0 min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Crosshair className="w-3.5 h-3.5 text-red-400" />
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
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 select-text"
                />
                <button
                  type="button"
                  onClick={() => void handleAddressLookup()}
                  disabled={isGeocoding}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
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

          {/* Step 2: Title, Year, Media Type, Genre */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Title *
              </label>
              <input
                type="text"
                value={movieTitle}
                onChange={(e) => setMovieTitle(e.target.value)}
                placeholder="e.g. Joker, Breaking Bad, Your Name"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-slate-400 select-text"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Media Type *
              </label>
              <select
                value={mediaType}
                onChange={(e) => setMediaType(e.target.value as MediaType)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 bg-white focus:outline-none focus:border-slate-400"
              >
                <option value="movie">Movie</option>
                <option value="tv">TV Show</option>
                <option value="anime">Anime</option>
              </select>
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Year *
              </label>
              <input
                type="number"
                min={1890}
                max={2035}
                value={releaseYear}
                onChange={(e) => setReleaseYear(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-slate-400 select-text"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Genre *
              </label>
              <select
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 bg-white focus:outline-none focus:border-slate-400"
              >
                {GENRE_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Access Status *
              </label>
              <select
                value={accessStatus}
                onChange={(e) => setAccessStatus(e.target.value as AccessStatus)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 bg-white focus:outline-none focus:border-slate-400"
              >
                <option value="public">Public Access</option>
                <option value="ticketed">Ticket Required</option>
                <option value="private_exterior">Private Property (View from Street)</option>
              </select>
            </div>
          </div>

          {/* Step 3: Real Location vs In-Movie Setting */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Real-World Location Name *
              </label>
              <input
                type="text"
                value={realLocationName}
                onChange={(e) => setRealLocationName(e.target.value)}
                placeholder="Shakespeare Ave Stairs, Bronx, NY"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-slate-400 select-text"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                In-Story Setting *
              </label>
              <input
                type="text"
                value={movieSetting}
                onChange={(e) => setMovieSetting(e.target.value)}
                placeholder="Gotham City"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-slate-400 select-text"
              />
            </div>
          </div>

          {realLocationName.trim() && movieSetting.trim() && (
            <div className="flex items-center gap-2 text-xs">
              {shotDiffersFromSet ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  Auto-flagged: Shot ≠ Set (Stand-in location)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                  <Film className="w-3.5 h-3.5 text-emerald-600" />
                  Auto-flagged: Shot on Location
                </span>
              )}
            </div>
          )}

          {/* Visitor Tip */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Visitor Tip (Recommended)
            </label>
            <input
              type="text"
              value={visitorTip}
              onChange={(e) => setVisitorTip(e.target.value)}
              placeholder="e.g. Free public stairs; go before 9 AM to avoid crowds"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-slate-400 select-text"
            />
          </div>

          {/* Step 4: Scene Description */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Short Scene Description *
            </label>
            <textarea
              rows={3}
              value={sceneNote}
              onChange={(e) => setSceneNote(e.target.value)}
              placeholder="Describe the exact scene filmed at this spot..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-slate-400 resize-none select-text"
            />
          </div>

          {/* Step 5: Mandatory Proof Screenshot */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700">
                Screenshot Proof * <span className="text-red-600">(Required)</span>
              </label>
              <span className="text-[11px] text-slate-400">JPG, PNG, or WebP · Max 5MB</span>
            </div>

            {proofPreviewUrl && proofFile ? (
              <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-900">
                <img
                  src={proofPreviewUrl}
                  alt="Uploaded proof preview"
                  className="w-full h-44 object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-3 flex items-center justify-between gap-2 text-white">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{proofFile.name}</div>
                    <div className="text-[10px] text-slate-300">
                      {(proofFile.size / 1024 / 1024).toFixed(2)} MB · Ready as &ldquo;In the
                      Movie&rdquo; frame
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={clearProof}
                    className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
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
                    ? 'border-red-500 bg-red-50/70'
                    : 'border-slate-300 hover:border-slate-400 bg-slate-50/70'
                }`}
              >
                <div className="w-10 h-10 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-2">
                  <ImagePlus className="w-5 h-5" />
                </div>
                <p className="text-xs font-semibold text-slate-800">
                  Drag & drop a scene frame here, or click to upload
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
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

          {/* Footer Submit */}
          <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-3">
            <span className="text-[11px] text-slate-400">
              {isFirebaseConfigured()
                ? 'Syncs to Firebase Firestore & Storage'
                : 'Local mode: saved to browser IndexedDB'}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onTogglePickOnMap(false);
                  onClose();
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
              >
                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isSubmitting ? 'Publishing…' : 'Publish Pin'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
});
