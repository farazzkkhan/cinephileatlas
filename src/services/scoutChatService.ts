import type { FilmingLocation } from '../types/location';
import {
  buildLegGoogleMapsTransitUrl,
  buildMultiStopWalkingUrl,
  estimateFallbackLeg,
  haversineDistanceKm,
  optimizeStopsWithOrigin,
  type LatLngPoint,
} from '../utils/routeOptimizer';
import {
  extractDeterministicCriteriaFromPrompt,
  searchFilmingLocationsWithTier,
  toScoutSelectableLocation,
  type ScoutSelectableLocation,
} from '../utils/scoutMatcher';

export type { ScoutSelectableLocation };

export interface ScoutOrigin {
  label: string;
  lat: number;
  lng: number;
}

export interface ScoutRouteLeg {
  index: number;
  fromLabel: string;
  toLabel: string;
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
  straightKm: number;
  estimatedKm: number;
  durationMinutes: number;
  mode: 'walk' | 'transit' | 'rail';
  modeLabel: string;
  lineBadge?: string;
  transitStepsSummary?: string;
  isEstimate: boolean;
  usedTransitous: boolean;
  googleMapsTransitUrl: string;
}

export interface ScoutRoutePlan {
  origin: ScoutOrigin;
  orderedStops: ScoutSelectableLocation[];
  legs: ScoutRouteLeg[];
  totalDistanceKm: number;
  totalDurationMinutes: number;
  googleMapsWalkingUrl: string | null;
  usedTransitous: boolean;
  openingTip: string;
  isOfflineEstimate?: boolean;
}

export interface ScoutChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  selectableLocations?: ScoutSelectableLocation[];
  routePlan?: ScoutRoutePlan;
  isOfflineFallback?: boolean;
}

const KNOWN_LANDMARK_ORIGINS: Array<{
  keywords: string[];
  label: string;
  lat: number;
  lng: number;
}> = [
  { keywords: ['eiffel', 'tour eiffel'], label: 'Eiffel Tower, Paris', lat: 48.8584, lng: 2.2945 },
  { keywords: ['louvre', 'chatelet'], label: 'Louvre Museum, Paris', lat: 48.8606, lng: 2.3376 },
  { keywords: ['montmartre', 'sacre coeur', 'sacre-coeur'], label: 'Montmartre, Paris', lat: 48.8867, lng: 2.3431 },
  { keywords: ['gare du nord'], label: 'Gare du Nord, Paris', lat: 48.8809, lng: 2.3553 },
  { keywords: ['paris'], label: 'Paris Center', lat: 48.8566, lng: 2.3522 },
  { keywords: ['shibuya'], label: 'Shibuya Station, Tokyo', lat: 35.658, lng: 139.7016 },
  { keywords: ['shinjuku'], label: 'Shinjuku Station, Tokyo', lat: 35.6896, lng: 139.7006 },
  { keywords: ['tokyo station', 'tokyo'], label: 'Tokyo Station', lat: 35.6812, lng: 139.7671 },
  { keywords: ['big ben', 'westminster'], label: 'Westminster, London', lat: 51.5007, lng: -0.1246 },
  { keywords: ['king\'s cross', 'kings cross', 'st pancras'], label: "King's Cross, London", lat: 51.5308, lng: -0.1238 },
  { keywords: ['piccadilly', 'soho', 'trafalgar', 'london'], label: 'Central London', lat: 51.508, lng: -0.1281 },
  { keywords: ['times square'], label: 'Times Square, NYC', lat: 40.758, lng: -73.9855 },
  { keywords: ['central park'], label: 'Central Park South, NYC', lat: 40.7644, lng: -73.9745 },
  { keywords: ['new york', 'nyc', 'manhattan'], label: 'Lower Manhattan, NYC', lat: 40.7128, lng: -74.0061 },
  { keywords: ['hollywood', 'los angeles'], label: 'Hollywood Blvd, LA', lat: 34.1016, lng: -118.3267 },
  { keywords: ['south beach', 'ocean drive', 'miami beach'], label: 'South Beach, Miami Beach', lat: 25.7809, lng: -80.1304 },
  { keywords: ['wynwood'], label: 'Wynwood, Miami', lat: 25.8011, lng: -80.1994 },
  { keywords: ['downtown miami', 'miami', 'maimi'], label: 'Downtown Miami', lat: 25.7743, lng: -80.1937 },
];

export const ATLAS_SCOUT_STORAGE_KEY = 'cinephileatlas_atlas_scout_v1';
export const ATLAS_SCOUT_AUTO_REOPEN_MS = 2 * 60 * 60 * 1000;
const ATLAS_SCOUT_PRUNE_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface PersistedAtlasScoutState {
  version: 1;
  messages: ScoutChatMessage[];
  selectedLocationIds: string[];
  origin: ScoutOrigin | null;
  originInput: string;
  activeRoute: ScoutRoutePlan | null;
  completedStopIds: string[];
  drawerWasOpen: boolean;
  lastActiveAt: number;
}

export function loadPersistedAtlasScoutState(): PersistedAtlasScoutState | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(ATLAS_SCOUT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedAtlasScoutState> | null;
    if (!parsed || parsed.version !== 1) return null;
    if (!Array.isArray(parsed.messages) || !Array.isArray(parsed.selectedLocationIds)) {
      return null;
    }
    const lastActiveAt =
      typeof parsed.lastActiveAt === 'number' && Number.isFinite(parsed.lastActiveAt)
        ? parsed.lastActiveAt
        : 0;
    if (lastActiveAt <= 0 || Date.now() - lastActiveAt > ATLAS_SCOUT_PRUNE_AGE_MS) {
      window.localStorage.removeItem(ATLAS_SCOUT_STORAGE_KEY);
      return null;
    }

    return {
      version: 1,
      messages: parsed.messages.slice(-40),
      selectedLocationIds: parsed.selectedLocationIds.filter(
        (id): id is string => typeof id === 'string'
      ),
      origin:
        parsed.origin &&
        typeof parsed.origin.label === 'string' &&
        typeof parsed.origin.lat === 'number' &&
        typeof parsed.origin.lng === 'number'
          ? parsed.origin
          : null,
      originInput: typeof parsed.originInput === 'string' ? parsed.originInput : '',
      activeRoute:
        parsed.activeRoute &&
        Array.isArray(parsed.activeRoute.orderedStops) &&
        Array.isArray(parsed.activeRoute.legs)
          ? parsed.activeRoute
          : null,
      completedStopIds: Array.isArray(parsed.completedStopIds)
        ? parsed.completedStopIds.filter((id): id is string => typeof id === 'string')
        : [],
      drawerWasOpen: Boolean(parsed.drawerWasOpen),
      lastActiveAt,
    };
  } catch {
    return null;
  }
}

export function savePersistedAtlasScoutState(state: PersistedAtlasScoutState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const payload: PersistedAtlasScoutState = {
      ...state,
      version: 1,
      messages: state.messages.slice(-40),
      lastActiveAt: state.lastActiveAt || Date.now(),
    };
    window.localStorage.setItem(ATLAS_SCOUT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore Safari private mode or quota errors cleanly
  }
}

export function clearPersistedAtlasScoutState(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(ATLAS_SCOUT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function resolveOriginCandidate(
  labelText: string,
  gpsOrigin: ScoutOrigin | null,
  selectedStops: FilmingLocation[]
): ScoutOrigin {
  const trimmed = labelText.trim();
  if (gpsOrigin && (!trimmed || trimmed === gpsOrigin.label)) {
    return gpsOrigin;
  }

  const lower = trimmed.toLowerCase();
  if (lower) {
    for (const preset of KNOWN_LANDMARK_ORIGINS) {
      if (preset.keywords.some((k) => lower.includes(k))) {
        return { label: preset.label, lat: preset.lat, lng: preset.lng };
      }
    }
    const matchingStop = selectedStops.find(
      (s) =>
        s.realSpot.toLowerCase().includes(lower) ||
        s.realCity.toLowerCase().includes(lower)
    );
    if (matchingStop) {
      return {
        label: trimmed,
        lat: matchingStop.lat,
        lng: matchingStop.lng,
      };
    }
  }

  const avgLat =
    selectedStops.reduce((sum, s) => sum + s.lat, 0) /
    Math.max(1, selectedStops.length);
  const avgLng =
    selectedStops.reduce((sum, s) => sum + s.lng, 0) /
    Math.max(1, selectedStops.length);

  return {
    label: trimmed || `${selectedStops[0]?.realCity || 'City'} Center`,
    lat: avgLat,
    lng: avgLng,
  };
}

function buildLocalChatFallback(
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  allLocations: FilmingLocation[],
  userCoords?: LatLngPoint | null
): {
  reply: string;
  selectableLocations: ScoutSelectableLocation[];
  isOfflineFallback: boolean;
} {
  const lastUser =
    [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';
  const criteria = extractDeterministicCriteriaFromPrompt(lastUser, allLocations);
  const searchResult = searchFilmingLocationsWithTier(
    allLocations,
    criteria,
    userCoords,
    20
  );
  const { selectableLocations: matches, matchTier, resolvedCity, resolvedTitle } =
    searchResult;

  const cityLabel = resolvedCity
    ? resolvedCity.replace(/\b\w/g, (c) => c.toUpperCase())
    : '';
  const titleLabel = resolvedTitle ?? '';

  if (matches.length === 0) {
    return {
      isOfflineFallback: true,
      selectableLocations: [],
      reply: `I couldn't find verified filming or inspiration locations matching${
        titleLabel ? ` "${titleLabel}"` : ''
      }${cityLabel ? ` in ${cityLabel}` : ''} on CinephileAtlas yet. Help grow the map by adding it with the + Add Location button!`,
    };
  }

  if (matchTier === 'title_only' && cityLabel && titleLabel) {
    return {
      isOfflineFallback: true,
      selectableLocations: matches,
      reply: `I didn't find ${titleLabel} spots tagged specifically in ${cityLabel}, so here are the ${titleLabel} locations currently on CinephileAtlas (${matches.length} spot${
        matches.length === 1 ? '' : 's'
      }). Select up to 8 below to build a route.`,
    };
  }

  if (matchTier === 'city_only' && cityLabel && titleLabel) {
    return {
      isOfflineFallback: true,
      selectableLocations: matches,
      reply: `I don't have ${titleLabel} spots in ${cityLabel} indexed yet — here are ${matches.length} other real-world locations in the ${cityLabel} area instead. Select up to 8 below to build a route.`,
    };
  }

  const cities = [...new Set(matches.slice(0, 6).map((m) => m.city))]
    .slice(0, 3)
    .join(', ');
  const standIn = matches.find((m) => m.shotDiffersFromSet);
  const contextLine = standIn
    ? ` Reel Life vs. Real Life note: "${standIn.title}" was Shot Here (${standIn.city}) while Set Here (${standIn.movieSetting}).`
    : '';

  return {
    isOfflineFallback: true,
    selectableLocations: matches,
    reply: `Found ${matches.length} verified Shot Here (Real Life) spot${matches.length === 1 ? '' : 's'} in ${cities}.${contextLine} Select up to 8 below to optimize your route.`,
  };
}

export function buildLocalScoutRoutePlan(
  origin: ScoutOrigin,
  stops: FilmingLocation[]
): ScoutRoutePlan {
  const orderedLocations = optimizeStopsWithOrigin(origin, stops);
  const orderedStops = orderedLocations.map(toScoutSelectableLocation);
  const legs: ScoutRouteLeg[] = [];

  for (let i = 0; i < orderedLocations.length; i += 1) {
    const prevPoint = i === 0 ? origin : orderedLocations[i - 1];
    const prevLabel = i === 0 ? origin.label : orderedLocations[i - 1].realSpot;
    const nextStop = orderedLocations[i];
    const straightKm = haversineDistanceKm(prevPoint, nextStop);
    const est = estimateFallbackLeg(straightKm);

    legs.push({
      index: i + 1,
      fromLabel: prevLabel,
      toLabel: `${nextStop.movieTitle} · ${nextStop.realSpot}`,
      fromLat: prevPoint.lat,
      fromLng: prevPoint.lng,
      toLat: nextStop.lat,
      toLng: nextStop.lng,
      straightKm: est.straightKm,
      estimatedKm: est.estimatedKm,
      durationMinutes: est.durationMinutes,
      mode: est.mode,
      modeLabel: est.modeLabel,
      isEstimate: true,
      usedTransitous: false,
      googleMapsTransitUrl: buildLegGoogleMapsTransitUrl(prevPoint, nextStop),
    });
  }

  const totalDistanceKm = Number(
    legs.reduce((s, l) => s + l.estimatedKm, 0).toFixed(2)
  );
  const totalDurationMinutes = legs.reduce((s, l) => s + l.durationMinutes, 0);
  const googleMapsWalkingUrl =
    totalDistanceKm < 6
      ? buildMultiStopWalkingUrl([origin, ...orderedLocations])
      : null;

  return {
    origin,
    orderedStops,
    legs,
    totalDistanceKm,
    totalDurationMinutes,
    googleMapsWalkingUrl,
    usedTransitous: false,
    isOfflineEstimate: true,
    openingTip: `Ordered ${orderedStops.length} stops from ${origin.label} (~${totalDistanceKm.toFixed(1)} km, ~${totalDurationMinutes} min est.) using nearest-neighbor + 2-opt to avoid zigzagging. Tap Open in Maps on any leg for live transit departures.`,
  };
}

export async function sendScoutChat(
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  allLocations: FilmingLocation[],
  userCoords?: LatLngPoint | null
): Promise<{
  reply: string;
  selectableLocations: ScoutSelectableLocation[];
  isOfflineFallback: boolean;
  rateLimitedMessage?: string;
}> {
  try {
    const res = await fetch('/api/scout-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'chat',
        messages,
        userCoords: userCoords ?? undefined,
      }),
    });

    if (res.status === 429) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        ...buildLocalChatFallback(messages, allLocations, userCoords),
        rateLimitedMessage:
          data.error ||
          'Rate limit reached on server LLM — showing instant local Atlas matches instead.',
      };
    }

    if (res.status === 503 || !res.ok) {
      return buildLocalChatFallback(messages, allLocations, userCoords);
    }

    const data = (await res.json()) as {
      configured?: boolean;
      reply?: string;
      selectableLocations?: ScoutSelectableLocation[];
    };

    if (data.configured === false) {
      return buildLocalChatFallback(messages, allLocations, userCoords);
    }

    return {
      reply: data.reply || 'Here are the matching spots from CinephileAtlas:',
      selectableLocations: Array.isArray(data.selectableLocations)
        ? data.selectableLocations
        : [],
      isOfflineFallback: false,
    };
  } catch {
    return buildLocalChatFallback(messages, allLocations, userCoords);
  }
}

export async function requestScoutRoutePlan(
  origin: ScoutOrigin,
  selectedStops: FilmingLocation[],
  departureTimeIso?: string
): Promise<ScoutRoutePlan> {
  try {
    const res = await fetch('/api/scout-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'plan_route',
        origin,
        selectedLocationIds: selectedStops.slice(0, 8).map((s) => s.id),
        departureTimeIso: departureTimeIso ?? new Date().toISOString(),
      }),
    });

    if (res.status === 503 || res.status === 429 || !res.ok) {
      return buildLocalScoutRoutePlan(origin, selectedStops);
    }

    const data = (await res.json()) as Partial<ScoutRoutePlan> & {
      configured?: boolean;
    };
    if (
      data.configured === false ||
      !Array.isArray(data.orderedStops) ||
      !Array.isArray(data.legs)
    ) {
      return buildLocalScoutRoutePlan(origin, selectedStops);
    }

    return {
      origin: data.origin ?? origin,
      orderedStops: data.orderedStops,
      legs: data.legs,
      totalDistanceKm: Number(data.totalDistanceKm ?? 0),
      totalDurationMinutes: Number(data.totalDurationMinutes ?? 0),
      googleMapsWalkingUrl: data.googleMapsWalkingUrl ?? null,
      usedTransitous: Boolean(data.usedTransitous),
      openingTip:
        data.openingTip ??
        'Route optimized! Tap any leg below to open transit directions in Google Maps.',
      isOfflineEstimate: false,
    };
  } catch {
    return buildLocalScoutRoutePlan(origin, selectedStops);
  }
}
