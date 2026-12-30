import fs from 'node:fs';
import path from 'node:path';
import type { AccessStatus, FilmingLocation, MediaType } from '../src/types/location';
import { deriveContinent } from '../src/utils/geoUtils';
import { getMediaPinStyle, normalizeMediaType } from '../src/utils/mediaPinStyle';
import {
  buildLegGoogleMapsTransitUrl,
  buildMultiStopWalkingUrl,
  estimateFallbackLeg,
  haversineDistanceKm,
  optimizeStopsWithOrigin,
  type LatLngPoint,
} from '../src/utils/routeOptimizer';
import {
  extractDeterministicCriteriaFromPrompt,
  resolveCityNameWithTypos,
  searchFilmingLocationsWithTier,
  toScoutSelectableLocation,
  type ScoutSearchCriteria,
  type ScoutSearchResult,
  type ScoutSelectableLocation,
} from '../src/utils/scoutMatcher';

interface ApiRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
  on?: (event: string, cb: (chunk?: unknown) => void) => void;
}

interface ApiResponse {
  status(code: number): ApiResponse;
  setHeader(name: string, value: string): ApiResponse;
  json(body: unknown): void;
}

interface ChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

interface CommunityRow {
  id: string;
  title?: string;
  movie_title?: string;
  release_year?: number | null;
  media_type?: string;
  genre?: string | null;
  genres?: string[];
  location_name?: string;
  real_spot?: string;
  real_location?: string;
  city?: string | null;
  real_city?: string | null;
  country?: string | null;
  real_country?: string | null;
  continent?: string | null;
  fictional_location?: string | null;
  movie_setting?: string | null;
  shot_differs_from_set?: boolean | null;
  lat: number;
  lng: number;
  scene_description?: string | null;
  scene_note?: string | null;
  access_status?: string;
  visitor_tip?: string | null;
  proof_image_url?: string;
  scene_still_url?: string;
  is_hidden?: boolean;
}

interface TransitousLeg {
  mode: string;
  routeShortName?: string;
  fromName?: string;
  toName?: string;
  intermediateStopsCount?: number;
  durationMinutes: number;
}

export interface RouteLegOutput {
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

const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX_REQUESTS = 30;
const rateBucket = new Map<string, number[]>();

let cachedStaticLocations: FilmingLocation[] | null = null;
let cachedCommunityLocations: { items: FilmingLocation[]; fetchedAt: number } | null = null;
const transitousCache = new Map<
  string,
  { legs: TransitousLeg[]; totalDurationMin: number; cachedAt: number }
>();

function getEnv(): Record<string, string | undefined> {
  return (
    (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } })
      .process?.env ?? {}
  );
}

async function readJsonBody(req: ApiRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body) as Record<string, unknown>;
  }
  if (typeof req.on === 'function') {
    const raw = await new Promise<string>((resolve, reject) => {
      const chunks: string[] = [];
      req.on?.('data', (chunk) => chunks.push(String(chunk ?? '')));
      req.on?.('end', () => resolve(chunks.join('')));
      req.on?.('error', (err) => reject(err));
    });
    if (raw.trim()) {
      return JSON.parse(raw) as Record<string, unknown>;
    }
  }
  return {};
}

function getClientKey(req: ApiRequest): string {
  const fwd = req.headers?.['x-forwarded-for'] ?? req.headers?.['x-real-ip'];
  const rawIp = Array.isArray(fwd) ? fwd[0] : fwd;
  if (typeof rawIp === 'string' && rawIp.trim()) {
    return rawIp.split(',')[0].trim();
  }
  return 'anonymous-local';
}

function checkRateLimit(clientKey: string): boolean {
  const now = Date.now();
  const prev = (rateBucket.get(clientKey) ?? []).filter(
    (ts) => now - ts < RATE_WINDOW_MS
  );
  if (prev.length >= RATE_MAX_REQUESTS) {
    rateBucket.set(clientKey, prev);
    return false;
  }
  prev.push(now);
  rateBucket.set(clientKey, prev);
  if (rateBucket.size > 500) {
    // Bound memory cleanly
    const oldestKey = rateBucket.keys().next().value;
    if (oldestKey) rateBucket.delete(oldestKey);
  }
  return true;
}

function loadStaticLocations(): FilmingLocation[] {
  if (cachedStaticLocations) return cachedStaticLocations;
  const jsonPath = path.join(process.cwd(), 'src', 'data', 'filmingLocations.json');
  const raw = fs.readFileSync(jsonPath, 'utf8');
  const parsed = JSON.parse(raw) as FilmingLocation[];
  cachedStaticLocations = parsed.filter(
    (item) =>
      typeof item.lat === 'number' &&
      Number.isFinite(item.lat) &&
      typeof item.lng === 'number' &&
      Number.isFinite(item.lng)
  );
  return cachedStaticLocations;
}

async function fetchCommunityLocationsServer(
  env: Record<string, string | undefined>
): Promise<FilmingLocation[]> {
  if (
    cachedCommunityLocations &&
    Date.now() - cachedCommunityLocations.fetchedAt < 60_000
  ) {
    return cachedCommunityLocations.items;
  }

  const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const supabaseKey = (
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.VITE_SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();

  if (!supabaseUrl || !supabaseKey) {
    return [];
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const url = `${supabaseUrl}/rest/v1/community_locations?select=*&or=(is_hidden.is.null,is_hidden.eq.false)&order=created_at.desc&limit=400`;
    const res = await fetch(url, {
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return cachedCommunityLocations?.items ?? [];
    const rows = (await res.json()) as CommunityRow[];
    const mapped: FilmingLocation[] = [];
    for (const row of rows) {
      if (row.is_hidden) continue;
      const lat = Number(row.lat);
      const lng = Number(row.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const rawId = String(row.id ?? '');
      const id = rawId.startsWith('community-') ? rawId : `community-${rawId}`;
      const mediaType = normalizeMediaType(row.media_type);
      const style = getMediaPinStyle(mediaType);
      const realSpot = row.location_name || row.real_spot || row.real_location || 'Community Spot';
      const realCity = row.city || row.real_city || realSpot;
      const realCountry = row.country || row.real_country || 'Community';
      const fictionalSetting = row.fictional_location || row.movie_setting || '';
      const accessStatus: AccessStatus =
        row.access_status === 'ticketed' || row.access_status === 'private_exterior'
          ? row.access_status
          : 'public';
      const shotDiffers =
        typeof row.shot_differs_from_set === 'boolean'
          ? row.shot_differs_from_set
          : Boolean(
              fictionalSetting &&
                !realCity.toLowerCase().includes(fictionalSetting.toLowerCase()) &&
                !fictionalSetting.toLowerCase().includes(realCity.toLowerCase())
            );
      mapped.push({
        id,
        communityRowId: rawId.replace(/^community-/, ''),
        movieTitle: row.title || row.movie_title || 'Untitled Spot',
        releaseYear: Number(row.release_year) || new Date().getFullYear(),
        mediaType,
        accessStatus,
        visitorTip: row.visitor_tip || undefined,
        genres:
          Array.isArray(row.genres) && row.genres.length > 0
            ? row.genres
            : row.genre
              ? [row.genre]
              : ['Drama'],
        realSpot,
        realCity,
        realCountry,
        continent: row.continent?.trim() || deriveContinent(lat, lng, realCountry),
        movieSetting: fictionalSetting || realSpot,
        fictionalLocation: fictionalSetting || undefined,
        shotDiffersFromSet: shotDiffers,
        isStandIn: shotDiffers,
        lat,
        lng,
        sceneNote: row.scene_description || row.scene_note || '',
        posterAccent: style.fill,
        proofImageUrl: row.proof_image_url || row.scene_still_url || undefined,
        isCommunity: true,
        isCommunityPin: true,
        isHidden: false,
      });
    }
    cachedCommunityLocations = { items: mapped, fetchedAt: Date.now() };
    return mapped;
  } catch {
    return cachedCommunityLocations?.items ?? [];
  } finally {
    clearTimeout(timeout);
  }
}

async function loadRealLocations(
  env: Record<string, string | undefined>
): Promise<FilmingLocation[]> {
  const staticList = loadStaticLocations();
  const communityList = await fetchCommunityLocationsServer(env);
  if (communityList.length === 0) return staticList;
  const seen = new Set<string>(staticList.map((l) => l.id));
  const merged = [...staticList];
  for (const item of communityList) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

type LlmConfig = {
  provider: 'groq' | 'gemini';
  apiKey: string;
};

function resolveLlmConfig(env: Record<string, string | undefined>): LlmConfig | null {
  const pref = (env.LLM_PROVIDER ?? '').trim().toLowerCase();
  const groqKey = (env.GROQ_API_KEY ?? '').trim();
  const geminiKey = (env.GEMINI_API_KEY ?? '').trim();

  if (pref === 'gemini') {
    return geminiKey ? { provider: 'gemini', apiKey: geminiKey } : null;
  }
  if (pref === 'groq') {
    return groqKey ? { provider: 'groq', apiKey: groqKey } : null;
  }
  if (groqKey) return { provider: 'groq', apiKey: groqKey };
  if (geminiKey) return { provider: 'gemini', apiKey: geminiKey };
  return null;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 12_000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function sanitizeMediaTypes(raw: unknown): MediaType[] | null {
  if (!Array.isArray(raw)) return null;
  const valid: MediaType[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const norm = normalizeMediaType(item);
    if (!valid.includes(norm)) valid.push(norm);
  }
  return valid.length > 0 ? valid : null;
}

async function extractSearchCriteriaWithLlm(
  llm: LlmConfig,
  messages: ChatMessageInput[],
  allLocations: FilmingLocation[],
  userCoords?: LatLngPoint | null
): Promise<{ criteria: ScoutSearchCriteria; rateLimited: boolean }> {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';
  const fallback = extractDeterministicCriteriaFromPrompt(lastUser, allLocations);

  const systemInstruction =
    'You are Atlas Scout, a cinema/media location concierge. Extract structured search parameters for querying the CinephileAtlas database. ' +
    'Correct obvious spelling mistakes in city names (e.g. "Maimi" -> "Miami", "Tokio" -> "Tokyo", "Lodon" -> "London", "Paries" -> "Paris"). ' +
    'If the user asks about a specific movie, TV show, anime, or video game title like "GTA 6", "Grand Theft Auto VI", "Inception", or "3 Idiots", ALWAYS extract it into titleQuery alongside city. ' +
    'Only include mediaTypes when the user asks for a category (or infer from the named title without ever dropping titleQuery or city). ' +
    'Set intent to "plan_route" if they ask for an itinerary/route, otherwise "list_locations". Set wantsReelLifeNote=true if they ask about story settings, fictional cities, or stand-ins.';

  const userCoordNote = userCoords
    ? `User GPS coordinates available: (${userCoords.lat.toFixed(4)}, ${userCoords.lng.toFixed(4)}).`
    : 'User GPS coordinates not provided.';

  const mergeWithFallback = (parsed: Record<string, unknown>): ScoutSearchCriteria => {
    const rawCity = typeof parsed.city === 'string' && parsed.city.trim() ? parsed.city.trim() : null;
    const correctedCity = rawCity ? (resolveCityNameWithTypos(rawCity) ?? rawCity) : fallback.city;
    const rawTitle =
      typeof parsed.titleQuery === 'string' && parsed.titleQuery.trim()
        ? parsed.titleQuery.trim()
        : fallback.titleQuery;
    const rawIntent =
      parsed.intent === 'plan_route' || parsed.intent === 'general'
        ? parsed.intent
        : fallback.intent ?? 'list_locations';

    return {
      city: correctedCity,
      country:
        typeof parsed.country === 'string' && parsed.country.trim()
          ? parsed.country.trim()
          : fallback.country,
      titleQuery: rawTitle,
      mediaTypes: sanitizeMediaTypes(parsed.mediaTypes) ?? fallback.mediaTypes,
      queryText:
        typeof parsed.queryText === 'string' && parsed.queryText.trim()
          ? parsed.queryText.trim()
          : fallback.queryText,
      intent: rawIntent,
      wantsReelLifeNote:
        typeof parsed.wantsReelLifeNote === 'boolean'
          ? parsed.wantsReelLifeNote
          : fallback.wantsReelLifeNote,
    };
  };

  try {
    if (llm.provider === 'groq') {
      const res = await fetchWithTimeout(
        'https://api.groq.com/openai/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${llm.apiKey}`,
          },
          body: JSON.stringify({
            model: 'llama-3.3-70b-versatile',
            temperature: 0.1,
            max_tokens: 260,
            messages: [
              { role: 'system', content: `${systemInstruction} ${userCoordNote}` },
              ...messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
            ],
            tools: [
              {
                type: 'function',
                function: {
                  name: 'search_filming_locations',
                  description:
                    'Search real filming and inspiration locations stored in CinephileAtlas.',
                  parameters: {
                    type: 'object',
                    properties: {
                      city: { type: 'string', description: 'Spell-corrected city name e.g. Miami, Paris, Tokyo, London' },
                      country: { type: 'string', description: 'Country name e.g. United States, France, Japan' },
                      titleQuery: { type: 'string', description: 'Specific movie, TV show, anime, or game title e.g. GTA 6, Inception' },
                      mediaTypes: {
                        type: 'array',
                        items: { type: 'string', enum: ['movie', 'tv', 'anime', 'game'] },
                      },
                      queryText: {
                        type: 'string',
                        description: 'Keywords, genres, moods, or landmarks',
                      },
                      intent: {
                        type: 'string',
                        enum: ['list_locations', 'plan_route', 'general'],
                      },
                      wantsReelLifeNote: { type: 'boolean' },
                    },
                  },
                },
              },
            ],
            tool_choice: {
              type: 'function',
              function: { name: 'search_filming_locations' },
            },
          }),
        },
        11_000
      );

      if (res.status === 429) return { criteria: fallback, rateLimited: true };
      if (!res.ok) return { criteria: fallback, rateLimited: false };

      const data = (await res.json()) as {
        choices?: Array<{
          message?: {
            tool_calls?: Array<{ function?: { arguments?: string } }>;
            content?: string;
          };
        }>;
      };
      const rawArgs =
        data.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments ??
        data.choices?.[0]?.message?.content;
      if (rawArgs) {
        const parsed = JSON.parse(rawArgs) as Record<string, unknown>;
        return { rateLimited: false, criteria: mergeWithFallback(parsed) };
      }
      return { criteria: fallback, rateLimited: false };
    }

    // Gemini function calling
    const geminiRes = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(llm.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: `${systemInstruction} ${userCoordNote}` }],
          },
          contents: messages.slice(-6).map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          })),
          tools: [
            {
              functionDeclarations: [
                {
                  name: 'search_filming_locations',
                  description:
                    'Query verified filming spots stored in the CinephileAtlas database.',
                  parameters: {
                    type: 'OBJECT',
                    properties: {
                      city: { type: 'STRING' },
                      country: { type: 'STRING' },
                      titleQuery: { type: 'STRING' },
                      mediaTypes: {
                        type: 'ARRAY',
                        items: { type: 'STRING' },
                      },
                      queryText: { type: 'STRING' },
                      intent: { type: 'STRING' },
                      wantsReelLifeNote: { type: 'BOOLEAN' },
                    },
                  },
                },
              ],
            },
          ],
          toolConfig: {
            functionCallingConfig: {
              mode: 'ANY',
              allowedFunctionNames: ['search_filming_locations'],
            },
          },
          generationConfig: { temperature: 0.1, maxOutputTokens: 260 },
        }),
      },
      11_000
    );

    if (geminiRes.status === 429) return { criteria: fallback, rateLimited: true };
    if (!geminiRes.ok) return { criteria: fallback, rateLimited: false };

    const gData = (await geminiRes.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ functionCall?: { args?: Record<string, unknown> } }>;
        };
      }>;
    };
    const args = gData.candidates?.[0]?.content?.parts?.[0]?.functionCall?.args;
    if (args) {
      return { rateLimited: false, criteria: mergeWithFallback(args) };
    }
    return { criteria: fallback, rateLimited: false };
  } catch {
    return { criteria: fallback, rateLimited: false };
  }
}

async function generateGroundedReply(
  llm: LlmConfig,
  userPrompt: string,
  criteria: ScoutSearchCriteria,
  searchResult: ScoutSearchResult,
  rateLimitedAlready: boolean
): Promise<string> {
  const { selectableLocations: matches, matchTier, resolvedCity, resolvedTitle } = searchResult;
  const cityLabel = resolvedCity
    ? resolvedCity.replace(/\b\w/g, (c) => c.toUpperCase())
    : criteria.city ?? '';
  const titleLabel = resolvedTitle ?? criteria.titleQuery ?? '';

  const buildTierPrefix = () => {
    if (matchTier === 'title_only' && cityLabel && titleLabel) {
      return `I didn't find ${titleLabel} spots tagged specifically in ${cityLabel}, so here are the ${titleLabel} locations currently on CinephileAtlas:`;
    }
    if (matchTier === 'city_only' && cityLabel && titleLabel) {
      return `I don't have ${titleLabel} spots in ${cityLabel} indexed yet — here are other real-world locations in the ${cityLabel} area instead:`;
    }
    return '';
  };

  const deterministicFallback = () => {
    if (matches.length === 0) {
      return `I couldn't find any verified filming or inspiration spots matching${titleLabel ? ` "${titleLabel}"` : ''}${cityLabel ? ` in ${cityLabel}` : ''} on CinephileAtlas yet. You can help expand the map by adding it with the + Add Location button!`;
    }
    const prefix = buildTierPrefix();
    const cities = [...new Set(matches.slice(0, 6).map((m) => m.city))].slice(0, 3).join(', ');
    const standIns = matches.filter((m) => m.shotDiffersFromSet).slice(0, 2);
    const standInNote =
      standIns.length > 0
        ? ` Note on Reel Life vs. Real Life: ${standIns
            .map((s) => `${s.title} was Shot Here (${s.city}) while Set Here (${s.movieSetting})`)
            .join('; ')}.`
        : '';
    if (prefix) {
      return `${prefix} (${matches.length} spot${matches.length === 1 ? '' : 's'} found). Select up to 8 stops below to plan your route.`;
    }
    return `Found ${matches.length} verified Shot Here (Real Life) location${matches.length === 1 ? '' : 's'} in our Atlas (${cities}). Select up to 8 stops below and tap Plan Route to order them.${standInNote}`;
  };

  if (rateLimitedAlready || matches.length === 0) {
    return deterministicFallback();
  }

  const compactRecords = matches.slice(0, 12).map((m) => ({
    title: m.title,
    year: m.releaseYear,
    mediaType: m.mediaType,
    shotHereRealLife: `${m.realSpot}, ${m.city}, ${m.country}`,
    setHereReelLife: m.movieSetting,
    isStandIn: m.shotDiffersFromSet,
  }));

  const tierNotice = buildTierPrefix();
  const systemPrompt =
    'You are Atlas Scout, a crisp cinema travel concierge. Answer in 2-3 friendly sentences strictly grounded in the provided JSON records. ' +
    'ALWAYS distinguish verified "Shot Here (Real Life)" spots from "Set Here (Reel Life)" film story context when relevant. ' +
    'NEVER invent, guess, or mention any filming location, address, or movie not present in the provided JSON. ' +
    (tierNotice ? `Begin your reply cleanly with this clarification: "${tierNotice}" ` : '') +
    'Invite the user to tick up to 8 stops below to build an optimized walking/transit route.';

  const payloadText = `User question: "${userPrompt}"\nMatch tier: ${matchTier}\nVerified database matches (${matches.length} total, showing top ${compactRecords.length}):\n${JSON.stringify(compactRecords)}`;

  try {
    if (llm.provider === 'groq') {
      const res = await fetchWithTimeout(
        'https://api.groq.com/openai/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${llm.apiKey}`,
          },
          body: JSON.stringify({
            model: 'llama-3.3-70b-versatile',
            temperature: 0.3,
            max_tokens: 220,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: payloadText },
            ],
          }),
        },
        10_000
      );
      if (!res.ok) return deterministicFallback();
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content?.trim();
      return text || deterministicFallback();
    }

    const res = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(llm.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: payloadText }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 220 },
        }),
      },
      10_000
    );
    if (!res.ok) return deterministicFallback();
    const gData = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = gData.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return text || deterministicFallback();
  } catch {
    return deterministicFallback();
  }
}

async function queryTransitousLeg(
  from: LatLngPoint,
  to: LatLngPoint,
  departureTimeIso: string,
  contactEmail: string
): Promise<{ legs: TransitousLeg[]; totalDurationMin: number } | null> {
  const hourBucket = departureTimeIso.slice(0, 13);
  const cacheKey = `${from.lat.toFixed(4)},${from.lng.toFixed(4)}->${to.lat.toFixed(4)},${to.lng.toFixed(4)}@${hourBucket}`;
  const cached = transitousCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < 15 * 60_000) {
    return { legs: cached.legs, totalDurationMin: cached.totalDurationMin };
  }

  try {
    const params = new URLSearchParams({
      fromPlace: `${from.lat},${from.lng}`,
      toPlace: `${to.lat},${to.lng}`,
      time: departureTimeIso,
    });
    const res = await fetchWithTimeout(
      `https://api.transitous.org/api/v3/plan?${params.toString()}`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': `CinephileAtlas/1.0 (https://cinephileatlas.com; ${contactEmail})`,
        },
      },
      6000
    );

    if (!res.ok) return null;
    const data = (await res.json()) as {
      itineraries?: Array<{
        duration?: number;
        legs?: Array<{
          mode?: string;
          duration?: number;
          routeShortName?: string;
          from?: { name?: string };
          to?: { name?: string };
          intermediateStops?: unknown[];
        }>;
      }>;
    };

    const best = data.itineraries?.[0];
    if (!best || !Array.isArray(best.legs) || best.legs.length === 0) {
      return null;
    }

    const parsedLegs: TransitousLeg[] = best.legs.map((leg) => ({
      mode: String(leg.mode ?? 'WALK').toUpperCase(),
      routeShortName: leg.routeShortName ? String(leg.routeShortName).trim() : undefined,
      fromName: leg.from?.name,
      toName: leg.to?.name,
      intermediateStopsCount: Array.isArray(leg.intermediateStops)
        ? leg.intermediateStops.length
        : undefined,
      durationMinutes: Math.max(1, Math.round(Number(leg.duration ?? 60) / 60)),
    }));

    const totalDurationMin = Math.max(
      1,
      Math.round(
        Number(
          best.duration ??
            parsedLegs.reduce((sum, l) => sum + l.durationMinutes * 60, 0)
        ) / 60
      )
    );

    const entry = {
      legs: parsedLegs,
      totalDurationMin,
      cachedAt: Date.now(),
    };
    transitousCache.set(cacheKey, entry);
    if (transitousCache.size > 200) {
      const oldest = transitousCache.keys().next().value;
      if (oldest) transitousCache.delete(oldest);
    }

    return { legs: parsedLegs, totalDurationMin };
  } catch {
    return null;
  }
}

async function generateRouteOpeningTip(
  llm: LlmConfig,
  originLabel: string,
  orderedStops: ScoutSelectableLocation[],
  legs: RouteLegOutput[]
): Promise<string> {
  const totalKm = legs.reduce((sum, l) => sum + l.estimatedKm, 0);
  const totalMin = legs.reduce((sum, l) => sum + l.durationMinutes, 0);
  const deterministicTip = `Ordered ${orderedStops.length} stops from ${originLabel} (~${totalKm.toFixed(1)} km, ~${totalMin} min travel) to minimize backtracking. Start before midday for cleaner street angles and tap any leg's Open in Maps button for live transit connections.`;

  const compactLegs = legs.map((l) => ({
    leg: `${l.fromLabel} -> ${l.toLabel}`,
    mode: l.modeLabel,
    line: l.lineBadge ?? null,
    km: l.estimatedKm,
    min: l.durationMinutes,
    estimated: l.isEstimate,
  }));

  const systemPrompt =
    'You are Atlas Scout. Write ONE brief, punchy opening tip (max 2 sentences) for this filming-location itinerary: ' +
    'highlight pacing, area grouping, or best lighting/crowd timing. NEVER invent bus, tram, or metro line numbers that are not explicitly present in the leg data.';

  try {
    if (llm.provider === 'groq') {
      const res = await fetchWithTimeout(
        'https://api.groq.com/openai/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${llm.apiKey}`,
          },
          body: JSON.stringify({
            model: 'llama-3.3-70b-versatile',
            temperature: 0.35,
            max_tokens: 140,
            messages: [
              { role: 'system', content: systemPrompt },
              {
                role: 'user',
                content: `Origin: ${originLabel}\nLegs: ${JSON.stringify(compactLegs)}`,
              },
            ],
          }),
        },
        8000
      );
      if (!res.ok) return deterministicTip;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return data.choices?.[0]?.message?.content?.trim() || deterministicTip;
    }

    const res = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(llm.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [
            {
              role: 'user',
              parts: [{ text: `Origin: ${originLabel}\nLegs: ${JSON.stringify(compactLegs)}` }],
            },
          ],
          generationConfig: { temperature: 0.35, maxOutputTokens: 140 },
        }),
      },
      8000
    );
    if (!res.ok) return deterministicTip;
    const gData = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return gData.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || deterministicTip;
  } catch {
    return deterministicTip;
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const clientKey = getClientKey(req);
  if (!checkRateLimit(clientKey)) {
    res.status(429).json({
      error: 'Too many requests — take a quick intermission and try again shortly.',
      rateLimited: true,
    });
    return;
  }

  const env = getEnv();
  const llm = resolveLlmConfig(env);
  if (!llm) {
    res.status(503).json({
      configured: false,
      error: 'Atlas Scout LLM key is not configured on the server.',
    });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }

  const mode = body.mode === 'plan_route' ? 'plan_route' : 'chat';
  const allLocations = await loadRealLocations(env);

  if (mode === 'chat') {
    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    const messages: ChatMessageInput[] = rawMessages
      .filter(
        (m): m is { role: unknown; content: unknown } =>
          Boolean(m) && typeof m === 'object'
      )
      .map((m) => ({
        role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: typeof m.content === 'string' ? m.content.trim().slice(0, 800) : '',
      }))
      .filter((m) => m.content.length > 0)
      .slice(-10);

    if (messages.length === 0) {
      res.status(400).json({ error: 'messages array is required.' });
      return;
    }

    let userCoords: LatLngPoint | null = null;
    if (body.userCoords && typeof body.userCoords === 'object') {
      const uc = body.userCoords as { lat?: unknown; lng?: unknown };
      const lat = Number(uc.lat);
      const lng = Number(uc.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        userCoords = { lat, lng };
      }
    }

    const { criteria, rateLimited } = await extractSearchCriteriaWithLlm(
      llm,
      messages,
      allLocations,
      userCoords
    );
    const searchResult = searchFilmingLocationsWithTier(
      allLocations,
      criteria,
      userCoords,
      20
    );
    const lastUserPrompt =
      [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    const reply = await generateGroundedReply(
      llm,
      lastUserPrompt,
      criteria,
      searchResult,
      rateLimited
    );

    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      configured: true,
      provider: llm.provider,
      reply,
      criteria,
      matchTier: searchResult.matchTier,
      selectableLocations: searchResult.selectableLocations,
    });
    return;
  }

  // mode === 'plan_route'
  const rawIds = Array.isArray(body.selectedLocationIds)
    ? body.selectedLocationIds.filter((id): id is string => typeof id === 'string')
    : [];
  const uniqueIds = [...new Set(rawIds)].slice(0, 8);

  if (uniqueIds.length === 0) {
    res.status(400).json({ error: 'Select at least 1 filming location to plan a route.' });
    return;
  }

  const locMap = new Map(allLocations.map((l) => [l.id, l]));
  const resolvedStops: FilmingLocation[] = [];
  for (const id of uniqueIds) {
    const found = locMap.get(id);
    if (!found) {
      res.status(400).json({ error: `Unknown filming location id: ${id}` });
      return;
    }
    resolvedStops.push(found);
  }

  const rawOrigin =
    body.origin && typeof body.origin === 'object'
      ? (body.origin as { label?: unknown; lat?: unknown; lng?: unknown })
      : null;

  let originPoint: LatLngPoint;
  let originLabel: string;

  if (
    rawOrigin &&
    Number.isFinite(Number(rawOrigin.lat)) &&
    Number.isFinite(Number(rawOrigin.lng))
  ) {
    originPoint = {
      lat: Number(rawOrigin.lat),
      lng: Number(rawOrigin.lng),
    };
    originLabel =
      typeof rawOrigin.label === 'string' && rawOrigin.label.trim()
        ? rawOrigin.label.trim().slice(0, 80)
        : 'Starting Point';
  } else {
    const avgLat =
      resolvedStops.reduce((s, loc) => s + loc.lat, 0) / resolvedStops.length;
    const avgLng =
      resolvedStops.reduce((s, loc) => s + loc.lng, 0) / resolvedStops.length;
    originPoint = { lat: avgLat, lng: avgLng };
    originLabel =
      typeof rawOrigin?.label === 'string' && rawOrigin.label.trim()
        ? rawOrigin.label.trim().slice(0, 80)
        : `${resolvedStops[0].realCity} Center`;
  }

  const orderedLocations = optimizeStopsWithOrigin(originPoint, resolvedStops);
  const orderedSelectable = orderedLocations.map(toScoutSelectableLocation);

  const enableTransitous = (env.ENABLE_TRANSITOUS ?? '').trim().toLowerCase() === 'true';
  const contactEmail =
    (env.TRANSITOUS_CONTACT_EMAIL ?? '').trim() || 'farazzcodes@gmail.com';
  const departureTimeIso =
    typeof body.departureTimeIso === 'string' && !Number.isNaN(Date.parse(body.departureTimeIso))
      ? body.departureTimeIso
      : new Date().toISOString();

  const legs: RouteLegOutput[] = [];
  let usedTransitousAnywhere = false;

  for (let i = 0; i < orderedLocations.length; i += 1) {
    const prevPoint = i === 0 ? originPoint : orderedLocations[i - 1];
    const prevLabel = i === 0 ? originLabel : orderedLocations[i - 1].realSpot;
    const nextStop = orderedLocations[i];

    const straightKm = haversineDistanceKm(prevPoint, nextStop);
    const fallback = estimateFallbackLeg(straightKm);
    const googleMapsTransitUrl = buildLegGoogleMapsTransitUrl(prevPoint, nextStop);

    let transitData: { legs: TransitousLeg[]; totalDurationMin: number } | null = null;
    if (enableTransitous && straightKm >= 0.35) {
      transitData = await queryTransitousLeg(
        prevPoint,
        nextStop,
        departureTimeIso,
        contactEmail
      );
    }

    if (transitData && transitData.legs.length > 0) {
      usedTransitousAnywhere = true;
      const primaryTransit =
        transitData.legs.find((l) => l.mode !== 'WALK') ?? transitData.legs[0];
      const normalizedMode: 'walk' | 'transit' | 'rail' =
        primaryTransit.mode === 'WALK'
          ? 'walk'
          : primaryTransit.mode === 'RAIL' || primaryTransit.mode === 'SUBWAY'
            ? 'rail'
            : 'transit';

      const lineParts = transitData.legs
        .filter((l) => l.mode !== 'WALK')
        .map((l) => `${l.mode}${l.routeShortName ? ` ${l.routeShortName}` : ''}`);

      const stepsText = transitData.legs
        .map((l) => {
          const badge = l.routeShortName ? ` ${l.routeShortName}` : '';
          const stops =
            typeof l.intermediateStopsCount === 'number' && l.intermediateStopsCount > 0
              ? ` (${l.intermediateStopsCount + 1} stops)`
              : '';
          return `${l.mode}${badge} ${l.durationMinutes}m${stops}`;
        })
        .join(' → ');

      legs.push({
        index: i + 1,
        fromLabel: prevLabel,
        toLabel: `${nextStop.movieTitle} · ${nextStop.realSpot}`,
        fromLat: prevPoint.lat,
        fromLng: prevPoint.lng,
        toLat: nextStop.lat,
        toLng: nextStop.lng,
        straightKm: fallback.straightKm,
        estimatedKm: fallback.estimatedKm,
        durationMinutes: transitData.totalDurationMin,
        mode: normalizedMode,
        modeLabel: lineParts[0] || primaryTransit.mode,
        lineBadge: primaryTransit.routeShortName,
        transitStepsSummary: stepsText,
        isEstimate: false,
        usedTransitous: true,
        googleMapsTransitUrl,
      });
    } else {
      legs.push({
        index: i + 1,
        fromLabel: prevLabel,
        toLabel: `${nextStop.movieTitle} · ${nextStop.realSpot}`,
        fromLat: prevPoint.lat,
        fromLng: prevPoint.lng,
        toLat: nextStop.lat,
        toLng: nextStop.lng,
        straightKm: fallback.straightKm,
        estimatedKm: fallback.estimatedKm,
        durationMinutes: fallback.durationMinutes,
        mode: fallback.mode,
        modeLabel: fallback.modeLabel,
        isEstimate: true,
        usedTransitous: false,
        googleMapsTransitUrl,
      });
    }
  }

  const totalDistanceKm = Number(
    legs.reduce((sum, leg) => sum + leg.estimatedKm, 0).toFixed(2)
  );
  const totalDurationMinutes = legs.reduce(
    (sum, leg) => sum + leg.durationMinutes,
    0
  );
  const googleMapsWalkingUrl =
    totalDistanceKm < 6
      ? buildMultiStopWalkingUrl([originPoint, ...orderedLocations])
      : null;

  const openingTip = await generateRouteOpeningTip(
    llm,
    originLabel,
    orderedSelectable,
    legs
  );

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    configured: true,
    provider: llm.provider,
    origin: { label: originLabel, lat: originPoint.lat, lng: originPoint.lng },
    orderedStops: orderedSelectable,
    legs,
    totalDistanceKm,
    totalDurationMinutes,
    googleMapsWalkingUrl,
    usedTransitous: usedTransitousAnywhere,
    openingTip,
  });
}
