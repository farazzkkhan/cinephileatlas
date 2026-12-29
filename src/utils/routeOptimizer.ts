export interface LatLngPoint {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(a: LatLngPoint, b: LatLngPoint): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);

  const h =
    sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Open-path Nearest Neighbor + 2-opt route optimizer anchored at `origin`.
 * Keeps `origin` fixed as the starting point and minimizes total Haversine leg distance.
 */
export function optimizeStopsWithOrigin<T extends LatLngPoint>(
  origin: LatLngPoint,
  stops: T[]
): T[] {
  if (stops.length <= 1) return [...stops];

  // Step 1: Greedy Nearest Neighbor from origin
  const remaining = [...stops];
  const nnOrder: T[] = [];
  let cursor: LatLngPoint = origin;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i += 1) {
      const dist = haversineDistanceKm(cursor, remaining[i]);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    const chosen = remaining.splice(bestIdx, 1)[0];
    nnOrder.push(chosen);
    cursor = chosen;
  }

  // Step 2: Open-path 2-opt improvement (path[0] = origin stays fixed)
  if (nnOrder.length < 2) return nnOrder;

  const path: LatLngPoint[] = [origin, ...nnOrder];
  let improved = true;
  let guard = 0;

  while (improved && guard < 100) {
    improved = false;
    guard += 1;

    for (let i = 1; i <= path.length - 2; i += 1) {
      for (let j = i + 1; j <= path.length - 1; j += 1) {
        const before =
          haversineDistanceKm(path[i - 1], path[i]) +
          (j + 1 < path.length ? haversineDistanceKm(path[j], path[j + 1]) : 0);
        const after =
          haversineDistanceKm(path[i - 1], path[j]) +
          (j + 1 < path.length ? haversineDistanceKm(path[i], path[j + 1]) : 0);

        if (after + 1e-6 < before) {
          // Reverse path[i..j] in place
          let left = i;
          let right = j;
          while (left < right) {
            const tmp = path[left];
            path[left] = path[right];
            path[right] = tmp;
            left += 1;
            right -= 1;
          }
          improved = true;
        }
      }
    }
  }

  return path.slice(1) as T[];
}

export function buildLegGoogleMapsTransitUrl(
  from: LatLngPoint,
  to: LatLngPoint
): string {
  const params = new URLSearchParams({
    api: '1',
    origin: `${from.lat},${from.lng}`,
    destination: `${to.lat},${to.lng}`,
    travelmode: 'transit',
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function buildMultiStopWalkingUrl(points: LatLngPoint[]): string {
  if (points.length === 0) return 'https://www.google.com/maps';
  if (points.length === 1) {
    return `https://www.google.com/maps/search/?api=1&query=${points[0].lat},${points[0].lng}`;
  }
  const origin = `${points[0].lat},${points[0].lng}`;
  const destination = `${points[points.length - 1].lat},${points[points.length - 1].lng}`;
  const waypoints = points
    .slice(1, -1)
    .slice(0, 8)
    .map((p) => `${p.lat},${p.lng}`)
    .join('|');

  const params = new URLSearchParams({
    api: '1',
    travelmode: 'walking',
    origin,
    destination,
  });
  if (waypoints) {
    params.set('waypoints', waypoints);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export interface EstimatedLegInfo {
  mode: 'walk' | 'transit' | 'rail';
  modeLabel: string;
  straightKm: number;
  estimatedKm: number;
  durationMinutes: number;
  isEstimate: boolean;
  summary: string;
}

export function estimateFallbackLeg(straightKm: number): EstimatedLegInfo {
  const multiplier = straightKm < 1.2 ? 1.28 : 1.25;
  const estimatedKm = Number((straightKm * multiplier).toFixed(2));

  if (straightKm < 1.2) {
    const durationMinutes = Math.max(2, Math.round((estimatedKm / 4.8) * 60));
    return {
      mode: 'walk',
      modeLabel: 'Walk',
      straightKm: Number(straightKm.toFixed(2)),
      estimatedKm,
      durationMinutes,
      isEstimate: true,
      summary: `Walk ~${durationMinutes} min (${estimatedKm.toFixed(1)} km est.)`,
    };
  }

  if (straightKm <= 4.0) {
    const durationMinutes = Math.max(6, Math.round((estimatedKm / 18) * 60) + 4);
    return {
      mode: 'transit',
      modeLabel: 'Metro / Tram / Bus',
      straightKm: Number(straightKm.toFixed(2)),
      estimatedKm,
      durationMinutes,
      isEstimate: true,
      summary: `Metro/Tram/Bus or quick taxi ~${durationMinutes} min (${estimatedKm.toFixed(1)} km est.)`,
    };
  }

  const durationMinutes = Math.max(12, Math.round((estimatedKm / 26) * 60) + 6);
  return {
    mode: 'rail',
    modeLabel: 'Metro / Rail / Taxi',
    straightKm: Number(straightKm.toFixed(2)),
    estimatedKm,
    durationMinutes,
    isEstimate: true,
    summary: `Metro/RER/Rail or taxi ~${durationMinutes} min (${estimatedKm.toFixed(1)} km est.)`,
  };
}
