import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { Map as GoogleMap, useMap, type MapMouseEvent } from '@vis.gl/react-google-maps';
import { MarkerClusterer, SuperClusterAlgorithm } from '@googlemaps/markerclusterer';
import type { FilmingLocation, MapStyleMode } from '../types/location';

export const GLOBE_CENTER = { lat: 22, lng: 10 };
export const GLOBE_ZOOM = 2.4;
const VIEWPORT_CULL_MIN_ZOOM = 6;

interface GlobeMapProps {
  hasApiKey: boolean;
  locations: FilmingLocation[];
  selectedLocation: FilmingLocation | null;
  onSelectLocation: (location: FilmingLocation) => void;
  mapStyle: MapStyleMode;
  flyToRequest: { location: FilmingLocation; nonce: number } | null;
  panToCoordsRequest: { lat: number; lng: number; nonce: number } | null;
  resetNonce: number;
  zoomDeltaRequest: { delta: number; nonce: number } | null;
  isPickingOnMap: boolean;
  pickedCoords: { lat: number; lng: number } | null;
  onPickCoords: (coords: { lat: number; lng: number }) => void;
}

function createPinIcon(isSelected: boolean): google.maps.Icon {
  const fill = isSelected ? '#B91C1C' : '#EA4335';
  const stroke = '#FFFFFF';
  const scale = isSelected ? 1.2 : 1;
  const width = Math.round(28 * scale);
  const height = Math.round(40 * scale);

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 32 44">
      <path d="M16 2C8.82 2 3 7.82 3 15c0 10.2 13 26 13 26s13-15.8 13-26C29 7.82 23.18 2 16 2z"
            fill="${fill}" stroke="${stroke}" stroke-width="2"/>
      <circle cx="16" cy="14.5" r="5" fill="#FFFFFF"/>
      <circle cx="16" cy="14.5" r="2.2" fill="#991B1B"/>
    </svg>
  `.trim();

  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new google.maps.Size(width, height),
    anchor: new google.maps.Point(width / 2, height - 2),
  };
}

function createPickerIcon(): google.maps.Icon {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="36" height="48" viewBox="0 0 36 48">
      <path d="M18 2C9.72 2 3 8.72 3 17c0 11.4 15 29 15 29s15-17.6 15-29C33 8.72 26.28 2 18 2z"
            fill="#2563EB" stroke="#FFFFFF" stroke-width="2.5"/>
      <circle cx="18" cy="16.5" r="5.5" fill="#FFFFFF"/>
      <circle cx="18" cy="16.5" r="2.5" fill="#1E40AF"/>
    </svg>
  `.trim();

  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new google.maps.Size(36, 48),
    anchor: new google.maps.Point(18, 46),
  };
}

function isInsidePaddedBounds(
  loc: FilmingLocation,
  bounds: google.maps.LatLngBounds
): boolean {
  const ne = bounds.getNorthEast();
  const sw = bounds.getSouthWest();

  const latSpan = Math.max(0.5, ne.lat() - sw.lat());
  const latPad = latSpan * 0.25;
  const minLat = Math.max(-85, sw.lat() - latPad);
  const maxLat = Math.min(85, ne.lat() + latPad);
  if (loc.lat < minLat || loc.lat > maxLat) return false;

  const crossesAntimeridian = sw.lng() > ne.lng();
  if (crossesAntimeridian) {
    return loc.lng >= sw.lng() - 5 || loc.lng <= ne.lng() + 5;
  }

  const lngSpan = Math.max(0.5, ne.lng() - sw.lng());
  const lngPad = lngSpan * 0.25;
  return loc.lng >= sw.lng() - lngPad && loc.lng <= ne.lng() + lngPad;
}

interface ClusteredMarkersProps {
  locations: FilmingLocation[];
  selectedLocationId: string | null;
  onSelectLocation: (location: FilmingLocation) => void;
  flyToRequest: { location: FilmingLocation; nonce: number } | null;
  panToCoordsRequest: { lat: number; lng: number; nonce: number } | null;
  resetNonce: number;
  zoomDeltaRequest: { delta: number; nonce: number } | null;
  isPickingOnMap: boolean;
  pickedCoords: { lat: number; lng: number } | null;
  onPickCoords: (coords: { lat: number; lng: number }) => void;
}

const ClusteredMarkers = memo(function ClusteredMarkers({
  locations,
  selectedLocationId,
  onSelectLocation,
  flyToRequest,
  panToCoordsRequest,
  resetNonce,
  zoomDeltaRequest,
  isPickingOnMap,
  pickedCoords,
  onPickCoords,
}: ClusteredMarkersProps) {
  const map = useMap();
  const clustererRef = useRef<MarkerClusterer | null>(null);
  const markerPoolRef = useRef<Map<string, google.maps.Marker>>(new Map());
  const pickerMarkerRef = useRef<google.maps.Marker | null>(null);
  const defaultIconRef = useRef<google.maps.Icon | null>(null);
  const selectedIconRef = useRef<google.maps.Icon | null>(null);
  const prevSelectedIdRef = useRef<string | null>(null);
  const renderedSignatureRef = useRef<string>('');

  const locationsRef = useRef(locations);
  locationsRef.current = locations;

  const selectedIdRef = useRef(selectedLocationId);
  selectedIdRef.current = selectedLocationId;

  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;

  const onPickCoordsRef = useRef(onPickCoords);
  onPickCoordsRef.current = onPickCoords;

  // Initialize MarkerClusterer with SuperClusterAlgorithm once map is ready
  useEffect(() => {
    if (!map) return;

    defaultIconRef.current = createPinIcon(false);
    selectedIconRef.current = createPinIcon(true);

    const clusterer = new MarkerClusterer({
      map,
      algorithm: new SuperClusterAlgorithm({
        maxZoom: 15,
        radius: 65,
      }),
      renderer: {
        render: ({ count, position }) => {
          const size = count >= 100 ? 48 : count >= 10 ? 42 : 36;
          const fontSize = count >= 100 ? 13 : 14;
          const svg = `
            <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 44 44">
              <circle cx="22" cy="22" r="20" fill="#EA4335" fill-opacity="0.93" stroke="#FFFFFF" stroke-width="3"/>
              <text x="22" y="27" text-anchor="middle" fill="#FFFFFF" font-family="Inter, Arial, sans-serif" font-size="${fontSize}" font-weight="700">${count}</text>
            </svg>
          `.trim();

          return new google.maps.Marker({
            position,
            icon: {
              url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
              scaledSize: new google.maps.Size(size, size),
              anchor: new google.maps.Point(size / 2, size / 2),
            },
            zIndex: 1000 + Math.min(count, 999),
          });
        },
      },
    });

    clustererRef.current = clusterer;

    return () => {
      clusterer.clearMarkers();
      clusterer.setMap(null);
      clustererRef.current = null;
      markerPoolRef.current.forEach((marker) => {
        google.maps.event.clearInstanceListeners(marker);
        marker.setMap(null);
      });
      markerPoolRef.current.clear();
      if (pickerMarkerRef.current) {
        google.maps.event.clearInstanceListeners(pickerMarkerRef.current);
        pickerMarkerRef.current.setMap(null);
        pickerMarkerRef.current = null;
      }
      renderedSignatureRef.current = '';
    };
  }, [map]);

  // Sync visible markers to MarkerClusterer (viewport-culled when zoomed in)
  const syncClusteredMarkers = useCallback(
    (force = false) => {
      const clusterer = clustererRef.current;
      if (!map || !clusterer) return;

      const currentLocations = locationsRef.current;
      const zoom = map.getZoom() ?? GLOBE_ZOOM;
      const bounds = map.getBounds();

      let visibleLocations = currentLocations;
      if (zoom >= VIEWPORT_CULL_MIN_ZOOM && bounds) {
        const activeId = selectedIdRef.current;
        visibleLocations = currentLocations.filter(
          (loc) => loc.id === activeId || isInsidePaddedBounds(loc, bounds)
        );
      }

      const signature =
        visibleLocations.length === currentLocations.length
          ? `ALL:${currentLocations.length}:${currentLocations[0]?.id ?? ''}:${currentLocations[currentLocations.length - 1]?.id ?? ''}`
          : visibleLocations.map((l) => l.id).join('|');

      if (!force && signature === renderedSignatureRef.current) {
        return;
      }
      renderedSignatureRef.current = signature;

      const pool = markerPoolRef.current;
      const defaultIcon = defaultIconRef.current ?? createPinIcon(false);
      const selectedIcon = selectedIconRef.current ?? createPinIcon(true);
      const activeId = selectedIdRef.current;

      const visibleMarkers: google.maps.Marker[] = [];

      for (const loc of visibleLocations) {
        let marker = pool.get(loc.id);
        if (!marker) {
          marker = new google.maps.Marker({
            position: { lat: loc.lat, lng: loc.lng },
            title: `${loc.movieTitle} — ${loc.realSpot}`,
            icon: loc.id === activeId ? selectedIcon : defaultIcon,
            zIndex: loc.id === activeId ? 999 : 10,
            optimized: true,
          });
          marker.addListener('click', () => {
            onSelectRef.current(loc);
          });
          pool.set(loc.id, marker);
        }
        visibleMarkers.push(marker);
      }

      clusterer.clearMarkers();
      clusterer.addMarkers(visibleMarkers);
    },
    [map]
  );

  // Re-sync when filtered dataset changes
  useEffect(() => {
    syncClusteredMarkers(true);
  }, [locations, syncClusteredMarkers]);

  // Listen to map idle for smooth viewport bounds culling while panning/zooming
  useEffect(() => {
    if (!map) return;
    const listener = map.addListener('idle', () => {
      syncClusteredMarkers(false);
    });
    return () => {
      google.maps.event.removeListener(listener);
    };
  }, [map, syncClusteredMarkers]);

  // O(1) marker highlight swap when selection changes
  useEffect(() => {
    const pool = markerPoolRef.current;
    const defaultIcon = defaultIconRef.current;
    const selectedIcon = selectedIconRef.current;
    if (!defaultIcon || !selectedIcon) return;

    const prevId = prevSelectedIdRef.current;
    if (prevId && prevId !== selectedLocationId) {
      const prevMarker = pool.get(prevId);
      if (prevMarker) {
        prevMarker.setIcon(defaultIcon);
        prevMarker.setZIndex(10);
      }
    }

    if (selectedLocationId) {
      const nextMarker = pool.get(selectedLocationId);
      if (nextMarker) {
        nextMarker.setIcon(selectedIcon);
        nextMarker.setZIndex(999);
      }
    }

    prevSelectedIdRef.current = selectedLocationId;
  }, [selectedLocationId]);

  // Draggable Picker Marker when user is dropping a community pin
  useEffect(() => {
    if (!map) return;

    map.setOptions({ draggableCursor: isPickingOnMap ? 'crosshair' : null });

    if (isPickingOnMap && pickedCoords) {
      if (!pickerMarkerRef.current) {
        const picker = new google.maps.Marker({
          map,
          position: pickedCoords,
          draggable: true,
          icon: createPickerIcon(),
          title: 'Drag to fine-tune filming location',
          zIndex: 2000,
        });
        picker.addListener('dragend', () => {
          const pos = picker.getPosition();
          if (pos) {
            onPickCoordsRef.current({ lat: pos.lat(), lng: pos.lng() });
          }
        });
        pickerMarkerRef.current = picker;
      } else {
        pickerMarkerRef.current.setMap(map);
        pickerMarkerRef.current.setPosition(pickedCoords);
      }
    } else if (!isPickingOnMap && pickerMarkerRef.current) {
      pickerMarkerRef.current.setMap(null);
    }
  }, [map, isPickingOnMap, pickedCoords]);

  // Smooth fly-to camera when a location is requested
  useEffect(() => {
    if (!map || !flyToRequest) return;
    const { lat, lng } = flyToRequest.location;
    map.panTo({ lat, lng });

    const currentZoom = map.getZoom() ?? GLOBE_ZOOM;
    if (currentZoom < 14) {
      const timer = window.setTimeout(() => {
        map.setZoom(16);
      }, 240);
      return () => window.clearTimeout(timer);
    }
  }, [map, flyToRequest]);

  // Pan to address lookup result while picking coordinates
  useEffect(() => {
    if (!map || !panToCoordsRequest) return;
    map.panTo({ lat: panToCoordsRequest.lat, lng: panToCoordsRequest.lng });
    const currentZoom = map.getZoom() ?? GLOBE_ZOOM;
    if (currentZoom < 13) {
      map.setZoom(15);
    }
  }, [map, panToCoordsRequest]);

  // Reset to global world view
  useEffect(() => {
    if (!map || resetNonce === 0) return;
    map.setZoom(GLOBE_ZOOM);
    map.panTo(GLOBE_CENTER);
  }, [map, resetNonce]);

  // Custom +/- zoom buttons
  useEffect(() => {
    if (!map || !zoomDeltaRequest) return;
    const current = map.getZoom() ?? GLOBE_ZOOM;
    const next = Math.min(20, Math.max(2, current + zoomDeltaRequest.delta));
    map.setZoom(next);
  }, [map, zoomDeltaRequest]);

  return null;
});

/**
 * Lightweight clustered preview globe rendered when VITE_GOOGLE_MAPS_API_KEY is missing.
 */
const PreviewFallbackGlobe = memo(function PreviewFallbackGlobe({
  locations,
  selectedLocationId,
  onSelectLocation,
  mapStyle,
  isPickingOnMap,
  pickedCoords,
  onPickCoords,
}: {
  locations: FilmingLocation[];
  selectedLocationId: string | null;
  onSelectLocation: (loc: FilmingLocation) => void;
  mapStyle: MapStyleMode;
  isPickingOnMap: boolean;
  pickedCoords: { lat: number; lng: number } | null;
  onPickCoords: (coords: { lat: number; lng: number }) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  const clusteredCells = useMemo(() => {
    const cells = new Map<
      string,
      { primary: FilmingLocation; count: number; latSum: number; lngSum: number }
    >();

    for (const loc of locations) {
      const cellLat = Math.round(loc.lat / 4) * 4;
      const cellLng = Math.round(loc.lng / 4) * 4;
      const key = `${cellLat}:${cellLng}`;
      const existing = cells.get(key);
      if (!existing) {
        cells.set(key, { primary: loc, count: 1, latSum: loc.lat, lngSum: loc.lng });
      } else {
        existing.count += 1;
        existing.latSum += loc.lat;
        existing.lngSum += loc.lng;
        if (loc.id === selectedLocationId) {
          existing.primary = loc;
        }
      }
    }

    return Array.from(cells.entries()).map(([key, val]) => ({
      key,
      primary: val.primary,
      count: val.count,
      lat: val.latSum / val.count,
      lng: val.lngSum / val.count,
    }));
  }, [locations, selectedLocationId]);

  const handlePreviewClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isPickingOnMap || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const xPct = (e.clientX - rect.left) / rect.width;
    const yPct = (e.clientY - rect.top) / rect.height;
    const lng = xPct * 360 - 180;
    const lat = 90 - yPct * 180;
    onPickCoords({
      lat: Number(Math.max(-85, Math.min(85, lat)).toFixed(5)),
      lng: Number(Math.max(-180, Math.min(180, lng)).toFixed(5)),
    });
  };

  return (
    <div
      ref={containerRef}
      onClick={handlePreviewClick}
      className={`relative w-full h-full overflow-hidden transition-colors duration-500 ${
        isPickingOnMap ? 'cursor-crosshair' : ''
      } ${
        mapStyle === 'hybrid'
          ? 'bg-[radial-gradient(circle_at_50%_45%,#132a4a_0%,#091324_55%,#04070f_100%)]'
          : 'bg-[radial-gradient(circle_at_50%_45%,#e2e8f0_0%,#cbd5e1_65%,#94a3b8_100%)]'
      }`}
    >
      <svg
        className={`absolute inset-0 w-full h-full pointer-events-none ${
          mapStyle === 'hybrid' ? 'opacity-20' : 'opacity-35'
        }`}
        viewBox="0 0 1000 500"
        preserveAspectRatio="none"
      >
        {[100, 200, 250, 300, 400].map((y) => (
          <line
            key={`lat-${y}`}
            x1="0"
            y1={y}
            x2="1000"
            y2={y}
            stroke={mapStyle === 'hybrid' ? '#60a5fa' : '#475569'}
            strokeWidth={y === 250 ? '1.2' : '0.6'}
            strokeDasharray={y === 250 ? undefined : '4 4'}
          />
        ))}
        {[125, 250, 375, 500, 625, 750, 875].map((x) => (
          <line
            key={`lng-${x}`}
            x1={x}
            y1="0"
            x2={x}
            y2="500"
            stroke={mapStyle === 'hybrid' ? '#60a5fa' : '#475569'}
            strokeWidth={x === 500 ? '1.2' : '0.6'}
            strokeDasharray={x === 500 ? undefined : '4 4'}
          />
        ))}
      </svg>

      {clusteredCells.map((cell) => {
        const leftPct = ((cell.lng + 180) / 360) * 100;
        const topPct = ((90 - cell.lat) / 180) * 100;
        const isSelected = cell.primary.id === selectedLocationId;

        return (
          <button
            key={cell.key}
            type="button"
            onClick={(e) => {
              if (isPickingOnMap) return;
              e.stopPropagation();
              onSelectLocation(cell.primary);
            }}
            style={{ left: `${leftPct}%`, top: `${topPct}%` }}
            title={`${cell.primary.movieTitle} — ${cell.primary.realSpot}${
              cell.count > 1 ? ` (+${cell.count - 1} nearby)` : ''
            }`}
            className={`absolute -translate-x-1/2 -translate-y-1/2 group cursor-pointer transition-transform ${
              isSelected ? 'z-20 scale-125' : 'z-10 hover:scale-115 hover:z-20'
            }`}
          >
            {cell.count > 1 ? (
              <span className="w-7 h-7 rounded-full bg-red-600/95 text-white text-[11px] font-bold border-2 border-white shadow-md flex items-center justify-center">
                {cell.count}
              </span>
            ) : (
              <svg width="22" height="30" viewBox="0 0 32 44" className="drop-shadow-md">
                <path
                  d="M16 2C8.82 2 3 7.82 3 15c0 10.2 13 26 13 26s13-15.8 13-26C29 7.82 23.18 2 16 2z"
                  fill={isSelected ? '#B91C1C' : '#EA4335'}
                  stroke="#FFFFFF"
                  strokeWidth="2.2"
                />
                <circle cx="16" cy="14.5" r="5" fill="#FFFFFF" />
                <circle cx="16" cy="14.5" r="2.2" fill="#991B1B" />
              </svg>
            )}
          </button>
        );
      })}

      {/* Dropped picker marker in fallback mode */}
      {isPickingOnMap && pickedCoords && (
        <div
          style={{
            left: `${((pickedCoords.lng + 180) / 360) * 100}%`,
            top: `${((90 - pickedCoords.lat) / 180) * 100}%`,
          }}
          className="absolute -translate-x-1/2 -translate-y-full z-30 pointer-events-none"
        >
          <svg width="32" height="44" viewBox="0 0 36 48" className="drop-shadow-lg">
            <path
              d="M18 2C9.72 2 3 8.72 3 17c0 11.4 15 29 15 29s15-17.6 15-29C33 8.72 26.28 2 18 2z"
              fill="#2563EB"
              stroke="#FFFFFF"
              strokeWidth="2.5"
            />
            <circle cx="18" cy="16.5" r="5.5" fill="#FFFFFF" />
            <circle cx="18" cy="16.5" r="2.5" fill="#1E40AF" />
          </svg>
        </div>
      )}
    </div>
  );
});

export const GlobeMap = memo(function GlobeMap({
  hasApiKey,
  locations,
  selectedLocation,
  onSelectLocation,
  mapStyle,
  flyToRequest,
  panToCoordsRequest,
  resetNonce,
  zoomDeltaRequest,
  isPickingOnMap,
  pickedCoords,
  onPickCoords,
}: GlobeMapProps) {
  const selectedId = selectedLocation?.id ?? null;

  const handleMapClick = useCallback(
    (e: MapMouseEvent) => {
      if (!isPickingOnMap) return;
      const latLng = e.detail.latLng;
      if (latLng) {
        onPickCoords({ lat: latLng.lat, lng: latLng.lng });
      }
    },
    [isPickingOnMap, onPickCoords]
  );

  if (!hasApiKey) {
    return (
      <PreviewFallbackGlobe
        locations={locations}
        selectedLocationId={selectedId}
        onSelectLocation={onSelectLocation}
        mapStyle={mapStyle}
        isPickingOnMap={isPickingOnMap}
        pickedCoords={pickedCoords}
        onPickCoords={onPickCoords}
      />
    );
  }

  return (
    <GoogleMap
      defaultCenter={GLOBE_CENTER}
      defaultZoom={GLOBE_ZOOM}
      minZoom={2}
      maxZoom={20}
      mapTypeId={mapStyle}
      disableDefaultUI={true}
      gestureHandling="greedy"
      clickableIcons={false}
      onClick={handleMapClick}
      restriction={{
        latLngBounds: { north: 85, south: -85, west: -180, east: 180 },
        strictBounds: false,
      }}
      className="w-full h-full"
    >
      <ClusteredMarkers
        locations={locations}
        selectedLocationId={selectedId}
        onSelectLocation={onSelectLocation}
        flyToRequest={flyToRequest}
        panToCoordsRequest={panToCoordsRequest}
        resetNonce={resetNonce}
        zoomDeltaRequest={zoomDeltaRequest}
        isPickingOnMap={isPickingOnMap}
        pickedCoords={pickedCoords}
        onPickCoords={onPickCoords}
      />
    </GoogleMap>
  );
});
