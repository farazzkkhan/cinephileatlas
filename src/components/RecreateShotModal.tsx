import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  Camera,
  CheckCircle2,
  Columns2,
  Download,
  Eye,
  EyeOff,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { savePhotoToDevice } from '../utils/savePhotoToDevice';

interface RecreateShotModalProps {
  isOpen: boolean;
  onClose: () => void;
  movieTitle: string;
  realSpot: string;
  movieStillUrl: string | null;
  hasExistingRecreatedShot?: boolean;
  onSaveToPassport?: (thumbnailDataUrl: string) => Promise<void> | void;
  onNotify?: (title: string, subtitle?: string) => void;
}

async function createCompactThumbnailDataUrl(sourceDataUrl: string): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to load captured frame'));
    image.src = sourceDataUrl;
  });

  const maxW = 480;
  let { width, height } = img;
  if (width > maxW) {
    height = Math.round((height * maxW) / width);
    width = maxW;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return sourceDataUrl;
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.72);
}

export const RecreateShotModal = memo(function RecreateShotModal({
  isOpen,
  onClose,
  movieTitle,
  realSpot,
  movieStillUrl,
  hasExistingRecreatedShot = false,
  onSaveToPassport,
  onNotify,
}: RecreateShotModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [ghostOpacity, setGhostOpacity] = useState(45);
  const [showGhost, setShowGhost] = useState(true);

  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null);
  const [exportMode, setExportMode] = useState<'photo' | 'collage'>('collage');
  const [collageDataUrl, setCollageDataUrl] = useState<string | null>(null);
  const [collageUnavailable, setCollageUnavailable] = useState(false);

  const [isSavingPassport, setIsSavingPassport] = useState(false);
  const [savedToPassport, setSavedToPassport] = useState(false);
  const [isSavingGallery, setIsSavingGallery] = useState(false);
  const [savedToGallery, setSavedToGallery] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not supported in this browser or context.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera permission was denied. Enable camera access in browser settings to recreate shots.'
          : 'No rear or active camera was found on this device.';
      setCameraError(msg);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setCapturedPhotoUrl(null);
      setCollageDataUrl(null);
      setCollageUnavailable(false);
      setSavedToPassport(false);
      setIsSavingPassport(false);
      setSavedToGallery(false);
      setIsSavingGallery(false);
      return;
    }

    void startCamera();
    return () => {
      stopCamera();
    };
  }, [isOpen, startCamera, stopCamera]);

  const buildSideBySideCollage = useCallback(
    async (userPhotoDataUrl: string, stillUrl: string) => {
      try {
        const loadCorsImage = (src: string, useCors: boolean) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            if (useCors) img.crossOrigin = 'anonymous';
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('Failed to load image'));
            img.src = src;
          });

        const [userImg, stillImg] = await Promise.all([
          loadCorsImage(userPhotoDataUrl, false),
          loadCorsImage(stillUrl, true),
        ]);

        const panelW = 640;
        const panelH = 480;
        const canvas = document.createElement('canvas');
        canvas.width = panelW * 2;
        canvas.height = panelH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const drawCover = (img: HTMLImageElement, offsetX: number) => {
          const imgRatio = img.width / img.height;
          const panelRatio = panelW / panelH;
          let sx = 0;
          let sy = 0;
          let sw = img.width;
          let sh = img.height;

          if (imgRatio > panelRatio) {
            sw = img.height * panelRatio;
            sx = (img.width - sw) / 2;
          } else {
            sh = img.width / panelRatio;
            sy = (img.height - sh) / 2;
          }
          ctx.drawImage(img, sx, sy, sw, sh, offsetX, 0, panelW, panelH);
        };

        drawCover(stillImg, 0);
        drawCover(userImg, panelW);

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(panelW - 2, 0, 4, panelH);

        const drawLabel = (text: string, x: number) => {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
          ctx.fillRect(x, 16, 148, 30);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 14px Inter, Arial, sans-serif';
          ctx.fillText(text, x + 12, 36);
        };

        drawLabel('IN THE MOVIE', 16);
        drawLabel('MY SHOT', panelW + 16);

        // Subtle CinephileAtlas watermark at bottom-right
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fillRect(panelW * 2 - 196, panelH - 36, 182, 24);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 12px Inter, Arial, sans-serif';
        ctx.fillText('cinephileatlas.com', panelW * 2 - 182, panelH - 20);

        setCollageDataUrl(canvas.toDataURL('image/jpeg', 0.9));
        setCollageUnavailable(false);
      } catch {
        setCollageUnavailable(true);
        setExportMode('photo');
      }
    },
    []
  );

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    setCapturedPhotoUrl(dataUrl);
    setSavedToPassport(false);
    setSavedToGallery(false);

    if (movieStillUrl) {
      setExportMode('collage');
      void buildSideBySideCollage(dataUrl, movieStillUrl);
    } else {
      setExportMode('photo');
    }
  };

  const handleSaveToPassport = async () => {
    if (!onSaveToPassport || !capturedPhotoUrl || isSavingPassport || savedToPassport) return;
    setIsSavingPassport(true);
    try {
      const source =
        exportMode === 'collage' && collageDataUrl ? collageDataUrl : capturedPhotoUrl;
      const thumb = await createCompactThumbnailDataUrl(source);
      await onSaveToPassport(thumb);
      setSavedToPassport(true);
    } finally {
      setIsSavingPassport(false);
    }
  };

  const handleSaveToGallery = async () => {
    const activeUrl =
      exportMode === 'collage' && collageDataUrl ? collageDataUrl : capturedPhotoUrl;
    if (!activeUrl || isSavingGallery) return;

    const slug =
      movieTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'shot';
    const filename = `cinephileatlas-${slug}-${Date.now()}.jpg`;

    setIsSavingGallery(true);
    try {
      const outcome = await savePhotoToDevice(activeUrl, filename);
      if (outcome !== 'cancelled') {
        setSavedToGallery(true);
        onNotify?.('Saved to device!', `${movieTitle} · ${realSpot}`);
        window.setTimeout(() => setSavedToGallery(false), 3000);
      }
    } finally {
      setIsSavingGallery(false);
    }
  };

  if (!isOpen) return null;

  const activePreviewUrl =
    exportMode === 'collage' && collageDataUrl ? collageDataUrl : capturedPhotoUrl;

  return (
    <div className="fixed inset-0 z-50 bg-black text-white flex flex-col pointer-events-auto">
      {/* Top Bar */}
      <div
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
        className="px-4 pb-3 bg-gradient-to-b from-black/80 to-transparent flex items-center justify-between gap-3 z-10"
      >
        <div className="min-w-0">
          <div className="text-sm font-bold truncate">Recreate the Shot</div>
          <div className="text-[11px] text-slate-300 truncate">
            {movieTitle} · {realSpot}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close camera overlay"
          className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Viewport */}
      <div className="relative flex-1 overflow-hidden bg-slate-950 flex items-center justify-center">
        {cameraError ? (
          <div className="max-w-sm mx-auto p-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-amber-500/20 text-amber-300 flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold">Camera Unavailable</h3>
            <p className="text-xs text-slate-300 leading-relaxed">{cameraError}</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 px-5 py-2.5 rounded-xl bg-white text-slate-900 text-xs font-bold cursor-pointer"
            >
              Back to Location
            </button>
          </div>
        ) : activePreviewUrl ? (
          <img
            src={activePreviewUrl}
            alt="Captured shot preview"
            className="max-w-full max-h-full object-contain"
          />
        ) : (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
            {movieStillUrl && showGhost && (
              <img
                src={movieStillUrl}
                alt="Ghost movie frame overlay"
                style={{ opacity: ghostOpacity / 100 }}
                className="absolute inset-0 w-full h-full object-cover pointer-events-none transition-opacity"
              />
            )}
          </>
        )}
      </div>

      {/* Bottom Controls */}
      {!cameraError && (
        <div
          style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
          className="px-4 pt-3 bg-slate-950/90 border-t border-white/10 space-y-3"
        >
          {capturedPhotoUrl ? (
            <>
              {movieStillUrl && !collageUnavailable && (
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setExportMode('collage')}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      exportMode === 'collage'
                        ? 'bg-red-600 text-white'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                    <span>Side-by-Side Collage</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportMode('photo')}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      exportMode === 'photo'
                        ? 'bg-red-600 text-white'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>My Photo Only</span>
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setCapturedPhotoUrl(null);
                    setCollageDataUrl(null);
                    setSavedToPassport(false);
                    setSavedToGallery(false);
                  }}
                  className="min-h-[46px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Retake</span>
                </button>

                {onSaveToPassport && (
                  <button
                    type="button"
                    onClick={() => void handleSaveToPassport()}
                    disabled={isSavingPassport || savedToPassport}
                    className={`min-h-[46px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      savedToPassport
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    }`}
                  >
                    {isSavingPassport ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : savedToPassport ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : hasExistingRecreatedShot ? (
                      <BookmarkCheck className="w-4 h-4" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    <span>
                      {savedToPassport
                        ? 'Saved to Passport!'
                        : hasExistingRecreatedShot
                          ? 'Update Passport Shot'
                          : 'Save to My Passport (+100 XP)'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleSaveToGallery()}
                  disabled={isSavingGallery}
                  className={`min-h-[46px] px-4 rounded-xl text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    savedToGallery
                      ? 'bg-emerald-600'
                      : 'bg-blue-600 hover:bg-blue-500 disabled:opacity-60'
                  }`}
                >
                  {isSavingGallery ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : savedToGallery ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>{savedToGallery ? 'Saved to device!' : 'Save to Gallery'}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              {movieStillUrl && (
                <div className="max-w-md mx-auto flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowGhost((prev) => !prev)}
                    className="min-h-[40px] px-3 rounded-xl bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {showGhost ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    <span>{showGhost ? 'Ghost On' : 'Ghost Off'}</span>
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={85}
                    value={ghostOpacity}
                    onChange={(e) => setGhostOpacity(Number(e.target.value))}
                    aria-label="Ghost overlay opacity"
                    className="flex-1 accent-red-500 cursor-pointer"
                  />
                  <span className="text-[11px] font-mono text-slate-300 w-9 text-right">
                    {ghostOpacity}%
                  </span>
                </div>
              )}

              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={handleCapture}
                  aria-label="Capture photo"
                  className="w-16 h-16 rounded-full bg-white p-1 shadow-lg active:scale-95 transition-transform cursor-pointer"
                >
                  <span className="block w-full h-full rounded-full border-2 border-slate-900 bg-red-600" />
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
});
