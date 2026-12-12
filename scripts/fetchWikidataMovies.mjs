import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_PATH = path.resolve(__dirname, '../src/data/filmingLocations.json');
const SPARQL_ENDPOINT = 'https://query.wikidata.org/sparql';
const USER_AGENT = 'CinephileAtlas/1.0 (https://cinephileatlas.com; filming-location atlas)';
const MAX_WIKIDATA_PINS = 1500;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function runSparql(query, retries = 3) {
  const url = `${SPARQL_ENDPOINT}?format=json&query=${encodeURIComponent(query)}`;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          Accept: 'application/sparql-results+json',
          'User-Agent': USER_AGENT,
        },
        signal: AbortSignal.timeout(25000),
      });

      if (!response.ok) {
        if ((response.status === 429 || response.status >= 500) && attempt < retries) {
          await sleep(1500 * attempt);
          continue;
        }
        const text = await response.text();
        throw new Error(`SPARQL HTTP ${response.status}: ${text.slice(0, 200)}`);
      }

      const json = await response.json();
      return json.results?.bindings ?? [];
    } catch (err) {
      if (attempt === retries) throw err;
      await sleep(1500 * attempt);
    }
  }
  return [];
}

function extractQid(uri) {
  if (!uri) return null;
  const match = uri.match(/\/entity\/(Q\d+)$/);
  return match ? match[1] : null;
}

function parseWktPoint(wkt) {
  if (!wkt) return null;
  const match = wkt.match(/Point\(([-\d.]+)\s+([-\d.]+)\)/i);
  if (!match) return null;
  const lng = Number(match[1]);
  const lat = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -85 || lat > 85 || lng < -180 || lng > 180) return null;
  return { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
}

function normalizeGenres(rawGenres) {
  const mapped = new Set();
  const extras = [];

  for (const g of rawGenres) {
    const lower = g.toLowerCase();
    if (lower.includes('science fiction') || lower.includes('sci-fi') || lower.includes('cyberpunk') || lower.includes('space opera')) {
      mapped.add('Sci-Fi');
    } else if (
      lower.includes('action') ||
      lower.includes('superhero') ||
      lower.includes('martial arts') ||
      lower.includes('spy') ||
      lower.includes('adventure') ||
      lower.includes('war')
    ) {
      mapped.add('Action');
    } else if (
      lower.includes('drama') ||
      lower.includes('biographical') ||
      lower.includes('historical') ||
      lower.includes('melodrama') ||
      lower.includes('coming-of-age')
    ) {
      mapped.add('Drama');
    } else if (lower.includes('comedy')) {
      extras.push('Comedy');
    } else if (lower.includes('thriller') || lower.includes('mystery') || lower.includes('crime')) {
      extras.push('Thriller');
    } else if (lower.includes('fantasy')) {
      extras.push('Fantasy');
    } else if (lower.includes('horror')) {
      extras.push('Horror');
    } else if (lower.includes('romance') || lower.includes('romantic')) {
      extras.push('Romance');
    }
  }

  for (const extra of extras) {
    if (mapped.size < 3) mapped.add(extra);
  }

  if (mapped.size === 0) {
    mapped.add('Drama');
  }

  return Array.from(mapped).slice(0, 3);
}

function computeIsStandIn(settings, realSpot, realCity, realCountry) {
  if (!settings || settings.length === 0) return false;

  const realTokens = [realSpot, realCity, realCountry]
    .filter(Boolean)
    .map((s) => s.toLowerCase().trim());

  const aliases = new Map([
    ['united states of america', ['united states', 'usa', 'u.s.', 'america']],
    ['united states', ['united states of america', 'usa', 'u.s.']],
    ['united kingdom', ['uk', 'england', 'scotland', 'wales', 'britain', 'great britain']],
    ['new york city', ['new york', 'manhattan', 'brooklyn', 'bronx', 'queens', 'nyc']],
  ]);

  const expandedReal = new Set(realTokens);
  for (const token of realTokens) {
    const extra = aliases.get(token);
    if (extra) extra.forEach((a) => expandedReal.add(a));
  }

  for (const setting of settings) {
    const sLower = setting.toLowerCase().trim();
    for (const real of expandedReal) {
      if (!real) continue;
      if (sLower === real || sLower.includes(real) || real.includes(sLower)) {
        return false;
      }
    }
  }

  return true;
}

function pickAccent(genres, seedStr) {
  const palette = {
    Action: '#DC2626',
    'Sci-Fi': '#2563EB',
    Drama: '#475569',
    Thriller: '#0F172A',
    Fantasy: '#7C3AED',
    Comedy: '#D97706',
    Horror: '#991B1B',
    Romance: '#BE185D',
  };
  const primary = genres[0];
  if (primary && palette[primary]) return palette[primary];
  const fallback = ['#1E293B', '#0369A1', '#B91C1C', '#15803D', '#9333EA'];
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) hash = (hash * 31 + seedStr.charCodeAt(i)) | 0;
  return fallback[Math.abs(hash) % fallback.length];
}

function toHttpsImageUrl(rawUrl) {
  if (!rawUrl) return undefined;
  let url = rawUrl.replace(/^http:\/\//i, 'https://');
  if (url.includes('commons.wikimedia.org/wiki/Special:FilePath/') && !url.includes('?')) {
    url = `${url}?width=500`;
  }
  return url;
}

async function fetchTopFilmLocationPairs() {
  console.log('Phase 1: Querying Wikidata for top films with filming locations & GPS coordinates...');

  const pairs = [];
  const seenPairKeys = new Set();

  // Tier 1: Famous films (>= 10 Wikipedia sitelinks)
  const tier1Query = `
    SELECT ?film ?loc ?coord ?sitelinks WHERE {
      ?film wdt:P31 wd:Q11424 ;
            wdt:P915 ?loc ;
            wikibase:sitelinks ?sitelinks .
      FILTER(?sitelinks >= 10)
      ?loc wdt:P625 ?coord .
    }
    ORDER BY DESC(?sitelinks)
    LIMIT 4500
  `;

  const tier1Rows = await runSparql(tier1Query);
  for (const row of tier1Rows) {
    const filmQid = extractQid(row.film?.value);
    const locQid = extractQid(row.loc?.value);
    const coords = parseWktPoint(row.coord?.value);
    const sitelinks = Number(row.sitelinks?.value ?? 0);
    if (!filmQid || !locQid || !coords) continue;

    const key = `${filmQid}::${locQid}`;
    if (seenPairKeys.has(key)) continue;
    seenPairKeys.add(key);
    pairs.push({ filmQid, locQid, ...coords, sitelinks });
  }

  console.log(`  Found ${pairs.length} unique (film, location) pairs in Tier 1 (>=10 sitelinks).`);

  // Tier 2 fallback if we still have fewer than 3,000 candidates
  if (pairs.length < 3000) {
    await sleep(400);
    const tier2Query = `
      SELECT ?film ?loc ?coord ?sitelinks WHERE {
        ?film wdt:P31 wd:Q11424 ;
              wdt:P915 ?loc ;
              wikibase:sitelinks ?sitelinks .
        FILTER(?sitelinks >= 4 && ?sitelinks < 10)
        ?loc wdt:P625 ?coord .
      }
      ORDER BY DESC(?sitelinks)
      LIMIT 2500
    `;
    const tier2Rows = await runSparql(tier2Query);
    for (const row of tier2Rows) {
      const filmQid = extractQid(row.film?.value);
      const locQid = extractQid(row.loc?.value);
      const coords = parseWktPoint(row.coord?.value);
      const sitelinks = Number(row.sitelinks?.value ?? 0);
      if (!filmQid || !locQid || !coords) continue;

      const key = `${filmQid}::${locQid}`;
      if (seenPairKeys.has(key)) continue;
      seenPairKeys.add(key);
      pairs.push({ filmQid, locQid, ...coords, sitelinks });
    }
    console.log(`  Total candidate pairs after Tier 2: ${pairs.length}`);
  }

  return pairs;
}

async function enrichFilms(filmQids) {
  console.log(`Phase 2a: Enriching ${filmQids.length} unique films (titles, dates, genres, settings, IMDb, images)...`);
  const filmMap = new Map();
  const chunkSize = 80;

  for (let i = 0; i < filmQids.length; i += chunkSize) {
    const chunk = filmQids.slice(i, i + chunkSize);
    const values = chunk.map((q) => `wd:${q}`).join(' ');
    const query = `
      SELECT ?film
             (SAMPLE(?title) AS ?filmTitle)
             (MIN(YEAR(?pubDate)) AS ?releaseYear)
             (SAMPLE(?imdb) AS ?imdbId)
             (SAMPLE(?poster) AS ?posterImg)
             (SAMPLE(?image) AS ?fallbackImg)
             (GROUP_CONCAT(DISTINCT ?genreLabel; separator="|") AS ?genres)
             (GROUP_CONCAT(DISTINCT ?settingLabel; separator="|") AS ?settings)
      WHERE {
        VALUES ?film { ${values} }
        ?film rdfs:label ?title .
        FILTER(LANG(?title) = "en")
        OPTIONAL { ?film wdt:P577 ?pubDate . }
        OPTIONAL { ?film wdt:P345 ?imdb . }
        OPTIONAL { ?film wdt:P3383 ?poster . }
        OPTIONAL { ?film wdt:P18 ?image . }
        OPTIONAL {
          ?film wdt:P136 ?genre .
          ?genre rdfs:label ?genreLabel .
          FILTER(LANG(?genreLabel) = "en")
        }
        OPTIONAL {
          ?film wdt:P840 ?setting .
          ?setting rdfs:label ?settingLabel .
          FILTER(LANG(?settingLabel) = "en")
        }
      }
      GROUP BY ?film
    `;

    const rows = await runSparql(query);
    for (const row of rows) {
      const qid = extractQid(row.film?.value);
      const title = row.filmTitle?.value?.trim();
      if (!qid || !title) continue;

      const yearRaw = Number(row.releaseYear?.value);
      const releaseYear = Number.isFinite(yearRaw) && yearRaw > 1880 && yearRaw <= 2030 ? yearRaw : 2000;
      const genresRaw = (row.genres?.value ?? '').split('|').map((s) => s.trim()).filter(Boolean);
      const settingsRaw = (row.settings?.value ?? '').split('|').map((s) => s.trim()).filter(Boolean);
      const imdbId = row.imdbId?.value?.trim() || undefined;
      const imageUrl = toHttpsImageUrl(row.posterImg?.value || row.fallbackImg?.value);

      filmMap.set(qid, {
        qid,
        title,
        releaseYear,
        genres: normalizeGenres(genresRaw),
        rawGenres: genresRaw,
        settings: settingsRaw,
        imdbId,
        imageUrl,
      });
    }

    if (i + chunkSize < filmQids.length) {
      await sleep(250);
    }
    if ((i / chunkSize) % 4 === 0) {
      console.log(`  Enriched ${Math.min(i + chunkSize, filmQids.length)}/${filmQids.length} films...`);
    }
  }

  return filmMap;
}

function inferContinent(country) {
  const c = country.toLowerCase();
  if (
    c.includes('united states') ||
    c.includes('canada') ||
    c.includes('mexico') ||
    c.includes('cuba') ||
    c.includes('puerto rico')
  ) {
    return 'North America';
  }
  if (
    c.includes('brazil') ||
    c.includes('argentina') ||
    c.includes('chile') ||
    c.includes('colombia') ||
    c.includes('peru')
  ) {
    return 'South America';
  }
  if (
    c.includes('australia') ||
    c.includes('new zealand') ||
    c.includes('fiji')
  ) {
    return 'Oceania';
  }
  if (
    c.includes('morocco') ||
    c.includes('tunisia') ||
    c.includes('egypt') ||
    c.includes('south africa') ||
    c.includes('namibia') ||
    c.includes('kenya') ||
    c.includes('nigeria')
  ) {
    return 'Africa';
  }
  if (
    c.includes('japan') ||
    c.includes('south korea') ||
    c.includes('china') ||
    c.includes('india') ||
    c.includes('thailand') ||
    c.includes('jordan') ||
    c.includes('united arab emirates') ||
    c.includes('israel') ||
    c.includes('turkey') ||
    c.includes('vietnam') ||
    c.includes('hong kong') ||
    c.includes('taiwan') ||
    c.includes('philippines') ||
    c.includes('indonesia')
  ) {
    return 'Asia';
  }
  if (
    c.includes('united kingdom') ||
    c.includes('france') ||
    c.includes('germany') ||
    c.includes('italy') ||
    c.includes('spain') ||
    c.includes('ireland') ||
    c.includes('scotland') ||
    c.includes('norway') ||
    c.includes('sweden') ||
    c.includes('iceland') ||
    c.includes('austria') ||
    c.includes('switzerland') ||
    c.includes('netherlands') ||
    c.includes('belgium') ||
    c.includes('czech') ||
    c.includes('hungary') ||
    c.includes('poland') ||
    c.includes('russia') ||
    c.includes('greece') ||
    c.includes('portugal') ||
    c.includes('croatia') ||
    c.includes('malta') ||
    c.includes('romania') ||
    c.includes('denmark') ||
    c.includes('finland') ||
    c.includes('ukraine')
  ) {
    return 'Europe';
  }
  return 'Global';
}

async function enrichLocations(locQids) {
  console.log(`Phase 2b: Enriching ${locQids.length} unique locations (spots, cities, countries)...`);
  const locMap = new Map();
  const chunkSize = 50;

  for (let i = 0; i < locQids.length; i += chunkSize) {
    const chunk = locQids.slice(i, i + chunkSize);
    const values = chunk.map((q) => `wd:${q}`).join(' ');
    const query = `
      SELECT ?loc
             (SAMPLE(?spot) AS ?spotName)
             (SAMPLE(?adminName) AS ?cityName)
             (SAMPLE(?countryName) AS ?countryLabel)
      WHERE {
        VALUES ?loc { ${values} }
        ?loc rdfs:label ?spot .
        FILTER(LANG(?spot) = "en")
        OPTIONAL {
          ?loc wdt:P131 ?admin .
          ?admin rdfs:label ?adminName .
          FILTER(LANG(?adminName) = "en")
        }
        OPTIONAL {
          ?loc wdt:P17 ?country .
          ?country rdfs:label ?countryLabel .
          FILTER(LANG(?countryLabel) = "en")
        }
      }
      GROUP BY ?loc
    `;

    const rows = await runSparql(query);
    for (const row of rows) {
      const qid = extractQid(row.loc?.value);
      const spotName = row.spotName?.value?.trim();
      if (!qid || !spotName) continue;

      const country = row.countryLabel?.value?.trim() || 'International';
      const city = row.cityName?.value?.trim() || spotName;
      const continent = inferContinent(country);

      locMap.set(qid, {
        qid,
        realSpot: spotName,
        realCity: city,
        realCountry: country,
        continent,
      });
    }

    if (i + chunkSize < locQids.length) {
      await sleep(250);
    }
    if ((i / chunkSize) % 4 === 0) {
      console.log(`  Enriched ${Math.min(i + chunkSize, locQids.length)}/${locQids.length} locations...`);
    }
  }

  return locMap;
}

function isNearDuplicateOfCurated(candidate, curatedList) {
  const titleNorm = candidate.movieTitle.toLowerCase().trim();
  for (const curated of curatedList) {
    if (curated.movieTitle.toLowerCase().trim() !== titleNorm) continue;
    const dLat = Math.abs(curated.lat - candidate.lat);
    const dLng = Math.abs(curated.lng - candidate.lng);
    if (dLat < 0.03 && dLng < 0.03) {
      return true;
    }
  }
  return false;
}

async function main() {
  const existingRaw = await fs.readFile(DATA_PATH, 'utf8');
  const existingLocations = JSON.parse(existingRaw);

  // Preserve all hand-curated pins (any pin not generated with a wd- prefix)
  const curatedPins = existingLocations
    .filter((loc) => !String(loc.id).startsWith('wd-'))
    .map((loc) => ({
      ...loc,
      isStandIn: Boolean(loc.shotDiffersFromSet ?? loc.isStandIn),
      shotDiffersFromSet: Boolean(loc.shotDiffersFromSet ?? loc.isStandIn),
    }));

  console.log(`Loaded ${curatedPins.length} curated starter pins to preserve.`);

  const rawPairs = await fetchTopFilmLocationPairs();
  const pairs = rawPairs.slice(0, 3200);
  const uniqueFilmQids = Array.from(new Set(pairs.map((p) => p.filmQid)));
  const uniqueLocQids = Array.from(new Set(pairs.map((p) => p.locQid)));

  const filmMap = await enrichFilms(uniqueFilmQids);
  const locMap = await enrichLocations(uniqueLocQids);

  const importedPins = [];
  for (const pair of pairs) {
    if (importedPins.length >= MAX_WIKIDATA_PINS) break;

    const film = filmMap.get(pair.filmQid);
    const place = locMap.get(pair.locQid);
    if (!film || !place) continue;

    const isStandIn = computeIsStandIn(
      film.settings,
      place.realSpot,
      place.realCity,
      place.realCountry
    );

    const movieSetting =
      film.settings.length > 0
        ? film.settings.slice(0, 2).join(' · ')
        : `${place.realCity}, ${place.realCountry}`;

    const genreSummary = film.rawGenres.length > 0 ? film.rawGenres.slice(0, 2).join(', ') : film.genres.join(', ');
    const sceneNote =
      film.settings.length > 0 && isStandIn
        ? `Production of ${film.title} (${film.releaseYear}) filmed scenes on location at ${place.realSpot} in ${place.realCity}, ${place.realCountry}, standing in for ${movieSetting}.`
        : `${film.title} (${film.releaseYear}) — a ${genreSummary.toLowerCase()} feature — filmed scenes on location at ${place.realSpot} in ${place.realCity}, ${place.realCountry}.`;

    const pin = {
      id: `wd-${pair.filmQid}-${pair.locQid}`,
      movieTitle: film.title,
      releaseYear: film.releaseYear,
      mediaType: 'movie',
      accessStatus: 'public',
      genres: film.genres,
      realSpot: place.realSpot,
      realCity: place.realCity,
      realCountry: place.realCountry,
      continent: place.continent,
      movieSetting,
      shotDiffersFromSet: isStandIn,
      isStandIn,
      lat: pair.lat,
      lng: pair.lng,
      sceneNote,
      posterAccent: pickAccent(film.genres, film.title),
      ...(film.imdbId ? { imdbId: film.imdbId } : {}),
      ...(film.imageUrl ? { wikidataImageUrl: film.imageUrl } : {}),
      wikidataQid: pair.filmQid,
    };

    if (isNearDuplicateOfCurated(pin, curatedPins)) {
      continue;
    }

    importedPins.push(pin);
  }

  const merged = [...curatedPins, ...importedPins];
  await fs.writeFile(DATA_PATH, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');

  console.log(`\nDone! Merged ${curatedPins.length} curated pins + ${importedPins.length} Wikidata pins = ${merged.length} total pins in src/data/filmingLocations.json.`);
}

main().catch((err) => {
  console.error('Failed to import Wikidata movies:', err);
  process.exit(1);
});
