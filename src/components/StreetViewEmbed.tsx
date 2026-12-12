import { useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { Compass, ExternalLink, Loader2, MapPinOff } from 'lucide-react';

interface StreetViewEmbedProps {
  hasApiKey: boolean;
  lat: number;
  lng: number;
  placeLabel: string;
}

type StreetViewStatus = 'loading' | 'ready' | 'unavailable';

function LiveStreetViewPanorama({
  lat,
  lng,
  placeLabel,
}: Omit<StreetViewEmbedProps, 'hasApiKey'>) {
  const streetViewLib = useMapsLibrary('streetView');
  const containerRef = useRef<HTMLDivElement>(null);
  const panoramaRef = useRef<google.maps.StreetViewPanorama | null>(null);
  const [status, setStatus] = useState<StreetViewStatus>('loading');

  useEffect(() => {
    if (!streetViewLib || !containerRef.current) return;

    let cancelled = false;
    setStatus('loading');

    const service = new streetViewLib.StreetViewService();
    service.getPanorama(
      {
        location: { lat, lng },
        radius: 300,
        preference: google.maps.StreetViewPreference.NEAREST,
      },
      (data, svStatus) => {
        if (cancelled) return;

        if (svStatus === google.maps.StreetViewStatus.OK && data?.location?.latLng) {
          if (!containerRef.current) return;

          if (panoramaRef.current) {
            panoramaRef.current.setPano(data.location.pano ?? '');
            panoramaRef.current.setPosition(data.location.latLng);
          } else {
            panoramaRef.current = new streetViewLib.StreetViewPanorama(containerRef.current, {
              position: data.location.latLng,
              pov: { heading: 0, pitch: 0 },
              zoom: 1,
              addressControl: false,
              linksControl: true,
              panControl: true,
              enableCloseButton: false,
              fullscreenControl: true,
            });
          }
          setStatus('ready');
        } else {
          setStatus('unavailable');
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [streetViewLib, lat, lng]);

  useEffect(() => {
    return () => {
      panoramaRef.current = null;
    };
  }, []);

  const mapsPanoUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`;

  return (
    <div className="relative w-full h-72 md:h-80 rounded-2xl overflow-hidden bg-slate-900 border border-slate-200">
      <div
        ref={containerRef}
        className={`w-full h-full ${status === 'ready' ? 'opacity-100' : 'opacity-0'}`}
      />

      {status === 'loading' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300 bg-slate-900">
          <Loader2 className="w-6 h-6 animate-spin text-red-500" />
          <span className="text-xs font-medium">Loading Street View panorama…</span>
        </div>
      )}

      {status === 'unavailable' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-5 bg-slate-900 text-slate-200">
          <div className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center mb-2.5 text-amber-400">
            <MapPinOff className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-white">Street View Imagery Unavailable</p>
          <p className="text-xs text-slate-400 mt-1 max-w-xs leading-relaxed">
            Google Street View does not have road coverage directly at{' '}
            <span className="text-slate-200 font-medium">{placeLabel}</span> (common for remote
            dunes, cliffs, glaciers, or private sets).
          </p>
          <a
            href={mapsPanoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3.5 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 transition-colors"
          >
            <span>Check in Google Maps</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}
    </div>
  );
}

export function StreetViewEmbed({ hasApiKey, lat, lng, placeLabel }: StreetViewEmbedProps) {
  const mapsPanoUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`;

  if (!hasApiKey) {
    return (
      <div className="w-full h-72 md:h-80 rounded-2xl bg-slate-900 border border-slate-200 p-5 flex flex-col items-center justify-center text-center text-slate-200">
        <div className="w-11 h-11 rounded-full bg-slate-800 text-blue-400 flex items-center justify-center mb-3">
          <Compass className="w-5 h-5" />
        </div>
        <p className="text-sm font-semibold text-white">Interactive Street View Preview</p>
        <p className="text-xs text-slate-400 mt-1 max-w-xs leading-relaxed">
          Add <code className="font-mono text-amber-300">VITE_GOOGLE_MAPS_API_KEY</code> in{' '}
          <code className="font-mono text-slate-300">.env.local</code> to embed live 360° Street
          View right here, or launch it externally below.
        </p>
        <a
          href={mapsPanoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500 transition-colors"
        >
          <span>Open Street View in Google Maps</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    );
  }

  return <LiveStreetViewPanorama lat={lat} lng={lng} placeLabel={placeLabel} />;
}
