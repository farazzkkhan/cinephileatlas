import type { FilmingLocation } from '../types/location';

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in kilometers.
 */
export function haversineDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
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

export function formatDistance(km: number): string {
  const miles = km * 0.621371;
  if (km < 1) {
    return `${Math.round(km * 1000)} m (${miles.toFixed(2)} mi)`;
  }
  return `${km.toFixed(1)} km (${miles.toFixed(1)} mi)`;
}

/**
 * Orders tour stops using nearest-neighbor heuristic starting from startStop (or first stop).
 * Caps to maxStops (default 9) so multi-stop Google Maps walking URLs stay valid & walkable.
 */
export function buildOptimalTourRoute(
  candidates: FilmingLocation[],
  startStop?: FilmingLocation,
  maxStops = 9
): { stops: FilmingLocation[]; totalDistanceKm: number } {
  if (candidates.length === 0) {
    return { stops: [], totalDistanceKm: 0 };
  }

  // Deduplicate exact same coordinates so walking stops stay distinct
  const uniqueSpots: FilmingLocation[] = [];
  const seenCoords = new Set<string>();
  const orderedInput = startStop
    ? [startStop, ...candidates.filter((c) => c.id !== startStop.id)]
    : candidates;

  for (const item of orderedInput) {
    const coordKey = `${item.lat.toFixed(4)}:${item.lng.toFixed(4)}`;
    if (!seenCoords.has(coordKey)) {
      seenCoords.add(coordKey);
      uniqueSpots.push(item);
    }
  }

  const remaining = [...uniqueSpots];
  const route: FilmingLocation[] = [];
  const first = remaining.shift()!;
  route.push(first);

  while (remaining.length > 0 && route.length < maxStops) {
    const current = route[route.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const dist = haversineDistanceKm(current, remaining[i]);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }

    route.push(remaining.splice(bestIdx, 1)[0]);
  }

  let totalDistanceKm = 0;
  for (let i = 1; i < route.length; i++) {
    totalDistanceKm += haversineDistanceKm(route[i - 1], route[i]);
  }

  return {
    stops: route,
    totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
  };
}

export function buildGoogleMapsWalkingUrl(stops: FilmingLocation[]): string {
  if (stops.length === 0) return 'https://www.google.com/maps';
  if (stops.length === 1) {
    const s = stops[0];
    return `https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lng}`;
  }

  const origin = `${stops[0].lat},${stops[0].lng}`;
  const destination = `${stops[stops.length - 1].lat},${stops[stops.length - 1].lng}`;
  const waypoints = stops
    .slice(1, -1)
    .map((s) => `${s.lat},${s.lng}`)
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
