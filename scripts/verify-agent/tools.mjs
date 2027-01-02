const EARTH_RADIUS_KM = 6371;
const DUPLICATE_RADIUS_KM = 0.025; // 25 meters
const NOMINATIM_MIN_GAP_MS = 16_000; // >= 16s between public Nominatim calls (<4 req/min)

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let lastNominatimRequestAt = 0;
const coordResultCache = new Map();
const titleMetadataCache = new Map();

// Max 2 concurrent requests to Wikimedia / TMDB endpoints
let activeMetaRequests = 0;
const metaQueue = [];

async function withMetadataSemaphore(fn) {
  if (activeMetaRequests >= 2) {
    await new Promise((resolve) => metaQueue.push(resolve));
  }
  activeMetaRequests += 1;
  try {
    return await fn();
  } finally {
    activeMetaRequests -= 1;
    const next = metaQueue.shift();
    if (next) next();
  }
}

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const COUNTRY_TO_ISO = {
  'united states': 'us',
  'united states of america': 'us',
  usa: 'us',
  us: 'us',
  'united kingdom': 'gb',
  uk: 'gb',
  'great britain': 'gb',
  england: 'gb',
  scotland: 'gb',
  wales: 'gb',
  'northern ireland': 'gb',
  gb: 'gb',
  taiwan: 'tw',
  'republic of china': 'tw',
  tw: 'tw',
  japan: 'jp',
  jp: 'jp',
  croatia: 'hr',
  hrvatska: 'hr',
  hr: 'hr',
  india: 'in',
  bharat: 'in',
  in: 'in',
  france: 'fr',
  fr: 'fr',
  italy: 'it',
  italia: 'it',
  it: 'it',
  germany: 'de',
  deutschland: 'de',
  de: 'de',
  spain: 'es',
  espana: 'es',
  es: 'es',
  canada: 'ca',
  ca: 'ca',
  australia: 'au',
  au: 'au',
  'new zealand': 'nz',
  aotearoa: 'nz',
  nz: 'nz',
  'south korea': 'kr',
  'republic of korea': 'kr',
  korea: 'kr',
  kr: 'kr',
  china: 'cn',
  'peoples republic of china': 'cn',
  cn: 'cn',
  'hong kong': 'hk',
  hk: 'hk',
  czechia: 'cz',
  'czech republic': 'cz',
  cz: 'cz',
  netherlands: 'nl',
  'the netherlands': 'nl',
  holland: 'nl',
  nl: 'nl',
  turkey: 'tr',
  turkiye: 'tr',
  tr: 'tr',
  mexico: 'mx',
  mx: 'mx',
  brazil: 'br',
  brasil: 'br',
  br: 'br',
  ireland: 'ie',
  'republic of ireland': 'ie',
  ie: 'ie',
  iceland: 'is',
  is: 'is',
  norway: 'no',
  norge: 'no',
  no: 'no',
  sweden: 'se',
  sverige: 'se',
  se: 'se',
  denmark: 'dk',
  danmark: 'dk',
  dk: 'dk',
  finland: 'fi',
  suomi: 'fi',
  fi: 'fi',
  austria: 'at',
  osterreich: 'at',
  at: 'at',
  switzerland: 'ch',
  schweiz: 'ch',
  suisse: 'ch',
  ch: 'ch',
  belgium: 'be',
  belgique: 'be',
  belgie: 'be',
  be: 'be',
  portugal: 'pt',
  pt: 'pt',
  greece: 'gr',
  hellas: 'gr',
  gr: 'gr',
  poland: 'pl',
  polska: 'pl',
  pl: 'pl',
  hungary: 'hu',
  magyarorszag: 'hu',
  hu: 'hu',
  romania: 'ro',
  ro: 'ro',
  russia: 'ru',
  'russian federation': 'ru',
  ru: 'ru',
  thailand: 'th',
  th: 'th',
  vietnam: 'vn',
  'viet nam': 'vn',
  vn: 'vn',
  indonesia: 'id',
  id: 'id',
  philippines: 'ph',
  ph: 'ph',
  singapore: 'sg',
  sg: 'sg',
  malaysia: 'my',
  my: 'my',
  'south africa': 'za',
  za: 'za',
  morocco: 'ma',
  ma: 'ma',
  egypt: 'eg',
  eg: 'eg',
  jordan: 'jo',
  jo: 'jo',
  'united arab emirates': 'ae',
  uae: 'ae',
  ae: 'ae',
  argentina: 'ar',
  ar: 'ar',
  colombia: 'co',
  co: 'co',
  peru: 'pe',
  pe: 'pe',
  chile: 'cl',
  cl: 'cl',
  ukraine: 'ua',
  ua: 'ua',
};

const CITY_METRO_ALIASES = {
  atlanta: [
    'atlanta',
    'stockbridge',
    'henry county',
    'fulton county',
    'dekalb county',
    'cobb county',
    'clayton county',
    'fayette county',
    'decatur',
    'marietta',
    'conyers',
    'covington',
    'senoia',
    'fayetteville',
    'peachtree city',
    'stone mountain',
  ],
  'new taipei': [
    'new taipei',
    'new taipei city',
    'ruifang',
    'jiufen',
    'shifen',
    'pingxi',
    'tamsui',
    'banqiao',
  ],
  tokyo: [
    'tokyo',
    'shinjuku',
    'shibuya',
    'chiyoda',
    'minato',
    'taito',
    'toshima',
    'sumida',
    'koto',
    'meguro',
    'setagaya',
    'nakano',
    'yotsuya',
    'akihabara',
  ],
  kamakura: [
    'kamakura',
    'kanagawa',
    'shonan',
    'kamakurakokomae',
    'enoshima',
    'fujisawa',
  ],
  'los angeles': [
    'los angeles',
    'los angeles county',
    'hollywood',
    'west hollywood',
    'beverly hills',
    'burbank',
    'glendale',
    'pasadena',
    'santa monica',
    'culver city',
    'malibu',
    'universal city',
    'studio city',
    'venice',
  ],
  'new york': [
    'new york',
    'new york city',
    'nyc',
    'manhattan',
    'brooklyn',
    'queens',
    'bronx',
    'staten island',
    'new york county',
    'kings county',
    'bronx county',
    'queens county',
    'richmond county',
    'yonkers',
  ],
  london: [
    'london',
    'greater london',
    'city of london',
    'westminster',
    'city of westminster',
    'camden',
    'greenwich',
    'lambeth',
    'southwark',
    'hackney',
    'islington',
    'kensington',
    'chelsea',
    'hammersmith',
    'tower hamlets',
    'richmond',
    'croydon',
  ],
  paris: [
    'paris',
    'ile de france',
    'montmartre',
    'saint denis',
    'boulogne billancourt',
    'neuilly sur seine',
    'vincennes',
    'versailles',
  ],
  vancouver: [
    'vancouver',
    'metro vancouver',
    'burnaby',
    'richmond',
    'surrey',
    'north vancouver',
    'west vancouver',
    'new westminster',
    'coquitlam',
  ],
  toronto: [
    'toronto',
    'mississauga',
    'etobicoke',
    'scarborough',
    'north york',
    'brampton',
    'markham',
  ],
  miami: [
    'miami',
    'miami beach',
    'south beach',
    'coral gables',
    'miami dade',
    'hialeah',
    'key biscayne',
    'wynwood',
  ],
  'miami beach': [
    'miami beach',
    'south beach',
    'miami',
    'miami dade',
  ],
  dubrovnik: [
    'dubrovnik',
    'dubrovnik neretva',
    'grad dubrovnik',
  ],
  albuquerque: [
    'albuquerque',
    'bernalillo',
    'rio rancho',
  ],
  chicago: [
    'chicago',
    'cook county',
    'evanston',
    'oak park',
  ],
  'san francisco': [
    'san francisco',
    'oakland',
    'berkeley',
    'sausalito',
    'marin county',
    'san mateo',
  ],
  rome: [
    'rome',
    'roma',
    'citta metropolitana di roma',
  ],
  seoul: [
    'seoul',
    'gangnam',
    'mapo',
    'jongno',
    'itaewon',
    'yongsan',
    'yeouido',
  ],
  mumbai: [
    'mumbai',
    'bombay',
    'bandra',
    'juhu',
    'goregaon',
    'thane',
    'navi mumbai',
  ],
};

export function getCityAliases(cityName) {
  const norm = normalizeText(cityName);
  if (!norm) return [];
  const aliasSet = new Set([norm]);
  for (const [hub, aliases] of Object.entries(CITY_METRO_ALIASES)) {
    const normHub = normalizeText(hub);
    const normAliases = aliases.map(normalizeText);
    if (norm === normHub || normAliases.includes(norm)) {
      aliasSet.add(normHub);
      for (const a of normAliases) aliasSet.add(a);
    }
  }
  return [...aliasSet];
}

function resolveCountryIso(rawCountry) {
  const rawLower = String(rawCountry ?? '').trim().toLowerCase();
  if (!rawLower) return null;
  if (rawLower === '台灣' || rawLower === '臺灣') return 'tw';
  if (rawLower === '日本') return 'jp';

  const norm = normalizeText(rawLower);
  if (!norm) return null;
  if (COUNTRY_TO_ISO[norm]) return COUNTRY_TO_ISO[norm];
  return null;
}

function countriesMatch(claimed, resolvedCountry, resolvedCountryCode, resolvedFormatted) {
  const claimedIso = resolveCountryIso(claimed);
  const resolvedIso =
    (resolvedCountryCode ? String(resolvedCountryCode).trim().toLowerCase() : null) ||
    resolveCountryIso(resolvedCountry);

  if (claimedIso && resolvedIso) {
    if (claimedIso === resolvedIso) return true;
    const normFull = normalizeText(`${resolvedCountry ?? ''} ${resolvedFormatted ?? ''}`);
    if (claimedIso === 'hk' && resolvedIso === 'cn' && normFull.includes('hong kong')) {
      return true;
    }
    if (claimedIso === 'tw' && resolvedIso === 'cn' && normFull.includes('taiwan')) {
      return true;
    }
    return false;
  }

  const a = normalizeText(claimed);
  const b = normalizeText(resolvedCountry);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

function evaluateCoordMatch(base, pin) {
  if (base.isOceanOrUnresolved || (!base.resolvedCountry && !base.resolvedCountryCode)) {
    return {
      ...base,
      countryMatchesClaimed: false,
      cityMatchesClaimed: false,
      cityMatchType: 'none',
      conflictReason:
        base.conflictReason ||
        'Coordinates did not resolve to any land country (possible ocean drop).',
    };
  }

  const claimedCountry = normalizeText(pin.realCountry);
  const genericCountry =
    !claimedCountry || claimedCountry === 'community' || claimedCountry === 'community spot';

  const countryMatches = genericCountry
    ? true
    : countriesMatch(
        pin.realCountry,
        base.resolvedCountry,
        base.resolvedCountryCode,
        base.resolvedFormatted
      );

  const normResolvedCity = normalizeText(base.resolvedCity);
  const normResolvedFull = normalizeText(
    `${base.resolvedName ?? ''} ${base.resolvedCity ?? ''} ${base.resolvedDistrict ?? ''} ${base.resolvedCounty ?? ''} ${base.resolvedState ?? ''} ${base.resolvedFormatted ?? ''}`
  );
  const normClaimedCity = normalizeText(pin.realCity);

  let cityMatches = false;
  let cityMatchType = 'none';

  if (!normClaimedCity) {
    cityMatches = true;
    cityMatchType = 'exact';
  } else if (
    normResolvedFull.includes(normClaimedCity) ||
    (normResolvedCity && normClaimedCity.includes(normResolvedCity))
  ) {
    cityMatches = true;
    cityMatchType = 'exact';
  } else {
    const cityAliases = getCityAliases(pin.realCity);
    if (cityAliases.some((alias) => alias && normResolvedFull.includes(alias))) {
      cityMatches = true;
      cityMatchType = 'metro';
    }
  }

  let conflictReason = null;
  if (!countryMatches) {
    conflictReason = `Coordinates resolve to ${base.resolvedCountry ?? base.resolvedCountryCode} (${base.resolvedCity ?? 'unknown city'}), conflicting with claimed country "${pin.realCountry}".`;
  }

  return {
    ...base,
    countryMatchesClaimed: countryMatches,
    cityMatchesClaimed: cityMatches,
    cityMatchType,
    conflictReason,
  };
}

/**
 * Tool A: Reverse-geocode (lat, lng) using Geoapify (primary) or rate-limited Nominatim fallback.
 * Strictly prohibits Google Maps / Street View / Places APIs.
 */
export async function checkCoordinates(pin, config, options = {}) {
  if (
    !Number.isFinite(pin.lat) ||
    !Number.isFinite(pin.lng) ||
    pin.lat < -85 ||
    pin.lat > 85 ||
    pin.lng < -180 ||
    pin.lng > 180
  ) {
    return {
      provider: 'geometry_guard',
      validGeometry: false,
      isNullIsland: false,
      isOceanOrUnresolved: true,
      resolvedCountry: null,
      resolvedCountryCode: null,
      resolvedState: null,
      resolvedCity: null,
      resolvedFormatted: null,
      countryMatchesClaimed: false,
      cityMatchesClaimed: false,
      conflictReason: 'Latitude/longitude out of valid map bounds.',
    };
  }

  if (Math.abs(pin.lat) < 0.1 && Math.abs(pin.lng) < 0.1) {
    return {
      provider: 'geometry_guard',
      validGeometry: true,
      isNullIsland: true,
      isOceanOrUnresolved: true,
      resolvedCountry: null,
      resolvedCountryCode: null,
      resolvedState: null,
      resolvedCity: null,
      resolvedFormatted: null,
      countryMatchesClaimed: false,
      cityMatchesClaimed: false,
      conflictReason: 'Coordinates sit near (0, 0) Null Island in the Gulf of Guinea.',
    };
  }

  const cacheKey = `${pin.lat.toFixed(4)},${pin.lng.toFixed(4)}`;
  if (!options.force) {
    const cached = coordResultCache.get(cacheKey) || options.cachedCoord || null;
    if (cached && cached.provider !== 'unavailable') {
      return evaluateCoordMatch({ ...cached, provider: 'cache' }, pin);
    }
  }

  // Primary: Geoapify Reverse Geocoding (free 3,000 credits/day)
  if (config.geoapifyApiKey) {
    try {
      const url = `https://api.geoapify.com/v1/geocode/reverse?lat=${encodeURIComponent(
        pin.lat
      )}&lon=${encodeURIComponent(pin.lng)}&lang=en&format=json&apiKey=${encodeURIComponent(
        config.geoapifyApiKey
      )}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': config.userAgent,
          Accept: 'application/json',
          'Accept-Language': 'en',
        },
        signal: AbortSignal.timeout(10_000),
      });

      if (res.ok) {
        const data = await res.json();
        const first = data?.results?.[0];
        if (!first) {
          const oceanResult = evaluateCoordMatch(
            {
              provider: 'geoapify',
              validGeometry: true,
              isNullIsland: false,
              isOceanOrUnresolved: true,
              resolvedCountry: null,
              resolvedCountryCode: null,
              resolvedState: null,
              resolvedCounty: null,
              resolvedDistrict: null,
              resolvedCity: null,
              resolvedName: null,
              resolvedFormatted: null,
              countryMatchesClaimed: false,
              cityMatchesClaimed: false,
              conflictReason: 'No reverse-geocoded landmass/country found (likely ocean or uninhabited water).',
            },
            pin
          );
          coordResultCache.set(cacheKey, oceanResult);
          return oceanResult;
        }

        const resolvedCountry = first.country ? String(first.country) : null;
        const resolvedCity =
          String(first.city || first.town || first.village || first.county || first.state || '') ||
          null;
        const result = evaluateCoordMatch(
          {
            provider: 'geoapify',
            validGeometry: true,
            isNullIsland: false,
            isOceanOrUnresolved: !resolvedCountry && !first.country_code,
            resolvedCountry,
            resolvedCountryCode: first.country_code
              ? String(first.country_code).toLowerCase()
              : null,
            resolvedState: first.state ? String(first.state) : null,
            resolvedCounty: first.county ? String(first.county) : null,
            resolvedDistrict: first.district || first.suburb ? String(first.district || first.suburb) : null,
            resolvedCity,
            resolvedName: first.name ? String(first.name) : null,
            resolvedFormatted: first.formatted ? String(first.formatted) : null,
            countryMatchesClaimed: null,
            cityMatchesClaimed: null,
            conflictReason: null,
          },
          pin
        );
        coordResultCache.set(cacheKey, result);
        return result;
      }
    } catch {
      // Fall through cleanly to Nominatim or unavailable
    }
  }

  // Fallback: Nominatim public server under strict policy (>= 16s sleep, single-threaded, User-Agent)
  if (!options.noNominatim) {
    const elapsed = Date.now() - lastNominatimRequestAt;
    if (lastNominatimRequestAt > 0 && elapsed < NOMINATIM_MIN_GAP_MS) {
      await sleep(NOMINATIM_MIN_GAP_MS - elapsed);
    }
    lastNominatimRequestAt = Date.now();

    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        pin.lat
      )}&lon=${encodeURIComponent(pin.lng)}&zoom=14&addressdetails=1&accept-language=en`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': config.userAgent,
          Accept: 'application/json',
          'Accept-Language': 'en',
        },
        signal: AbortSignal.timeout(12_000),
      });

      if (res.ok) {
        const data = await res.json();
        if (data?.error || (!data?.address?.country && !data?.address?.country_code)) {
          const oceanResult = evaluateCoordMatch(
            {
              provider: 'nominatim',
              validGeometry: true,
              isNullIsland: false,
              isOceanOrUnresolved: true,
              resolvedCountry: null,
              resolvedCountryCode: null,
              resolvedState: null,
              resolvedCounty: null,
              resolvedDistrict: null,
              resolvedCity: null,
              resolvedName: data?.name ?? null,
              resolvedFormatted: data?.display_name ?? null,
              countryMatchesClaimed: false,
              cityMatchesClaimed: false,
              conflictReason: 'Reverse geocode returned no country (ocean or non-land coordinates).',
            },
            pin
          );
          coordResultCache.set(cacheKey, oceanResult);
          return oceanResult;
        }

        const addr = data.address;
        const resolvedCountry = addr.country ?? null;
        const resolvedCity =
          addr.city ||
          addr.town ||
          addr.village ||
          addr.municipality ||
          addr.city_district ||
          addr.county ||
          addr.state ||
          null;

        const result = evaluateCoordMatch(
          {
            provider: 'nominatim',
            validGeometry: true,
            isNullIsland: false,
            isOceanOrUnresolved: false,
            resolvedCountry,
            resolvedCountryCode: addr.country_code ? String(addr.country_code).toLowerCase() : null,
            resolvedState: addr.state ?? null,
            resolvedCounty: addr.county ?? null,
            resolvedDistrict: addr.city_district || addr.suburb || addr.quarter || null,
            resolvedCity,
            resolvedName: data.name ?? null,
            resolvedFormatted: data.display_name ?? null,
            countryMatchesClaimed: null,
            cityMatchesClaimed: null,
            conflictReason: null,
          },
          pin
        );
        coordResultCache.set(cacheKey, result);
        return result;
      }
    } catch {
      // ignore cleanly
    }
  }

  return {
    provider: 'unavailable',
    validGeometry: true,
    isNullIsland: false,
    isOceanOrUnresolved: false,
    resolvedCountry: null,
    resolvedCountryCode: null,
    resolvedState: null,
    resolvedCity: null,
    resolvedFormatted: null,
    countryMatchesClaimed: null,
    cityMatchesClaimed: null,
    conflictReason: null,
  };
}

/**
 * Tool B: Flag ONLY near-identical same normalized title + same media type within 25m.
 */
export function checkDuplicates(pin, allPins) {
  const normTitle = normalizeText(pin.title);
  const duplicates = [];

  for (const other of allPins) {
    if (other.locationId === pin.locationId) continue;
    if (other.isHidden) continue;
    if (other.mediaType !== pin.mediaType) continue;
    if (normalizeText(other.title) !== normTitle) continue;

    const km = haversineDistanceKm(pin, other);
    if (km <= DUPLICATE_RADIUS_KM) {
      duplicates.push({ id: other.locationId, meters: Math.round(km * 1000) });
    }
  }

  duplicates.sort((a, b) => a.meters - b.meters);

  return {
    hasSameTitleDuplicate: duplicates.length > 0,
    duplicateIds: duplicates.map((d) => d.id),
    closestDuplicateMeters: duplicates[0]?.meters ?? null,
    note:
      duplicates.length > 0
        ? `Found ${duplicates.length} duplicate "${pin.title}" (${pin.mediaType}) pin(s) within ${duplicates[0].meters}m.`
        : 'No duplicate same-title/same-media-type pin within 25m.',
  };
}

const TITLE_ALIAS_RETRIES = [
  [/\bgta\s*(?:vi|6)\b/i, ['Grand Theft Auto VI']],
  [/\bgrand theft auto\s*(?:vi|6)\b/i, ['GTA 6', 'Grand Theft Auto VI']],
  [/\bgta\s*vice city\b/i, ['Grand Theft Auto: Vice City']],
  [/\bgta\s*(?:v|5)\b/i, ['Grand Theft Auto V']],
  [/\blotr\b/i, ['The Lord of the Rings']],
  [/\b3 idiots\b/i, ['Three Idiots', '3 Idiots']],
  [/\bznmd\b/i, ['Zindagi Na Milegi Dobara']],
];

function buildTitleSearchVariants(title) {
  const variants = new Set([title.trim()]);
  for (const [pattern, replacements] of TITLE_ALIAS_RETRIES) {
    if (pattern.test(title)) {
      for (const r of replacements) variants.add(r);
    }
  }
  if (title.includes(':')) {
    variants.add(title.split(':')[0].trim());
  }
  return [...variants].filter((v) => v.length >= 2).slice(0, 4);
}

async function fetchJsonWithRetryAfter(url, headers, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status === 429) {
        if (attempt < retries) {
          const retryAfter = Number(res.headers.get('retry-after') ?? 2);
          const waitMs = Math.min(
            10_000,
            Math.max(1000, (Number.isFinite(retryAfter) ? retryAfter : 2) * 1000)
          );
          await sleep(waitMs);
          continue;
        }
        return null;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch {
      if (attempt < retries) {
        await sleep(1000 * (attempt + 1));
        continue;
      }
      return null;
    }
  }
  return null;
}

/**
 * Tool C: Query TMDB (if key present) + Wikidata & Wikipedia Action/REST API
 * with max 2 concurrent requests, descriptive User-Agent, and Retry-After handling.
 */
export async function lookupTitleMetadata(pin, config) {
  const cacheKey = `${normalizeText(pin.title)}:${pin.mediaType}:${pin.releaseYear ?? ''}`;
  const cached = titleMetadataCache.get(cacheKey);
  if (cached) {
    const spotTokens = normalizeText(`${pin.realSpot} ${pin.realCity}`)
      .split(' ')
      .filter((t) => t.length >= 4);
    const extractNorm = normalizeText(cached.wikipediaMatch?.extract);
    const mentions = cached.wikipediaMatch
      ? spotTokens.some((t) => extractNorm.includes(t))
      : false;
    return {
      ...cached,
      wikipediaMatch: cached.wikipediaMatch
        ? { ...cached.wikipediaMatch, mentionsSpotOrCity: mentions }
        : null,
    };
  }

  return withMetadataSemaphore(async () => {
    const variants = buildTitleSearchVariants(pin.title);
    const sourcesChecked = [];
    const evidenceUrls = [];

    let tmdbMatch = null;
    let wikidataMatch = null;
    let wikipediaMatch = null;

    // 1. TMDB Lookup (when configured, skipped gracefully for video games)
    if (config.tmdbApiKey && pin.mediaType !== 'game') {
      sourcesChecked.push('tmdb');
      const endpoint =
        pin.mediaType === 'tv' || pin.mediaType === 'anime' ? 'search/multi' : 'search/movie';
      for (const variant of variants) {
        const url = `https://api.themoviedb.org/3/${endpoint}?api_key=${encodeURIComponent(
          config.tmdbApiKey
        )}&query=${encodeURIComponent(variant)}&include_adult=false&language=en-US`;
        const data = await fetchJsonWithRetryAfter(url, {
          Accept: 'application/json',
          'User-Agent': config.userAgent,
        });

        const first = data?.results?.find((r) => r.media_type !== 'person');
        if (first) {
          const mt = String(first.media_type || (endpoint.endsWith('movie') ? 'movie' : 'tv'));
          const dateStr = String(first.release_date || first.first_air_date || '');
          const yr = dateStr.length >= 4 ? Number(dateStr.slice(0, 4)) : null;
          const tmdbUrl = `https://www.themoviedb.org/${mt === 'tv' ? 'tv' : 'movie'}/${first.id}`;
          tmdbMatch = {
            id: Number(first.id),
            title: String(first.title || first.name || variant),
            mediaType: mt,
            releaseYear: Number.isInteger(yr) ? yr : null,
            overview: String(first.overview || '').slice(0, 240),
            url: tmdbUrl,
          };
          evidenceUrls.push(tmdbUrl);
          break;
        }
      }
    }

    // 2. Wikidata Entity + P915/P840/P577 Lookup
    sourcesChecked.push('wikidata');
    const wikidataHeaders = {
      Accept: 'application/json',
      'User-Agent': config.userAgent,
    };

    let qid = pin.wikidataQid;
    if (!qid) {
      for (const variant of variants) {
        const searchUrl = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
          variant
        )}&language=en&limit=5&format=json`;
        const sData = await fetchJsonWithRetryAfter(searchUrl, wikidataHeaders);

        const hit =
          sData?.search?.find((item) => {
            const desc = (item.description ?? '').toLowerCase();
            if (pin.mediaType === 'game') return desc.includes('video game') || desc.includes('game');
            if (pin.mediaType === 'tv') return desc.includes('series') || desc.includes('television');
            if (pin.mediaType === 'anime') {
              return (
                desc.includes('anime') ||
                desc.includes('animated') ||
                desc.includes('film') ||
                desc.includes('series')
              );
            }
            return desc.includes('film') || desc.includes('movie') || desc.includes('motion picture');
          }) ?? sData?.search?.[0];

        if (hit?.id) {
          qid = hit.id;
          break;
        }
      }
    }

    if (qid) {
      const entityUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
        qid
      )}&props=labels|descriptions|claims&languages=en&format=json`;
      const eData = await fetchJsonWithRetryAfter(entityUrl, wikidataHeaders);
      const entity = eData?.entities?.[qid];

      if (entity) {
        const p915Ids = [];
        const p840Ids = [];
        for (const c of entity.claims?.P915 ?? []) {
          const idVal = c?.mainsnak?.datavalue?.value?.id;
          if (idVal) p915Ids.push(idVal);
        }
        for (const c of entity.claims?.P840 ?? []) {
          const idVal = c?.mainsnak?.datavalue?.value?.id;
          if (idVal) p840Ids.push(idVal);
        }

        const labelIds = [...new Set([...p915Ids.slice(0, 6), ...p840Ids.slice(0, 6)])];
        const labelMap = new Map();
        if (labelIds.length > 0) {
          const lblUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
            labelIds.join('|')
          )}&props=labels&languages=en&format=json`;
          const lData = await fetchJsonWithRetryAfter(lblUrl, wikidataHeaders);
          if (lData?.entities) {
            for (const [k, v] of Object.entries(lData.entities)) {
              const txt = v?.labels?.en?.value;
              if (txt) labelMap.set(k, txt);
            }
          }
        }

        let pubYear = null;
        const rawTime = entity.claims?.P577?.[0]?.mainsnak?.datavalue?.value?.time;
        const yrMatch = rawTime?.match(/([+-]?\d{4})-/);
        if (yrMatch?.[1]) {
          pubYear = Math.abs(Number(yrMatch[1]));
        }

        const wdUrl = `https://www.wikidata.org/wiki/${qid}`;
        wikidataMatch = {
          qid,
          label: entity.labels?.en?.value || pin.title,
          description: entity.descriptions?.en?.value || '',
          publicationYear: pubYear,
          filmingLocationNames: p915Ids.map((id) => labelMap.get(id) || id),
          narrativeLocationNames: p840Ids.map((id) => labelMap.get(id) || id),
          url: wdUrl,
        };
        evidenceUrls.push(wdUrl);
      }
    }

    // 3. Wikipedia Action Search + REST Summary
    sourcesChecked.push('wikipedia');
    const suffix =
      pin.mediaType === 'game'
        ? 'video game'
        : pin.mediaType === 'anime'
          ? 'anime'
          : pin.mediaType === 'tv'
            ? 'TV series'
            : 'film';

    for (const variant of variants) {
      const opUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
        `${variant} ${suffix}`
      )}&limit=3&format=json`;
      let titles = await fetchJsonWithRetryAfter(opUrl, wikidataHeaders);

      if (!titles?.[1]?.[0]) {
        const plainUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
          variant
        )}&limit=3&format=json`;
        titles = await fetchJsonWithRetryAfter(plainUrl, wikidataHeaders);
      }

      const pageTitle = titles?.[1]?.[0];
      if (!pageTitle) continue;

      const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        pageTitle
      )}`;
      const summary = await fetchJsonWithRetryAfter(summaryUrl, wikidataHeaders);

      if (summary?.title) {
        const wpUrl =
          summary.content_urls?.desktop?.page ||
          `https://en.wikipedia.org/wiki/${encodeURIComponent(summary.title.replace(/\s+/g, '_'))}`;
        const extract = String(summary.extract || '').slice(0, 500);
        const spotTokens = normalizeText(`${pin.realSpot} ${pin.realCity}`)
          .split(' ')
          .filter((t) => t.length >= 4);
        const extractNorm = normalizeText(extract);
        const mentionsSpotOrCity = spotTokens.some((tok) => extractNorm.includes(tok));

        wikipediaMatch = {
          title: summary.title,
          extract,
          mentionsSpotOrCity,
          url: wpUrl,
        };
        evidenceUrls.push(wpUrl);
        break;
      }
    }

    const result = {
      titleConfirmed: Boolean(tmdbMatch || wikidataMatch || wikipediaMatch),
      sourcesChecked,
      tmdbMatch,
      wikidataMatch,
      wikipediaMatch,
      evidenceUrls: [...new Set(evidenceUrls)],
    };

    titleMetadataCache.set(cacheKey, result);
    return result;
  });
}
