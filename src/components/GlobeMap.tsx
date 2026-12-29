import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { Map as GoogleMap, useMap, type MapMouseEvent } from '@vis.gl/react-google-maps';
import { MarkerClusterer, SuperClusterAlgorithm } from '@googlemaps/markerclusterer';
import type { ScoutRoutePlan } from '../services/scoutChatService';
import type { ActiveTour, FilmingLocation, MapStyleMode, MediaType } from '../types/location';
import { haversineDistanceKm } from '../utils/geoUtils';
import { getMediaPinStyle, normalizeMediaType, type MediaGlyphKind } from '../utils/mediaPinStyle';

export const GLOBE_CENTER = { lat: 22, lng: 10 };
export const GLOBE_ZOOM = 2.4;
const VIEWPORT_CULL_MIN_ZOOM = 6;

const CINEMA_DARK_MAP_STYLES: google.maps.MapTypeStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#0c1018' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#94a3b8' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#09090b' }] },
  {
    featureType: 'administrative',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#27272a' }],
  },
  {
    featureType: 'administrative.country',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#cbd5e1' }],
  },
  {
    featureType: 'administrative.locality',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#e4e4e7' }],
  },
  {
    featureType: 'landscape',
    elementType: 'geometry',
    stylers: [{ color: '#111622' }],
  },
  {
    featureType: 'poi',
    elementType: 'labels',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'geometry',
    stylers: [{ color: '#101d1b' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry',
    stylers: [{ color: '#1e293b' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry',
    stylers: [{ color: '#273449' }],
  },
  {
    featureType: 'road',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#64748b' }],
  },
  {
    featureType: 'transit',
    elementType: 'geometry',
    stylers: [{ color: '#172030' }],
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#05080f' }],
  },
  {
    featureType: 'water',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#475569' }],
  },
];

type PinBadgeStatus = 'none' | 'visited' | 'gps' | 'bucket';
type CompareModeColor = 'none' | 'both' | 'friend' | 'you' | 'dimmed';

interface GlobeMapProps {
  hasApiKey: boolean;
  locations: FilmingLocation[];
  selectedLocation: FilmingLocation | null;
  onSelectLocation: (location: FilmingLocation) => void;
  onSelectCoLocated?: (locations: FilmingLocation[]) => void;
  onMapInteract?: () => void;
  mapStyle: MapStyleMode;
  flyToRequest: { location: FilmingLocation; nonce: number } | null;
  panToCoordsRequest: { lat: number; lng: number; zoom?: number; nonce: number } | null;
  resetNonce: number;
  zoomDeltaRequest: { delta: number; nonce: number } | null;
  isPickingOnMap: boolean;
  pickedCoords: { lat: number; lng: number } | null;
  onPickCoords: (coords: { lat: number; lng: number }) => void;
  visitedIds: string[];
  gpsVerifiedIds: string[];
  bucketListIds: string[];
  compareFriendVisitedIds: string[] | null;
  userLocation: { lat: number; lng: number } | null;
  activeTour: ActiveTour | null;
  scoutRoute?: ScoutRoutePlan | null;
}

const iconCache = new Map<string, google.maps.Icon>();
const markerMediaTypeMap = new WeakMap<object, MediaType>();
const markerLocationMap = new WeakMap<object, FilmingLocation>();
const CO_LOCATED_MAX_SPREAD_KM = 0.03;

function getLocationsSpreadKm(locs: FilmingLocation[]): number {
  if (locs.length <= 1) return 0;
  let minLat = locs[0].lat;
  let maxLat = locs[0].lat;
  let minLng = locs[0].lng;
  let maxLng = locs[0].lng;
  for (let i = 1; i < locs.length; i += 1) {
    const loc = locs[i];
    if (loc.lat < minLat) minLat = loc.lat;
    if (loc.lat > maxLat) maxLat = loc.lat;
    if (loc.lng < minLng) minLng = loc.lng;
    if (loc.lng > maxLng) maxLng = loc.lng;
  }
  return haversineDistanceKm({ lat: minLat, lng: minLng }, { lat: maxLat, lng: maxLng });
}

function findCoLocatedLocations(
  target: FilmingLocation,
  allVisible: FilmingLocation[]
): FilmingLocation[] {
  return allVisible.filter(
    (other) => !other.isHidden && haversineDistanceKm(target, other) <= CO_LOCATED_MAX_SPREAD_KM
  );
}

function getPinColors(
  rawMediaType: string | undefined,
  isSelected: boolean,
  compareMode: CompareModeColor
) {
  const style = getMediaPinStyle(rawMediaType);

  if (compareMode === 'both') {
    return { fill: isSelected ? '#15803D' : '#16A34A', inner: '#14532D', glyph: style.glyph };
  }
  if (compareMode === 'friend') {
    return { fill: isSelected ? '#1D4ED8' : '#2563EB', inner: '#1E3A8A', glyph: style.glyph };
  }
  if (compareMode === 'you') {
    return { fill: isSelected ? '#D97706' : '#F59E0B', inner: '#92400E', glyph: style.glyph };
  }
  if (compareMode === 'dimmed') {
    return { fill: '#52525B', inner: '#3F3F46', glyph: style.glyph };
  }

  return {
    fill: isSelected ? style.selectedFill : style.fill,
    inner: style.inner,
    glyph: style.glyph,
  };
}

function getCategoryGlyphSvg(glyph: MediaGlyphKind, color: string): string {
  switch (glyph) {
    case 'tv':
      // Crisp TV screen with antennas centered at (16, 16)
      return `
        <path d="M13.5 11.2L16 13.4l2.5-2.2" stroke="${color}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
        <rect x="11.2" y="13.4" width="9.6" height="6.6" rx="1.3" fill="${color}"/>
        <rect x="12.5" y="14.7" width="7" height="4" rx="0.5" fill="#FFFFFF"/>
      `;
    case 'sparkle':
      // Crisp 4-point anime sparkle/star centered at (16, 16)
      return `
        <path d="M16 10.6l1.35 3.85 3.85 1.35-3.85 1.35L16 21l-1.35-3.85-3.85-1.35 3.85-1.35z" fill="${color}"/>
      `;
    case 'gamepad':
      // Crisp gamepad silhouette with D-pad & buttons centered at (16, 16)
      return `
        <path d="M12.2 13.4h7.6c1.2 0 2.1.9 2.3 2.1l.4 2.2c.15.9-.5 1.6-1.3 1.6-.55 0-1-.3-1.3-.8l-.65-1h-6.5l-.65 1c-.3.5-.75.8-1.3.8-.8 0-1.45-.7-1.3-1.6l.4-2.2c.2-1.2 1.1-2.1 2.3-2.1z" fill="${color}"/>
        <path d="M12.3 15.6h2.2M13.4 14.5v2.2" stroke="#FFFFFF" stroke-width="1.15" stroke-linecap="round"/>
        <circle cx="18.3" cy="15.2" r="0.7" fill="#FFFFFF"/>
        <circle cx="19.5" cy="16.2" r="0.7" fill="#FFFFFF"/>
      `;
    case 'clapper':
    default:
      // Crisp film-clapper glyph centered at (16, 16)
      return `
        <rect x="11.4" y="14.4" width="9.2" height="5.6" rx="1" fill="${color}"/>
        <path d="M11.4 13.8l9.2-2 .35 1.7-9.2 2z" fill="${color}"/>
        <path d="M13 13.5l1.2 1.1M16 12.8l1.2 1.1M18.8 12.2l1.2 1.1" stroke="#FFFFFF" stroke-width="1.05" stroke-linecap="round"/>
      `;
  }
}

function getOrCreatePinIcon(
  rawMediaType: string | undefined,
  isSelected: boolean,
  badge: PinBadgeStatus,
  compareMode: CompareModeColor
): google.maps.Icon {
  const mediaType = normalizeMediaType(rawMediaType);
  const key = `${mediaType}:${isSelected ? 1 : 0}:${badge}:${compareMode}`;
  const cached = iconCache.get(key);
  if (cached) return cached;

  const { fill, inner, glyph } = getPinColors(mediaType, isSelected, compareMode);
  const scale = isSelected ? 1.22 : compareMode === 'dimmed' ? 0.85 : 1;
  const width = Math.round(34 * scale);
  const height = Math.round(46 * scale);

  const badgeSvg =
    badge === 'gps'
      ? `
        <circle cx="26" cy="8" r="7" fill="#F59E0B" stroke="#FFFFFF" stroke-width="1.6"/>
        <path d="M26 4.2l1.1 2.2 2.4.35-1.75 1.7.4 2.4-2.15-1.15-2.15 1.15.4-2.4-1.75-1.7 2.4-.35z" fill="#FFFFFF"/>
      `
      : badge === 'visited'
        ? `
          <circle cx="26" cy="8" r="6.5" fill="#16A34A" stroke="#FFFFFF" stroke-width="1.6"/>
          <path d="M23 8.2l2 2 4-4" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
        `
        : badge === 'bucket'
          ? `
            <circle cx="26" cy="8" r="6.5" fill="#F59E0B" stroke="#FFFFFF" stroke-width="1.6"/>
            <path d="M24 5h4v6l-2-1.3L24 11V5z" fill="#FFFFFF"/>
          `
          : '';

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 36 46">
      <path d="M16 4C8.82 4 3 9.82 3 17c0 10.2 13 26 13 26s13-15.8 13-26C29 9.82 23.18 4 16 4z"
            fill="${fill}" stroke="#FFFFFF" stroke-width="2.1"/>
      <circle cx="16" cy="16" r="6.8" fill="#FFFFFF"/>
      ${getCategoryGlyphSvg(glyph, inner)}
      ${compareMode === 'none' ? badgeSvg : ''}
    </svg>
  `.trim();

  const icon: google.maps.Icon = {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new google.maps.Size(width, height),
    anchor: new google.maps.Point(Math.round((16 / 36) * width), height - 2),
  };

  iconCache.set(key, icon);
  return icon;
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

function createUserLocationIcon(): google.maps.Icon {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44">
      <circle cx="22" cy="22" r="18" fill="#3B82F6" fill-opacity="0.22">
        <animate attributeName="r" values="10;20;10" dur="1.8s" repeatCount="indefinite" />
        <animate attributeName="fill-opacity" values="0.35;0.05;0.35" dur="1.8s" repeatCount="indefinite" />
      </circle>
      <circle cx="22" cy="22" r="8" fill="#2563EB" stroke="#FFFFFF" stroke-width="3"/>
    </svg>
  `.trim();

  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new google.maps.Size(44, 44),
    anchor: new google.maps.Point(22, 22),
  };
}

function createTourStopIcon(stopNumber: number, isSelected: boolean): google.maps.Icon {
  const bg = isSelected ? '#F59E0B' : '#2563EB';
  const textColor = isSelected ? '#09090B' : '#FFFFFF';
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="14" fill="${bg}" stroke="#FFFFFF" stroke-width="2.5"/>
      <text x="16" y="21" text-anchor="middle" fill="${textColor}" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="800">${stopNumber}</text>
    </svg>
  `.trim();

  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new google.maps.Size(32, 32),
    anchor: new google.maps.Point(16, 16),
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
  onSelectCoLocated?: (locations: FilmingLocation[]) => void;
  onMapInteract?: () => void;
  mapStyle: MapStyleMode;
  flyToRequest: { location: FilmingLocation; nonce: number } | null;
  panToCoordsRequest: { lat: number; lng: number; zoom?: number; nonce: number } | null;
  resetNonce: number;
  zoomDeltaRequest: { delta: number; nonce: number } | null;
  isPickingOnMap: boolean;
  pickedCoords: { lat: number; lng: number } | null;
  onPickCoords: (coords: { lat: number; lng: number }) => void;
  visitedIds: string[];
  gpsVerifiedIds: string[];
  bucketListIds: string[];
  compareFriendVisitedIds: string[] | null;
  userLocation: { lat: number; lng: number } | null;
  activeTour: ActiveTour | null;
  scoutRoute?: ScoutRoutePlan | null;
}

const ClusteredMarkers = memo(function ClusteredMarkers({
  locations,
  selectedLocationId,
  onSelectLocation,
  onSelectCoLocated,
  onMapInteract,
  mapStyle,
  flyToRequest,
  panToCoordsRequest,
  resetNonce,
  zoomDeltaRequest,
  isPickingOnMap,
  pickedCoords,
  onPickCoords,
  visitedIds,
  gpsVerifiedIds,
  bucketListIds,
  compareFriendVisitedIds,
  userLocation,
  activeTour,
  scoutRoute,
}: ClusteredMarkersProps) {
  const map = useMap();
  const clustererRef = useRef<MarkerClusterer | null>(null);
  const markerPoolRef = useRef<Map<string, google.maps.Marker>>(new Map());
  const markerMetaRef = useRef<Map<string, { loc: FilmingLocation; iconKey: string }>>(new Map());
  const pickerMarkerRef = useRef<google.maps.Marker | null>(null);
  const userMarkerRef = useRef<google.maps.Marker | null>(null);
  const tourPolylineRef = useRef<google.maps.Polyline | null>(null);
  const tourMarkersRef = useRef<google.maps.Marker[]>([]);
  const scoutPolylineRef = useRef<google.maps.Polyline | null>(null);
  const scoutMarkersRef = useRef<google.maps.Marker[]>([]);
  const renderedSignatureRef = useRef<string>('');

  const locationsRef = useRef(locations);
  locationsRef.current = locations;

  const selectedIdRef = useRef(selectedLocationId);
  selectedIdRef.current = selectedLocationId;

  const visitedSet = useMemo(() => new Set(visitedIds), [visitedIds]);
  const gpsSet = useMemo(() => new Set(gpsVerifiedIds), [gpsVerifiedIds]);
  const bucketSet = useMemo(() => new Set(bucketListIds), [bucketListIds]);
  const friendVisitedSet = useMemo(
    () => (compareFriendVisitedIds ? new Set(compareFriendVisitedIds) : null),
    [compareFriendVisitedIds]
  );

  const visitedSetRef = useRef(visitedSet);
  visitedSetRef.current = visitedSet;
  const gpsSetRef = useRef(gpsSet);
  gpsSetRef.current = gpsSet;
  const bucketSetRef = useRef(bucketSet);
  bucketSetRef.current = bucketSet;
  const friendSetRef = useRef(friendVisitedSet);
  friendSetRef.current = friendVisitedSet;

  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;

  const onSelectCoLocatedRef = useRef(onSelectCoLocated);
  onSelectCoLocatedRef.current = onSelectCoLocated;

  const onMapInteractRef = useRef(onMapInteract);
  onMapInteractRef.current = onMapInteract;

  const lastPinClickAtRef = useRef<number>(0);
  const touchCollapseTimerRef = useRef<number | null>(null);
  const touchStartPtRef = useRef<{ x: number; y: number } | null>(null);
  const userInteractedDuringFlyRef = useRef<boolean>(false);

  const onPickCoordsRef = useRef(onPickCoords);
  onPickCoordsRef.current = onPickCoords;

  // Instant collapse to peek on mobile when the user touches, drags, or clicks the map
  useEffect(() => {
    if (!map) return;
    const mapDiv = map.getDiv();

    const triggerCollapse = () => {
      if (touchCollapseTimerRef.current !== null) {
        window.clearTimeout(touchCollapseTimerRef.current);
        touchCollapseTimerRef.current = null;
      }
      userInteractedDuringFlyRef.current = true;
      onMapInteractRef.current?.();
    };

    const dragListener = map.addListener('dragstart', triggerCollapse);
    const clickListener = map.addListener('click', () => {
      if (Date.now() - lastPinClickAtRef.current < 260) return;
      triggerCollapse();
    });

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        triggerCollapse();
        return;
      }
      const t = e.touches[0];
      if (!t) return;
      touchStartPtRef.current = { x: t.clientX, y: t.clientY };

      if (touchCollapseTimerRef.current !== null) {
        window.clearTimeout(touchCollapseTimerRef.current);
      }
      // Short debounce only so tapping another pin does not flash-collapse before marker.click fires
      touchCollapseTimerRef.current = window.setTimeout(() => {
        touchCollapseTimerRef.current = null;
        if (Date.now() - lastPinClickAtRef.current < 260) return;
        triggerCollapse();
      }, 120);
    };

    const handleTouchMove = (e: TouchEvent) => {
      const start = touchStartPtRef.current;
      const t = e.touches[0];
      if (!start || !t) return;
      if (Math.hypot(t.clientX - start.x, t.clientY - start.y) >= 4) {
        touchStartPtRef.current = null;
        triggerCollapse();
      }
    };

    const handleTouchEnd = () => {
      touchStartPtRef.current = null;
    };

    mapDiv.addEventListener('touchstart', handleTouchStart, { passive: true });
    mapDiv.addEventListener('touchmove', handleTouchMove, { passive: true });
    mapDiv.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      google.maps.event.removeListener(dragListener);
      google.maps.event.removeListener(clickListener);
      if (touchCollapseTimerRef.current !== null) {
        window.clearTimeout(touchCollapseTimerRef.current);
      }
      mapDiv.removeEventListener('touchstart', handleTouchStart);
      mapDiv.removeEventListener('touchmove', handleTouchMove);
      mapDiv.removeEventListener('touchend', handleTouchEnd);
    };
  }, [map]);

  // Apply Cinema Dark vs Classic Atlas map style cleanly
  useEffect(() => {
    if (!map) return;
    if (mapStyle === 'cinema-dark') {
      map.setMapTypeId('roadmap');
      map.setOptions({ styles: CINEMA_DARK_MAP_STYLES });
    } else {
      map.setMapTypeId('hybrid');
      map.setOptions({ styles: null });
    }
  }, [map, mapStyle]);

  const getVisualStateForId = useCallback(
    (id: string): { badge: PinBadgeStatus; compare: CompareModeColor } => {
      const fSet = friendSetRef.current;
      if (fSet) {
        const you = visitedSetRef.current.has(id);
        const friend = fSet.has(id);
        const compare: CompareModeColor =
          you && friend ? 'both' : friend ? 'friend' : you ? 'you' : 'dimmed';
        return { badge: 'none', compare };
      }

      const badge: PinBadgeStatus = gpsSetRef.current.has(id)
        ? 'gps'
        : visitedSetRef.current.has(id)
          ? 'visited'
          : bucketSetRef.current.has(id)
            ? 'bucket'
            : 'none';
      return { badge, compare: 'none' };
    },
    []
  );

  useEffect(() => {
    if (!map) return;

    const clusterer = new MarkerClusterer({
      map,
      algorithm: new SuperClusterAlgorithm({
        maxZoom: 15,
        radius: 65,
      }),
      onClusterClick: (_event, cluster, mapInstance) => {
        const clusterLocs: FilmingLocation[] = [];
        for (const marker of cluster.markers ?? []) {
          const loc = markerLocationMap.get(marker);
          if (loc && !loc.isHidden) {
            clusterLocs.push(loc);
          }
        }

        const currentZoom = mapInstance.getZoom() ?? GLOBE_ZOOM;
        const spreadKm = getLocationsSpreadKm(clusterLocs);
        const shouldOpenPicker =
          clusterLocs.length >= 2 &&
          (spreadKm <= CO_LOCATED_MAX_SPREAD_KM || currentZoom >= 17) &&
          Boolean(onSelectCoLocatedRef.current);

        if (shouldOpenPicker && onSelectCoLocatedRef.current) {
          if (touchCollapseTimerRef.current !== null) {
            window.clearTimeout(touchCollapseTimerRef.current);
            touchCollapseTimerRef.current = null;
          }
          lastPinClickAtRef.current = Date.now();
          userInteractedDuringFlyRef.current = false;

          if (cluster.position) {
            mapInstance.panTo(cluster.position);
            if (typeof window !== 'undefined' && window.innerWidth < 768) {
              window.setTimeout(() => {
                if (!userInteractedDuringFlyRef.current) {
                  mapInstance.panBy(0, Math.round(window.innerHeight * 0.22));
                }
              }, 80);
            }
          }

          onSelectCoLocatedRef.current(clusterLocs);
          return;
        }

        if (cluster.bounds) {
          mapInstance.fitBounds(cluster.bounds, 64);
        } else if (cluster.position) {
          mapInstance.panTo(cluster.position);
          mapInstance.setZoom(Math.min(18, currentZoom + 2));
        }
      },
      renderer: {
        render: ({ count, position, markers }) => {
          const size = count >= 100 ? 48 : count >= 10 ? 42 : 36;
          const fontSize = count >= 100 ? 13 : 14;

          let clusterColor = '#E11D48';
          const clusterLocs: FilmingLocation[] = [];
          const categorySet = new Set<MediaType>();

          if (markers && markers.length > 0) {
            for (const m of markers) {
              const t = markerMediaTypeMap.get(m);
              if (t) categorySet.add(t);
              const loc = markerLocationMap.get(m);
              if (loc) clusterLocs.push(loc);
            }
            const firstType = markerMediaTypeMap.get(markers[0]);
            if (firstType && categorySet.size === 1) {
              clusterColor = getMediaPinStyle(firstType).fill;
            }
          }

          const isCoLocated =
            clusterLocs.length >= 2 && getLocationsSpreadKm(clusterLocs) <= CO_LOCATED_MAX_SPREAD_KM;
          const isMixedCategories = categorySet.size >= 2;

          // Build subtle segmented ring arcs when mixed categories share a cluster
          let ringSegmentsSvg = '';
          if (isMixedCategories) {
            const types = [...categorySet];
            const r = 20;
            const circumference = 2 * Math.PI * r;
            const segLen = circumference / types.length;
            ringSegmentsSvg = types
              .map((cat, idx) => {
                const segColor = getMediaPinStyle(cat).fill;
                const offset = -idx * segLen;
                return `<circle cx="22" cy="22" r="${r}" fill="none" stroke="${segColor}" stroke-width="3.6" stroke-dasharray="${segLen.toFixed(2)} ${(circumference - segLen).toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"/>`;
              })
              .join('');
          }

          const stackedLayerSvg = isCoLocated
            ? `<circle cx="25" cy="25" r="18" fill="rgba(255,255,255,0.22)" stroke="rgba(255,255,255,0.55)" stroke-width="1.5"/>`
            : '';

          const svg = `
            <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 46 46">
              ${stackedLayerSvg}
              <circle cx="22" cy="22" r="20" fill="${isMixedCategories ? '#18181B' : clusterColor}" fill-opacity="0.95" stroke="#FFFFFF" stroke-width="${isMixedCategories ? '1.5' : '3'}"/>
              ${ringSegmentsSvg}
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
            optimized: false,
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
      markerMetaRef.current.clear();
      if (pickerMarkerRef.current) {
        google.maps.event.clearInstanceListeners(pickerMarkerRef.current);
        pickerMarkerRef.current.setMap(null);
        pickerMarkerRef.current = null;
      }
      if (userMarkerRef.current) {
        userMarkerRef.current.setMap(null);
        userMarkerRef.current = null;
      }
      if (tourPolylineRef.current) {
        tourPolylineRef.current.setMap(null);
        tourPolylineRef.current = null;
      }
      tourMarkersRef.current.forEach((m) => {
        google.maps.event.clearInstanceListeners(m);
        m.setMap(null);
      });
      tourMarkersRef.current = [];
      if (scoutPolylineRef.current) {
        scoutPolylineRef.current.setMap(null);
        scoutPolylineRef.current = null;
      }
      scoutMarkersRef.current.forEach((m) => {
        google.maps.event.clearInstanceListeners(m);
        m.setMap(null);
      });
      scoutMarkersRef.current = [];
      renderedSignatureRef.current = '';
    };
  }, [map]);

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
      const metaMap = markerMetaRef.current;
      const activeId = selectedIdRef.current;

      const visibleMarkers: google.maps.Marker[] = [];

      for (const loc of visibleLocations) {
        const mediaType = normalizeMediaType(loc.mediaType);
        const isSelected = loc.id === activeId;
        const { badge, compare } = getVisualStateForId(loc.id);
        const desiredKey = `${mediaType}:${isSelected ? 1 : 0}:${badge}:${compare}`;

        let marker = pool.get(loc.id);
        if (!marker) {
          marker = new google.maps.Marker({
            position: { lat: loc.lat, lng: loc.lng },
            title: `${loc.movieTitle} — ${loc.realSpot}`,
            icon: getOrCreatePinIcon(mediaType, isSelected, badge, compare),
            zIndex: isSelected ? 999 : compare !== 'none' && compare !== 'dimmed' ? 500 : 10,
            optimized: false,
          });
          marker.addListener('click', () => {
            if (touchCollapseTimerRef.current !== null) {
              window.clearTimeout(touchCollapseTimerRef.current);
              touchCollapseTimerRef.current = null;
            }
            lastPinClickAtRef.current = Date.now();
            const currentMeta = markerMetaRef.current.get(loc.id)?.loc ?? loc;
            const coLocated = findCoLocatedLocations(currentMeta, locationsRef.current);
            if (coLocated.length >= 2 && onSelectCoLocatedRef.current) {
              userInteractedDuringFlyRef.current = false;
              map.panTo({ lat: currentMeta.lat, lng: currentMeta.lng });
              if (typeof window !== 'undefined' && window.innerWidth < 768) {
                window.setTimeout(() => {
                  if (!userInteractedDuringFlyRef.current) {
                    map.panBy(0, Math.round(window.innerHeight * 0.22));
                  }
                }, 80);
              }
              onSelectCoLocatedRef.current(coLocated);
              return;
            }
            onSelectRef.current(currentMeta);
          });
          markerMediaTypeMap.set(marker, mediaType);
          markerLocationMap.set(marker, loc);
          pool.set(loc.id, marker);
          metaMap.set(loc.id, { loc, iconKey: desiredKey });
        } else {
          markerMediaTypeMap.set(marker, mediaType);
          markerLocationMap.set(marker, loc);
          const prevMeta = metaMap.get(loc.id);
          if (prevMeta?.iconKey !== desiredKey) {
            marker.setIcon(getOrCreatePinIcon(mediaType, isSelected, badge, compare));
            marker.setZIndex(
              isSelected ? 999 : compare !== 'none' && compare !== 'dimmed' ? 500 : 10
            );
            metaMap.set(loc.id, { loc, iconKey: desiredKey });
          }
        }
        visibleMarkers.push(marker);
      }

      clusterer.clearMarkers();
      clusterer.addMarkers(visibleMarkers);
    },
    [map, getVisualStateForId]
  );

  useEffect(() => {
    syncClusteredMarkers(true);
  }, [locations, syncClusteredMarkers]);

  useEffect(() => {
    if (!map) return;
    const listener = map.addListener('idle', () => {
      syncClusteredMarkers(false);
    });
    return () => {
      google.maps.event.removeListener(listener);
    };
  }, [map, syncClusteredMarkers]);

  useEffect(() => {
    const pool = markerPoolRef.current;
    const metaMap = markerMetaRef.current;

    pool.forEach((marker, id) => {
      const meta = metaMap.get(id);
      if (!meta) return;
      const mediaType = normalizeMediaType(meta.loc.mediaType);
      const isSelected = id === selectedLocationId;
      const { badge, compare } = getVisualStateForId(id);
      const desiredKey = `${mediaType}:${isSelected ? 1 : 0}:${badge}:${compare}`;
      if (meta.iconKey !== desiredKey) {
        marker.setIcon(getOrCreatePinIcon(mediaType, isSelected, badge, compare));
        marker.setZIndex(
          isSelected ? 999 : compare !== 'none' && compare !== 'dimmed' ? 500 : 10
        );
        metaMap.set(id, { loc: meta.loc, iconKey: desiredKey });
      }
    });
  }, [selectedLocationId, visitedSet, gpsSet, bucketSet, friendVisitedSet, getVisualStateForId]);

  useEffect(() => {
    if (!map) return;

    if (userLocation) {
      if (!userMarkerRef.current) {
        userMarkerRef.current = new google.maps.Marker({
          map,
          position: userLocation,
          icon: createUserLocationIcon(),
          title: 'Your current location',
          zIndex: 1800,
          clickable: false,
        });
      } else {
        userMarkerRef.current.setMap(map);
        userMarkerRef.current.setPosition(userLocation);
      }
    } else if (userMarkerRef.current) {
      userMarkerRef.current.setMap(null);
    }
  }, [map, userLocation]);

  useEffect(() => {
    if (!map) return;

    if (tourPolylineRef.current) {
      tourPolylineRef.current.setMap(null);
      tourPolylineRef.current = null;
    }
    tourMarkersRef.current.forEach((m) => {
      google.maps.event.clearInstanceListeners(m);
      m.setMap(null);
    });
    tourMarkersRef.current = [];

    if (!activeTour || activeTour.stops.length === 0) return;

    const path = activeTour.stops.map((s) => ({ lat: s.lat, lng: s.lng }));

    const lineSymbol: google.maps.Symbol = {
      path: 'M 0,-1 0,1',
      strokeOpacity: 1,
      strokeColor: '#3B82F6',
      scale: 3.5,
    };

    tourPolylineRef.current = new google.maps.Polyline({
      map,
      path,
      strokeOpacity: 0,
      icons: [{ icon: lineSymbol, offset: '0', repeat: '15px' }],
      zIndex: 1500,
    });

    const stopMarkers = activeTour.stops.map((stop, idx) => {
      const m = new google.maps.Marker({
        map,
        position: { lat: stop.lat, lng: stop.lng },
        icon: createTourStopIcon(idx + 1, stop.id === selectedLocationId),
        title: `Stop ${idx + 1}: ${stop.realSpot} (${stop.movieTitle})`,
        zIndex: 1950,
      });
      m.addListener('click', () => {
        if (touchCollapseTimerRef.current !== null) {
          window.clearTimeout(touchCollapseTimerRef.current);
          touchCollapseTimerRef.current = null;
        }
        lastPinClickAtRef.current = Date.now();
        onSelectRef.current(stop);
      });
      return m;
    });

    tourMarkersRef.current = stopMarkers;

    if (activeTour.stops.length >= 2) {
      const bounds = new google.maps.LatLngBounds();
      activeTour.stops.forEach((s) => bounds.extend({ lat: s.lat, lng: s.lng }));
      map.fitBounds(bounds, { top: 90, right: 70, bottom: 130, left: 70 });
    } else {
      map.panTo(path[0]);
      map.setZoom(15);
    }
  }, [map, activeTour?.id, activeTour?.stops]);

  useEffect(() => {
    if (!activeTour || tourMarkersRef.current.length === 0) return;
    activeTour.stops.forEach((stop, idx) => {
      const m = tourMarkersRef.current[idx];
      if (m) {
        m.setIcon(createTourStopIcon(idx + 1, stop.id === selectedLocationId));
      }
    });
  }, [activeTour, selectedLocationId]);

  useEffect(() => {
    if (!map) return;

    if (scoutPolylineRef.current) {
      scoutPolylineRef.current.setMap(null);
      scoutPolylineRef.current = null;
    }
    scoutMarkersRef.current.forEach((m) => {
      google.maps.event.clearInstanceListeners(m);
      m.setMap(null);
    });
    scoutMarkersRef.current = [];

    if (!scoutRoute || scoutRoute.orderedStops.length === 0) return;

    const path = [
      { lat: scoutRoute.origin.lat, lng: scoutRoute.origin.lng },
      ...scoutRoute.orderedStops.map((s) => ({ lat: s.lat, lng: s.lng })),
    ];

    const lineSymbol: google.maps.Symbol = {
      path: 'M 0,-1 0,1',
      strokeOpacity: 1,
      strokeColor: '#F59E0B',
      scale: 3.5,
    };

    scoutPolylineRef.current = new google.maps.Polyline({
      map,
      path,
      strokeOpacity: 0,
      icons: [{ icon: lineSymbol, offset: '0', repeat: '15px' }],
      zIndex: 1520,
    });

    const createScoutIcon = (label: string, isOrigin = false) => {
      const bg = isOrigin ? '#18181B' : '#F59E0B';
      const fg = isOrigin ? '#FFFFFF' : '#09090B';
      const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
          <circle cx="16" cy="16" r="14" fill="${bg}" stroke="#FFFFFF" stroke-width="2.5"/>
          <text x="16" y="21" text-anchor="middle" fill="${fg}" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="800">${label}</text>
        </svg>
      `.trim();
      return {
        url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
        scaledSize: new google.maps.Size(32, 32),
        anchor: new google.maps.Point(16, 16),
      };
    };

    const markers: google.maps.Marker[] = [];
    markers.push(
      new google.maps.Marker({
        map,
        position: { lat: scoutRoute.origin.lat, lng: scoutRoute.origin.lng },
        icon: createScoutIcon('S', true),
        title: `Start: ${scoutRoute.origin.label}`,
        zIndex: 1940,
      })
    );

    scoutRoute.orderedStops.forEach((stop, idx) => {
      const m = new google.maps.Marker({
        map,
        position: { lat: stop.lat, lng: stop.lng },
        icon: createScoutIcon(String(idx + 1), false),
        title: `Stop ${idx + 1}: ${stop.title} (${stop.realSpot})`,
        zIndex: 1960,
      });
      m.addListener('click', () => {
        const match = locationsRef.current.find((l) => l.id === stop.location_id);
        if (match) {
          if (touchCollapseTimerRef.current !== null) {
            window.clearTimeout(touchCollapseTimerRef.current);
            touchCollapseTimerRef.current = null;
          }
          lastPinClickAtRef.current = Date.now();
          onSelectRef.current(match);
        }
      });
      markers.push(m);
    });

    scoutMarkersRef.current = markers;

    if (path.length >= 2) {
      const bounds = new google.maps.LatLngBounds();
      path.forEach((p) => bounds.extend(p));
      map.fitBounds(bounds, { top: 90, right: 70, bottom: 130, left: 70 });
    } else {
      map.panTo(path[0]);
      map.setZoom(15);
    }
  }, [map, scoutRoute]);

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

  useEffect(() => {
    if (!map || !flyToRequest) return;
    let cancelled = false;
    let offsetApplied = false;
    userInteractedDuringFlyRef.current = false;

    const { lat, lng } = flyToRequest.location;
    const isMobileViewport = () =>
      typeof window !== 'undefined' && window.innerWidth < 768;

    const applyMobileHalfSheetOffset = () => {
      if (offsetApplied || cancelled || userInteractedDuringFlyRef.current) return;
      if (!isMobileViewport()) return;
      offsetApplied = true;
      map.panBy(0, Math.round(window.innerHeight * 0.22));
    };

    map.panTo({ lat, lng });

    const currentZoom = map.getZoom() ?? GLOBE_ZOOM;
    if (currentZoom < 14) {
      let idleListener: google.maps.MapsEventListener | null = null;
      let fallbackTimer: number | null = null;

      const timer = window.setTimeout(() => {
        if (cancelled || userInteractedDuringFlyRef.current) return;
        map.setCenter({ lat, lng });
        map.setZoom(16);

        if (isMobileViewport()) {
          idleListener = google.maps.event.addListenerOnce(map, 'idle', () => {
            applyMobileHalfSheetOffset();
          });
          fallbackTimer = window.setTimeout(applyMobileHalfSheetOffset, 320);
        }
      }, 240);

      return () => {
        cancelled = true;
        window.clearTimeout(timer);
        if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
        if (idleListener) google.maps.event.removeListener(idleListener);
      };
    } else if (isMobileViewport()) {
      const idleListener = google.maps.event.addListenerOnce(map, 'idle', () => {
        applyMobileHalfSheetOffset();
      });
      const fallbackTimer = window.setTimeout(() => {
        google.maps.event.removeListener(idleListener);
        applyMobileHalfSheetOffset();
      }, 260);

      return () => {
        cancelled = true;
        window.clearTimeout(fallbackTimer);
        google.maps.event.removeListener(idleListener);
      };
    }
  }, [map, flyToRequest]);

  useEffect(() => {
    if (!map || !panToCoordsRequest) return;
    map.panTo({ lat: panToCoordsRequest.lat, lng: panToCoordsRequest.lng });
    if (panToCoordsRequest.zoom !== undefined) {
      map.setZoom(panToCoordsRequest.zoom);
    }
  }, [map, panToCoordsRequest]);

  useEffect(() => {
    if (!map || resetNonce === 0) return;
    map.setZoom(GLOBE_ZOOM);
    map.panTo(GLOBE_CENTER);
  }, [map, resetNonce]);

  useEffect(() => {
    if (!map || !zoomDeltaRequest) return;
    const current = map.getZoom() ?? GLOBE_ZOOM;
    const next = Math.min(20, Math.max(2, current + zoomDeltaRequest.delta));
    map.setZoom(next);
  }, [map, zoomDeltaRequest]);

  return null;
});

const PreviewFallbackGlobe = memo(function PreviewFallbackGlobe({
  locations,
  selectedLocationId,
  onSelectLocation,
  onMapInteract,
  mapStyle,
  isPickingOnMap,
  pickedCoords,
  onPickCoords,
  visitedIds,
  gpsVerifiedIds,
  bucketListIds,
  compareFriendVisitedIds,
  userLocation,
  activeTour,
}: {
  locations: FilmingLocation[];
  selectedLocationId: string | null;
  onSelectLocation: (loc: FilmingLocation) => void;
  onMapInteract?: () => void;
  mapStyle: MapStyleMode;
  isPickingOnMap: boolean;
  pickedCoords: { lat: number; lng: number } | null;
  onPickCoords: (coords: { lat: number; lng: number }) => void;
  visitedIds: string[];
  gpsVerifiedIds: string[];
  bucketListIds: string[];
  compareFriendVisitedIds: string[] | null;
  userLocation: { lat: number; lng: number } | null;
  activeTour: ActiveTour | null;
  scoutRoute?: ScoutRoutePlan | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const visitedSet = useMemo(() => new Set(visitedIds), [visitedIds]);
  const gpsSet = useMemo(() => new Set(gpsVerifiedIds), [gpsVerifiedIds]);
  const bucketSet = useMemo(() => new Set(bucketListIds), [bucketListIds]);
  const friendSet = useMemo(
    () => (compareFriendVisitedIds ? new Set(compareFriendVisitedIds) : null),
    [compareFriendVisitedIds]
  );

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
      onTouchStart={() => {
        if (!isPickingOnMap) onMapInteract?.();
      }}
      className={`relative w-full h-full overflow-hidden transition-colors duration-500 ${
        isPickingOnMap ? 'cursor-crosshair' : ''
      } ${
        mapStyle === 'cinema-dark'
          ? 'bg-[radial-gradient(circle_at_50%_45%,#18181b_0%,#09090b_60%,#030305_100%)]'
          : 'bg-[radial-gradient(circle_at_50%_45%,#132a4a_0%,#091324_55%,#04070f_100%)]'
      }`}
    >
      <svg
        className="absolute inset-0 w-full h-full pointer-events-none opacity-20"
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
            stroke={mapStyle === 'cinema-dark' ? '#f59e0b' : '#60a5fa'}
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
            stroke={mapStyle === 'cinema-dark' ? '#f59e0b' : '#60a5fa'}
            strokeWidth={x === 500 ? '1.2' : '0.6'}
            strokeDasharray={x === 500 ? undefined : '4 4'}
          />
        ))}
        {activeTour && activeTour.stops.length >= 2 && (
          <polyline
            fill="none"
            stroke="#3B82F6"
            strokeWidth="2.5"
            strokeDasharray="6 6"
            points={activeTour.stops
              .map((s) => `${((s.lng + 180) / 360) * 1000},${((90 - s.lat) / 180) * 500}`)
              .join(' ')}
          />
        )}
      </svg>

      {clusteredCells.map((cell) => {
        const leftPct = ((cell.lng + 180) / 360) * 100;
        const topPct = ((90 - cell.lat) / 180) * 100;
        const isSelected = cell.primary.id === selectedLocationId;
        const mediaType = normalizeMediaType(cell.primary.mediaType);

        let compare: CompareModeColor = 'none';
        if (friendSet) {
          const you = visitedSet.has(cell.primary.id);
          const friend = friendSet.has(cell.primary.id);
          compare = you && friend ? 'both' : friend ? 'friend' : you ? 'you' : 'dimmed';
        }

        const { fill } = getPinColors(mediaType, isSelected, compare);
        const isGps = gpsSet.has(cell.primary.id);
        const isVisited = visitedSet.has(cell.primary.id);
        const isBucket = bucketSet.has(cell.primary.id);

        return (
          <button
            key={cell.key}
            type="button"
            onTouchStart={(e) => e.stopPropagation()}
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
              <span
                style={{ backgroundColor: fill }}
                className="w-7 h-7 rounded-full text-white text-[11px] font-bold border-2 border-white shadow-md flex items-center justify-center"
              >
                {cell.count}
              </span>
            ) : (
              <div className="relative">
                <svg width="22" height="30" viewBox="0 0 32 44" className="drop-shadow-md">
                  <path
                    d="M16 2C8.82 2 3 7.82 3 15c0 10.2 13 26 13 26s13-15.8 13-26C29 7.82 23.18 2 16 2z"
                    fill={fill}
                    stroke="#FFFFFF"
                    strokeWidth="2.2"
                  />
                  <circle cx="16" cy="14.5" r="5" fill="#FFFFFF" />
                </svg>
                {compare === 'none' && isGps && (
                  <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-400 border border-white" />
                )}
                {compare === 'none' && !isGps && isVisited && (
                  <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-600 border border-white" />
                )}
                {compare === 'none' && !isVisited && isBucket && (
                  <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-500 border border-white" />
                )}
              </div>
            )}
          </button>
        );
      })}

      {activeTour?.stops.map((stop, idx) => (
        <button
          key={`tour-${stop.id}`}
          type="button"
          onClick={() => onSelectLocation(stop)}
          style={{
            left: `${((stop.lng + 180) / 360) * 100}%`,
            top: `${((90 - stop.lat) / 180) * 100}%`,
          }}
          className="absolute -translate-x-1/2 -translate-y-1/2 z-30 w-6 h-6 rounded-full bg-blue-600 text-white text-[11px] font-bold border-2 border-white shadow-md flex items-center justify-center cursor-pointer"
        >
          {idx + 1}
        </button>
      ))}

      {userLocation && (
        <div
          style={{
            left: `${((userLocation.lng + 180) / 360) * 100}%`,
            top: `${((90 - userLocation.lat) / 180) * 100}%`,
          }}
          className="absolute -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none"
        >
          <span className="block w-6 h-6 rounded-full bg-blue-500/35 animate-ping absolute inset-0" />
          <span className="relative block w-4 h-4 rounded-full bg-blue-600 border-2 border-white shadow-md" />
        </div>
      )}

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
  onSelectCoLocated,
  onMapInteract,
  mapStyle,
  flyToRequest,
  panToCoordsRequest,
  resetNonce,
  zoomDeltaRequest,
  isPickingOnMap,
  pickedCoords,
  onPickCoords,
  visitedIds,
  gpsVerifiedIds,
  bucketListIds,
  compareFriendVisitedIds,
  userLocation,
  activeTour,
  scoutRoute,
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
        onMapInteract={onMapInteract}
        mapStyle={mapStyle}
        isPickingOnMap={isPickingOnMap}
        pickedCoords={pickedCoords}
        onPickCoords={onPickCoords}
        visitedIds={visitedIds}
        gpsVerifiedIds={gpsVerifiedIds}
        bucketListIds={bucketListIds}
        compareFriendVisitedIds={compareFriendVisitedIds}
        userLocation={userLocation}
        activeTour={activeTour}
        scoutRoute={scoutRoute}
      />
    );
  }

  return (
    <GoogleMap
      defaultCenter={GLOBE_CENTER}
      defaultZoom={GLOBE_ZOOM}
      minZoom={2}
      maxZoom={20}
      mapTypeId="roadmap"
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
        onSelectCoLocated={onSelectCoLocated}
        onMapInteract={onMapInteract}
        mapStyle={mapStyle}
        flyToRequest={flyToRequest}
        panToCoordsRequest={panToCoordsRequest}
        resetNonce={resetNonce}
        zoomDeltaRequest={zoomDeltaRequest}
        isPickingOnMap={isPickingOnMap}
        pickedCoords={pickedCoords}
        onPickCoords={onPickCoords}
        visitedIds={visitedIds}
        gpsVerifiedIds={gpsVerifiedIds}
        bucketListIds={bucketListIds}
        compareFriendVisitedIds={compareFriendVisitedIds}
        userLocation={userLocation}
        activeTour={activeTour}
        scoutRoute={scoutRoute}
      />
    </GoogleMap>
  );
});
