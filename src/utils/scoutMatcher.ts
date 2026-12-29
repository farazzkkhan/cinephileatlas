import type { FilmingLocation, MediaType } from '../types/location';
import { normalizeMediaType } from './mediaPinStyle';
import { haversineDistanceKm, type LatLngPoint } from './routeOptimizer';

export interface ScoutSearchCriteria {
  city?: string | null;
  country?: string | null;
  titleQuery?: string | null;
  mediaTypes?: MediaType[] | null;
  queryText?: string | null;
  intent?: 'list_locations' | 'plan_route' | 'general';
  wantsReelLifeNote?: boolean;
}

export interface ScoutSelectableLocation {
  location_id: string;
  title: string;
  releaseYear: number;
  mediaType: MediaType;
  city: string;
  country: string;
  realSpot: string;
  movieSetting: string;
  shotDiffersFromSet: boolean;
  sceneNote: string;
  visitorTip?: string;
  lat: number;
  lng: number;
  posterUrl?: string | null;
  tmdbId?: number;
}

export type ScoutMatchTier = 'exact' | 'title_only' | 'city_only' | 'query_only' | 'none';

export interface ScoutSearchResult {
  selectableLocations: ScoutSelectableLocation[];
  matchTier: ScoutMatchTier;
  resolvedCity: string | null;
  resolvedTitle: string | null;
}

interface MetroConfig {
  canonical: string;
  aliases: string[];
  center: LatLngPoint;
  radiusKm: number;
  expandedTitleRadiusKm: number;
}

const METRO_AREAS: MetroConfig[] = [
  {
    canonical: 'miami',
    aliases: [
      'miami',
      'miami beach',
      'south beach',
      'ocean drive',
      'wynwood',
      'coral gables',
      'little havana',
      'star island',
      'key biscayne',
      'key largo',
      'florida keys',
      'everglades',
      'fort lauderdale',
      'hollywood fl',
      'miami-dade',
      'miami dade',
      'marathon',
      'clewiston',
      'south florida',
      'florida',
    ],
    center: { lat: 25.7617, lng: -80.1918 },
    radiusKm: 80,
    expandedTitleRadiusKm: 160,
  },
  {
    canonical: 'new york',
    aliases: ['new york', 'new york city', 'nyc', 'manhattan', 'brooklyn', 'bronx', 'queens', 'staten island', 'jersey city'],
    center: { lat: 40.7128, lng: -74.0061 },
    radiusKm: 55,
    expandedTitleRadiusKm: 90,
  },
  {
    canonical: 'los angeles',
    aliases: ['los angeles', 'la', 'l.a.', 'hollywood', 'santa monica', 'beverly hills', 'burbank', 'pasadena', 'malibu', 'venice beach'],
    center: { lat: 34.0522, lng: -118.2437 },
    radiusKm: 75,
    expandedTitleRadiusKm: 120,
  },
  {
    canonical: 'london',
    aliases: ['london', 'westminster', 'soho', 'camden', 'pinewood', 'watford', 'greenwich', 'city of london', 'greater london'],
    center: { lat: 51.5072, lng: -0.1275 },
    radiusKm: 60,
    expandedTitleRadiusKm: 95,
  },
  {
    canonical: 'paris',
    aliases: ['paris', 'montmartre', 'bir-hakeim', 'ile-de-france', 'notre-dame', 'neuilly-sur-seine', 'grand paris'],
    center: { lat: 48.8566, lng: 2.3522 },
    radiusKm: 50,
    expandedTitleRadiusKm: 85,
  },
  {
    canonical: 'tokyo',
    aliases: ['tokyo', 'shibuya', 'shinjuku', 'yotsuya', 'akihabara', 'kamakura', 'mitaka', 'asakusa', 'roppongi', 'odaiba'],
    center: { lat: 35.6762, lng: 139.6503 },
    radiusKm: 75,
    expandedTitleRadiusKm: 110,
  },
  {
    canonical: 'san francisco',
    aliases: ['san francisco', 'sf', 'bay area', 'alcatraz', 'oakland', 'sausalito'],
    center: { lat: 37.7749, lng: -122.4194 },
    radiusKm: 60,
    expandedTitleRadiusKm: 100,
  },
  {
    canonical: 'chicago',
    aliases: ['chicago', 'windy city'],
    center: { lat: 41.8781, lng: -87.6298 },
    radiusKm: 50,
    expandedTitleRadiusKm: 80,
  },
  {
    canonical: 'rome',
    aliases: ['rome', 'roma', 'vatican', 'colosseum', 'trastevere'],
    center: { lat: 41.9028, lng: 12.4964 },
    radiusKm: 45,
    expandedTitleRadiusKm: 80,
  },
  {
    canonical: 'seoul',
    aliases: ['seoul', 'itaewon', 'gangnam', 'hongdae'],
    center: { lat: 37.5665, lng: 126.978 },
    radiusKm: 55,
    expandedTitleRadiusKm: 85,
  },
  {
    canonical: 'albuquerque',
    aliases: ['albuquerque', 'abq', 'new mexico'],
    center: { lat: 35.0844, lng: -106.6504 },
    radiusKm: 65,
    expandedTitleRadiusKm: 110,
  },
  {
    canonical: 'dubrovnik',
    aliases: ['dubrovnik', "king's landing", 'croatia'],
    center: { lat: 42.6507, lng: 18.0944 },
    radiusKm: 45,
    expandedTitleRadiusKm: 80,
  },
  {
    canonical: 'mumbai',
    aliases: ['mumbai', 'bombay', 'bandra', 'colaba', 'maharashtra'],
    center: { lat: 19.076, lng: 72.8777 },
    radiusKm: 60,
    expandedTitleRadiusKm: 100,
  },
  {
    canonical: 'atlanta',
    aliases: ['atlanta', 'fayetteville', 'georgia'],
    center: { lat: 33.749, lng: -84.388 },
    radiusKm: 70,
    expandedTitleRadiusKm: 110,
  },
  {
    canonical: 'vancouver',
    aliases: ['vancouver', 'british columbia'],
    center: { lat: 49.2827, lng: -123.1207 },
    radiusKm: 60,
    expandedTitleRadiusKm: 100,
  },
  {
    canonical: 'toronto',
    aliases: ['toronto', 'ontario'],
    center: { lat: 43.6532, lng: -79.3832 },
    radiusKm: 60,
    expandedTitleRadiusKm: 100,
  },
  {
    canonical: 'sydney',
    aliases: ['sydney', 'new south wales'],
    center: { lat: -33.8688, lng: 151.2093 },
    radiusKm: 60,
    expandedTitleRadiusKm: 100,
  },
  {
    canonical: 'istanbul',
    aliases: ['istanbul', 'constantinople'],
    center: { lat: 41.0082, lng: 28.9784 },
    radiusKm: 55,
    expandedTitleRadiusKm: 90,
  },
];

// Explicit bidirectional alias groups (keep sequels/installments isolated cleanly)
const TITLE_ALIAS_GROUPS: string[][] = [
  ['gta 6', 'gta6', 'gta vi', 'grand theft auto 6', 'grand theft auto vi', 'vice city', 'leonida'],
  ['gta 5', 'gta5', 'gta v', 'grand theft auto 5', 'grand theft auto v', 'los santos'],
  ['gta 4', 'gta4', 'gta iv', 'grand theft auto 4', 'grand theft auto iv', 'liberty city'],
  ['gta san andreas', 'grand theft auto san andreas'],
  ['lotr', 'lord of the rings', 'the lord of the rings'],
  ['hp', 'harry potter'],
  ['znmd', 'zindagi na milegi dobara'],
  ['got', 'game of thrones'],
  ['aot', 'attack on titan'],
  ['rdr2', 'rdr 2', 'red dead redemption 2', 'red dead redemption ii'],
  ['spider man', 'spiderman', 'spider-man'],
  ['3 idiots', 'three idiots'],
  ['2 fast 2 furious', 'fast and furious', 'fast furious'],
];

const STOPWORDS = new Set([
  'i',
  'am',
  'im',
  "i'm",
  'in',
  'at',
  'on',
  'today',
  'tonight',
  'where',
  'are',
  'is',
  'all',
  'want',
  'visit',
  'see',
  'go',
  'real',
  'life',
  'reel',
  'show',
  'me',
  'movies',
  'movie',
  'films',
  'film',
  'shows',
  'series',
  'anime',
  'games',
  'game',
  'spots',
  'spot',
  'locations',
  'location',
  'places',
  'place',
  'shot',
  'filmed',
  'here',
  'there',
  'can',
  'walk',
  'walking',
  'route',
  'trip',
  'plan',
  'guide',
  'around',
  'near',
  'the',
  'and',
  'or',
  'for',
  'to',
  'a',
  'an',
  'of',
  'with',
  'set',
  'best',
  'top',
  'find',
  'some',
  'any',
]);

export function normalizeText(value: string | undefined | null): string {
  return (value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const al = a.length;
  const bl = b.length;
  if (Math.abs(al - bl) > 2) return 3;
  if (al === 0) return bl;
  if (bl === 0) return al;

  let prev = new Array<number>(bl + 1);
  let curr = new Array<number>(bl + 1);
  for (let j = 0; j <= bl; j += 1) prev[j] = j;

  for (let i = 1; i <= al; i += 1) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= bl; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > 2) return 3;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[bl];
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWordMatch(haystackNorm: string, phraseNorm: string): boolean {
  if (!haystackNorm || !phraseNorm) return false;
  if (haystackNorm === phraseNorm) return true;
  return new RegExp(`\\b${escapeRegExp(phraseNorm)}\\b`, 'i').test(haystackNorm);
}

export function resolveMetroConfig(cityRaw?: string | null): MetroConfig | null {
  const norm = normalizeText(cityRaw);
  if (!norm) return null;

  for (const metro of METRO_AREAS) {
    if (metro.canonical === norm || metro.aliases.some((a) => normalizeText(a) === norm)) {
      return metro;
    }
  }

  // Fuzzy match for spelling mistakes (e.g., "Maimi" -> "Miami", "Tokio" -> "Tokyo", "Paries" -> "Paris")
  if (norm.length >= 4) {
    const normSorted = norm.split('').sort().join('');
    let bestMetro: MetroConfig | null = null;
    let bestDist = 3;
    for (const metro of METRO_AREAS) {
      const candidates = [metro.canonical, ...metro.aliases];
      for (const cand of candidates) {
        const candNorm = normalizeText(cand);
        if (candNorm.includes(' ')) continue;
        if (candNorm.length < 4) continue;
        const d = editDistance(norm, candNorm);
        const isPureTransposition =
          d === 2 &&
          norm.length === candNorm.length &&
          normSorted === candNorm.split('').sort().join('');
        const isLongTypo = d === 2 && candNorm.length >= 9;
        const allowed = d <= 1 || isPureTransposition || isLongTypo;
        if (allowed && d < bestDist) {
          bestDist = d;
          bestMetro = metro;
        }
      }
    }
    if (bestMetro) return bestMetro;
  }

  return null;
}

export function resolveCityNameWithTypos(rawText: string): string | null {
  const direct = resolveMetroConfig(rawText);
  if (direct) return direct.canonical;

  const norm = normalizeText(rawText);
  if (!norm) return null;

  // Check multi-word aliases inside prompt first
  for (const metro of METRO_AREAS) {
    for (const alias of metro.aliases) {
      const aliasNorm = normalizeText(alias);
      if (hasWordMatch(norm, aliasNorm)) {
        return metro.canonical;
      }
    }
  }

  // Fuzzy token check (handles "I am in Maimi", "visiting Lodon", "in Tokio", "Paries")
  const words = norm.split(/\s+/);
  for (const w of words) {
    if (w.length < 4 || STOPWORDS.has(w)) continue;
    const fuzzy = resolveMetroConfig(w);
    if (fuzzy) return fuzzy.canonical;
  }

  return null;
}

function expandTitleAliases(titleQuery: string): string[] {
  const norm = normalizeText(titleQuery);
  if (!norm) return [];
  const expanded = new Set<string>([norm]);
  for (const group of TITLE_ALIAS_GROUPS) {
    const normGroup = group.map(normalizeText);
    if (normGroup.some((item) => item === norm || hasWordMatch(norm, item))) {
      for (const item of normGroup) expanded.add(item);
    }
  }
  return [...expanded];
}

export function extractDeterministicCriteriaFromPrompt(
  prompt: string,
  allLocations?: FilmingLocation[]
): ScoutSearchCriteria {
  const norm = normalizeText(prompt);
  const mediaTypes = new Set<MediaType>();

  if (/\b(anime|manga|ghibli|shinkai)\b/.test(norm)) mediaTypes.add('anime');
  if (/\b(tv|series|show|shows|sitcom)\b/.test(norm)) mediaTypes.add('tv');
  if (/\b(games|video game|videogame)\b/.test(norm)) mediaTypes.add('game');
  if (/\b(movies|movie|films|film|cinema)\b/.test(norm)) mediaTypes.add('movie');

  // 1. Resolve city (with typo tolerance e.g. Maimi -> Miami)
  let city = resolveCityNameWithTypos(norm);

  // Also detect unknown explicit city names after prepositions like "in Atlantis"
  if (!city) {
    const prepMatch = norm.match(/\b(?:in|around|near|visiting)\s+([a-z][a-z\s]{2,24}?)(?:\s+(?:today|tonight|area|where|and|for|with|on|$))/);
    if (prepMatch?.[1]) {
      const candidateWords = prepMatch[1]
        .trim()
        .split(/\s+/)
        .filter((w) => !STOPWORDS.has(w));
      if (candidateWords.length > 0 && candidateWords.length <= 3) {
        const cand = candidateWords.join(' ');
        city = resolveCityNameWithTypos(cand) ?? cand;
      }
    }
  }

  // 2. Extract specific titleQuery if present (aliases first, then phrasing patterns, then dataset titles)
  let titleQuery: string | null = null;
  for (const group of TITLE_ALIAS_GROUPS) {
    const matched = group.find((alias) => hasWordMatch(norm, normalizeText(alias)));
    if (matched) {
      titleQuery = matched;
      break;
    }
  }

  if (!titleQuery && allLocations && allLocations.length > 0) {
    const seenTitles = new Set<string>();
    let bestTitle: string | null = null;
    for (const loc of allLocations) {
      const tNorm = normalizeText(loc.movieTitle);
      if (tNorm.length < 4 || seenTitles.has(tNorm)) continue;
      seenTitles.add(tNorm);
      if (hasWordMatch(norm, tNorm)) {
        if (!bestTitle || tNorm.length > bestTitle.length) {
          bestTitle = loc.movieTitle;
        }
      }
    }
    if (bestTitle) titleQuery = bestTitle;
  }

  if (!titleQuery) {
    const quoted = prompt.match(/["“]([^"”]{2,60})["”]/);
    if (quoted?.[1]) {
      titleQuery = quoted[1].trim();
    } else {
      const titlePattern = norm.match(
        /\b(?:all the|for|from|of|about|me)\s+([a-z0-9\s]{3,40}?)\s+(?:locations|location|spots|spot|places|filming|scenes)\b/
      );
      if (titlePattern?.[1]) {
        const cleaned = titlePattern[1]
          .split(/\s+/)
          .filter((w) => !STOPWORDS.has(w) && (!city || w !== normalizeText(city)))
          .join(' ')
          .trim();
        if (cleaned.length >= 3) {
          titleQuery = cleaned;
        }
      }
    }
  }

  const cityTokens = city ? normalizeText(city).split(/\s+/) : [];
  const tokens = norm
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t) && !cityTokens.includes(t));

  return {
    city: city ?? null,
    country: null,
    titleQuery,
    mediaTypes: mediaTypes.size > 0 ? [...mediaTypes] : null,
    queryText: tokens.join(' ') || null,
    intent: /\b(route|plan|itinerary|order|optimize|walking tour)\b/.test(norm)
      ? 'plan_route'
      : 'list_locations',
    wantsReelLifeNote: /\b(set in|story|fictional|stand-in|pretend)\b/.test(norm),
  };
}

export function toScoutSelectableLocation(
  loc: FilmingLocation
): ScoutSelectableLocation {
  return {
    location_id: loc.id,
    title: loc.movieTitle,
    releaseYear: loc.releaseYear,
    mediaType: normalizeMediaType(loc.mediaType),
    city: loc.realCity,
    country: loc.realCountry,
    realSpot: loc.realSpot,
    movieSetting: loc.fictionalLocation || loc.movieSetting,
    shotDiffersFromSet: Boolean(loc.shotDiffersFromSet || loc.isStandIn),
    sceneNote: loc.sceneNote || `${loc.realSpot}, ${loc.realCity}`,
    visitorTip: loc.visitorTip,
    lat: loc.lat,
    lng: loc.lng,
    posterUrl: loc.tmdbPosterUrl ?? loc.proofImageUrl ?? loc.wikidataImageUrl ?? null,
  };
}

function matchesCityOrMetro(
  loc: FilmingLocation,
  cityRaw: string,
  hasTitleContext: boolean
): { matched: boolean; isExactCity: boolean } {
  const normCityQuery = normalizeText(cityRaw);
  const metro = resolveMetroConfig(cityRaw);
  const hayCity = normalizeText(loc.realCity);
  const hayCountry = normalizeText(loc.realCountry);
  const haySpot = normalizeText(loc.realSpot);
  const hayScene = normalizeText(loc.sceneNote);

  if (metro) {
    const isExactCity = hayCity === metro.canonical || hayCity === normCityQuery;
    if (isExactCity) return { matched: true, isExactCity: true };

    const aliasMatched = metro.aliases.some((alias) => {
      const aNorm = normalizeText(alias);
      return (
        hayCity === aNorm ||
        hasWordMatch(hayCity, aNorm) ||
        hasWordMatch(haySpot, aNorm)
      );
    });
    if (aliasMatched) return { matched: true, isExactCity: false };

    // Coordinate-radius metro match (80 km normally, 160 km when paired with a title like GTA 6)
    const maxKm = hasTitleContext ? metro.expandedTitleRadiusKm : metro.radiusKm;
    if (haversineDistanceKm(metro.center, loc) <= maxKm) {
      return { matched: true, isExactCity: false };
    }
    return { matched: false, isExactCity: false };
  }

  // Generic (non-preset) city name + fuzzy tolerance for <=2 edits on >=5 chars
  if (
    hayCity === normCityQuery ||
    hasWordMatch(hayCity, normCityQuery) ||
    hasWordMatch(haySpot, normCityQuery) ||
    hayCountry === normCityQuery
  ) {
    return { matched: true, isExactCity: hayCity === normCityQuery };
  }

  if (normCityQuery.length >= 5) {
    const cityWords = `${hayCity} ${haySpot}`.split(/\s+/);
    for (const w of cityWords) {
      if (w.length >= 5 && editDistance(normCityQuery, w) <= 2) {
        return { matched: true, isExactCity: false };
      }
    }
  }

  // Do not match random cities inside sceneNote when city filter is non-metro
  void hayScene;
  return { matched: false, isExactCity: false };
}

function matchesTitleQuery(loc: FilmingLocation, titleQuery: string): boolean {
  const aliases = expandTitleAliases(titleQuery);
  const hayTitle = normalizeText(loc.movieTitle);
  const haySetting = normalizeText(loc.fictionalLocation || loc.movieSetting);

  for (const alias of aliases) {
    if (!alias) continue;
    if (hayTitle === alias) return true;
    if (alias.length >= 4 && hasWordMatch(hayTitle, alias)) return true;
    if (
      (alias === 'vice city' || alias === 'leonida' || alias === 'los santos' || alias === 'liberty city') &&
      hasWordMatch(haySetting, alias)
    ) {
      return true;
    }
  }

  // Token overlap + light fuzzy match on title (avoiding numeric-edition mismatches like 5 vs 6)
  const qNorm = normalizeText(titleQuery);
  const qTokens = qNorm.split(/\s+/).filter((t) => t.length >= 2 && !STOPWORDS.has(t));
  if (qTokens.length >= 2) {
    const allPresent = qTokens.every((tok) => hasWordMatch(hayTitle, tok));
    if (allPresent) return true;
  }

  if (qNorm.length >= 5 && editDistance(qNorm, hayTitle) <= 2) {
    return true;
  }

  return false;
}

function scoreLocationRichness(
  loc: FilmingLocation,
  isExactCity: boolean
): number {
  let score = isExactCity ? 50 : 15;
  if (!loc.id.startsWith('wd-')) score += 30;
  if (loc.realSpot && normalizeText(loc.realSpot) !== normalizeText(loc.realCity)) {
    score += 18;
  }
  if (loc.sceneNote && loc.sceneNote.length > 40) score += 10;
  if (loc.tmdbPosterUrl || loc.proofImageUrl) score += 6;
  score += Math.min(8, Math.max(0, Math.floor((loc.releaseYear - 1960) / 10)));
  return score;
}

function sortAndDedup(
  items: Array<{ loc: FilmingLocation; score: number }>,
  limit: number
): ScoutSelectableLocation[] {
  const sorted = [...items].sort(
    (a, b) => b.score - a.score || b.loc.releaseYear - a.loc.releaseYear
  );
  const seen = new Set<string>();
  const out: ScoutSelectableLocation[] = [];
  for (const item of sorted) {
    const key = `${normalizeText(item.loc.movieTitle)}::${normalizeText(item.loc.realSpot)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(toScoutSelectableLocation(item.loc));
    if (out.length >= limit) break;
  }
  return out;
}

export function searchFilmingLocationsWithTier(
  locations: FilmingLocation[],
  criteria: ScoutSearchCriteria,
  userCoords?: LatLngPoint | null,
  limit = 20
): ScoutSearchResult {
  const rawCity = criteria.city?.trim() || null;
  const resolvedMetro = rawCity ? resolveMetroConfig(rawCity) : null;
  const resolvedCity = resolvedMetro ? resolvedMetro.canonical : rawCity;
  const resolvedTitle = criteria.titleQuery?.trim() || null;

  const normCountry = normalizeText(criteria.country);
  const allowedTypes =
    criteria.mediaTypes && criteria.mediaTypes.length > 0
      ? new Set(criteria.mediaTypes.map((t) => normalizeMediaType(t)))
      : null;

  const visible = locations.filter((loc) => !loc.isHidden);

  const passesMediaType = (loc: FilmingLocation) =>
    !allowedTypes || allowedTypes.has(normalizeMediaType(loc.mediaType));

  // TIER A: Exact intent — matchesCityOrMetro AND matchesTitle (when both exist)
  if (resolvedCity && resolvedTitle) {
    const tierA: Array<{ loc: FilmingLocation; score: number }> = [];
    for (const loc of visible) {
      if (!passesMediaType(loc)) continue;
      if (!matchesTitleQuery(loc, resolvedTitle)) continue;
      const cityHit = matchesCityOrMetro(loc, resolvedCity, true);
      if (!cityHit.matched) continue;
      tierA.push({ loc, score: scoreLocationRichness(loc, cityHit.isExactCity) + 100 });
    }
    if (tierA.length > 0) {
      return {
        selectableLocations: sortAndDedup(tierA, limit),
        matchTier: 'exact',
        resolvedCity,
        resolvedTitle,
      };
    }
  }

  // TIER B: Title-only (if Tier A returned 0, or only titleQuery was asked)
  if (resolvedTitle) {
    const tierB: Array<{ loc: FilmingLocation; score: number }> = [];
    for (const loc of visible) {
      if (!passesMediaType(loc)) continue;
      if (!matchesTitleQuery(loc, resolvedTitle)) continue;
      tierB.push({ loc, score: scoreLocationRichness(loc, false) + 60 });
    }
    if (tierB.length > 0) {
      return {
        selectableLocations: sortAndDedup(tierB, limit),
        matchTier: resolvedCity ? 'title_only' : 'exact',
        resolvedCity,
        resolvedTitle,
      };
    }
  }

  // TIER C: City-only (if no titleQuery OR Tier A & B returned 0)
  if (resolvedCity) {
    const cityTokenList = normalizeText(resolvedCity).split(/\s+/);
    const extraTokens = normalizeText(criteria.queryText)
      .split(/\s+/)
      .filter(
        (t) =>
          t.length >= 2 &&
          !STOPWORDS.has(t) &&
          !cityTokenList.includes(t) &&
          (!resolvedTitle || !normalizeText(resolvedTitle).includes(t))
      );

    const expandedExtra = new Set<string>(extraTokens);
    if (expandedExtra.has('spy')) {
      ['espionage', 'thriller', 'bond', 'mi6', 'agent', 'mission'].forEach((t) =>
        expandedExtra.add(t)
      );
    }
    if (expandedExtra.has('sci') || expandedExtra.has('scifi')) {
      ['science', 'fiction', 'cyberpunk', 'space', 'future'].forEach((t) =>
        expandedExtra.add(t)
      );
    }

    const tierC: Array<{ loc: FilmingLocation; score: number }> = [];
    for (const loc of visible) {
      if (!passesMediaType(loc)) continue;
      const cityHit = matchesCityOrMetro(loc, resolvedCity, false);
      if (!cityHit.matched) continue;

      let extraScore = 0;
      if (expandedExtra.size > 0 && !resolvedTitle) {
        const hay = normalizeText(
          `${loc.movieTitle} ${loc.realSpot} ${loc.fictionalLocation || loc.movieSetting} ${loc.genres.join(' ')} ${loc.sceneNote}`
        );
        for (const tok of expandedExtra) {
          if (hay.includes(tok)) extraScore += 14;
        }
      }

      tierC.push({
        loc,
        score: scoreLocationRichness(loc, cityHit.isExactCity) + extraScore,
      });
    }

    if (tierC.length > 0) {
      return {
        selectableLocations: sortAndDedup(tierC, limit),
        matchTier: 'city_only',
        resolvedCity,
        resolvedTitle,
      };
    }

    // Requested city explicitly not found anywhere -> Tier D (NEVER dump all movies/games globally!)
    return {
      selectableLocations: [],
      matchTier: 'none',
      resolvedCity,
      resolvedTitle,
    };
  }

  // If titleQuery was requested without a city and wasn't found -> Tier D (empty, never dump all!)
  if (resolvedTitle) {
    return {
      selectableLocations: [],
      matchTier: 'none',
      resolvedCity,
      resolvedTitle,
    };
  }

  // Country or keyword search without explicit city/title
  const queryTokens = normalizeText(criteria.queryText)
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));

  if (!normCountry && queryTokens.length === 0) {
    if (userCoords) {
      const nearby: Array<{ loc: FilmingLocation; score: number }> = [];
      for (const loc of visible) {
        if (!passesMediaType(loc)) continue;
        const dist = haversineDistanceKm(userCoords, loc);
        if (dist <= 150) {
          nearby.push({
            loc,
            score: Math.round(60 - dist / 3) + scoreLocationRichness(loc, true),
          });
        }
      }
      if (nearby.length > 0) {
        return {
          selectableLocations: sortAndDedup(nearby, limit),
          matchTier: 'query_only',
          resolvedCity: null,
          resolvedTitle: null,
        };
      }
    }
    return {
      selectableLocations: [],
      matchTier: 'none',
      resolvedCity: null,
      resolvedTitle: null,
    };
  }

  const queryMatches: Array<{ loc: FilmingLocation; score: number }> = [];
  for (const loc of visible) {
    if (!passesMediaType(loc)) continue;
    const hayCountry = normalizeText(loc.realCountry);
    const hayAll = normalizeText(
      `${loc.movieTitle} ${loc.realSpot} ${loc.realCity} ${loc.realCountry} ${loc.fictionalLocation || loc.movieSetting} ${loc.genres.join(' ')} ${loc.sceneNote}`
    );

    if (normCountry && !hayCountry.includes(normCountry) && !hayAll.includes(normCountry)) {
      continue;
    }

    let tokenHits = 0;
    for (const tok of queryTokens) {
      if (hasWordMatch(hayAll, tok)) tokenHits += 1;
    }
    if (queryTokens.length > 0 && tokenHits === 0) continue;

    queryMatches.push({
      loc,
      score: tokenHits * 20 + scoreLocationRichness(loc, false),
    });
  }

  if (queryMatches.length === 0) {
    return {
      selectableLocations: [],
      matchTier: 'none',
      resolvedCity: null,
      resolvedTitle: null,
    };
  }

  return {
    selectableLocations: sortAndDedup(queryMatches, limit),
    matchTier: 'query_only',
    resolvedCity: null,
    resolvedTitle: null,
  };
}

export function searchFilmingLocations(
  locations: FilmingLocation[],
  criteria: ScoutSearchCriteria,
  userCoords?: LatLngPoint | null,
  limit = 20
): ScoutSelectableLocation[] {
  return searchFilmingLocationsWithTier(locations, criteria, userCoords, limit)
    .selectableLocations;
}
