import type { FilmingLocation } from '../types/location';
import { fetchTmdbMovieMetadata } from './tmdbService';

interface WikidataSearchEntity {
  id: string;
  label?: string;
  description?: string;
}

interface WikidataSearchResponse {
  search?: WikidataSearchEntity[];
}

interface SparqlBindingValue {
  value?: string;
}

interface SparqlResponse {
  results?: {
    bindings?: Array<Record<string, SparqlBindingValue>>;
  };
}

function extractQid(uri?: string): string | null {
  if (!uri) return null;
  const match = uri.match(/\/entity\/(Q\d+)$/);
  return match ? match[1] : null;
}

function parseWktPoint(wkt?: string): { lat: number; lng: number } | null {
  if (!wkt) return null;
  const match = wkt.match(/Point\(([-\d.]+)\s+([-\d.]+)\)/i);
  if (!match) return null;
  const lng = Number(match[1]);
  const lat = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -85 || lat > 85 || lng < -180 || lng > 180) return null;
  return { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
}

function normalizeGenres(rawGenres: string[]): string[] {
  const mapped = new Set<string>();
  const extras: string[] = [];

  for (const g of rawGenres) {
    const lower = g.toLowerCase();
    if (
      lower.includes('science fiction') ||
      lower.includes('sci-fi') ||
      lower.includes('cyberpunk') ||
      lower.includes('space opera')
    ) {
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

function computeIsStandIn(
  settings: string[],
  realSpot: string,
  realCity: string,
  realCountry: string
): boolean {
  if (settings.length === 0) return false;
  const realTokens = [realSpot, realCity, realCountry]
    .filter(Boolean)
    .map((s) => s.toLowerCase().trim());

  const aliases = new Map<string, string[]>([
    ['united states of america', ['united states', 'usa', 'u.s.', 'america']],
    ['united states', ['united states of america', 'usa', 'u.s.']],
    ['united kingdom', ['uk', 'england', 'scotland', 'wales', 'britain', 'great britain']],
    ['new york city', ['new york', 'manhattan', 'brooklyn', 'bronx', 'queens', 'nyc']],
  ]);

  const expanded = new Set<string>(realTokens);
  for (const token of realTokens) {
    const extra = aliases.get(token);
    if (extra) extra.forEach((a) => expanded.add(a));
  }

  for (const setting of settings) {
    const sLower = setting.toLowerCase().trim();
    for (const real of expanded) {
      if (!real) continue;
      if (sLower === real || sLower.includes(real) || real.includes(sLower)) {
        return false;
      }
    }
  }

  return true;
}

function toHttpsImageUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  let url = rawUrl.replace(/^http:\/\//i, 'https://');
  if (url.includes('commons.wikimedia.org/wiki/Special:FilePath/') && !url.includes('?')) {
    url = `${url}?width=500`;
  }
  return url;
}

export async function searchGlobalMovieLocations(rawQuery: string): Promise<FilmingLocation[]> {
  const query = rawQuery.trim();
  if (query.length < 2) return [];

  // Step 1: Search Wikidata entities matching the user's movie query
  const searchParams = new URLSearchParams({
    action: 'wbsearchentities',
    search: query,
    language: 'en',
    format: 'json',
    origin: '*',
    type: 'item',
    limit: '12',
  });

  const entityRes = await fetch(`https://www.wikidata.org/w/api.php?${searchParams.toString()}`);
  if (!entityRes.ok) {
    throw new Error(`Wikidata search failed (${entityRes.status})`);
  }

  const entityData = (await entityRes.json()) as WikidataSearchResponse;
  const candidateQids = (entityData.search ?? []).map((item) => item.id).filter(Boolean);
  if (candidateQids.length === 0) return [];

  // Step 2: Query SPARQL for films among those candidates that have P915 (filming location) + P625 (GPS)
  const valuesClause = candidateQids.map((q) => `wd:${q}`).join(' ');
  const sparql = `
    SELECT ?film ?loc ?coord
           (SAMPLE(?title) AS ?filmTitle)
           (MIN(YEAR(?pubDate)) AS ?releaseYear)
           (SAMPLE(?spot) AS ?spotName)
           (SAMPLE(?adminName) AS ?cityName)
           (SAMPLE(?countryName) AS ?countryLabel)
           (SAMPLE(?continentName) AS ?continentLabel)
           (SAMPLE(?imdb) AS ?imdbId)
           (SAMPLE(?poster) AS ?posterImg)
           (SAMPLE(?image) AS ?fallbackImg)
           (GROUP_CONCAT(DISTINCT ?genreLabel; separator="|") AS ?genres)
           (GROUP_CONCAT(DISTINCT ?settingLabel; separator="|") AS ?settings)
           (SAMPLE(?sitelinks) AS ?sitelinkCount)
    WHERE {
      VALUES ?film { ${valuesClause} }
      VALUES ?filmType { wd:Q11424 wd:Q202866 wd:Q506240 wd:Q24862 }
      ?film wdt:P31 ?filmType ;
            wdt:P915 ?loc ;
            rdfs:label ?title .
      FILTER(LANG(?title) = "en")
      ?loc wdt:P625 ?coord ;
           rdfs:label ?spot .
      FILTER(LANG(?spot) = "en")
      OPTIONAL { ?film wikibase:sitelinks ?sitelinks . }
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
      OPTIONAL {
        ?loc wdt:P131 ?admin .
        ?admin rdfs:label ?adminName .
        FILTER(LANG(?adminName) = "en")
      }
      OPTIONAL {
        ?loc wdt:P17 ?country .
        ?country rdfs:label ?countryLabel .
        FILTER(LANG(?countryLabel) = "en")
        OPTIONAL {
          ?country wdt:P30 ?continent .
          ?continent rdfs:label ?continentLabel .
          FILTER(LANG(?continentLabel) = "en")
        }
      }
    }
    GROUP BY ?film ?loc ?coord
    ORDER BY DESC(?sitelinkCount)
    LIMIT 25
  `;

  const sparqlUrl = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`;
  const sparqlRes = await fetch(sparqlUrl, {
    headers: { Accept: 'application/sparql-results+json' },
  });

  if (!sparqlRes.ok) {
    throw new Error(`Wikidata SPARQL lookup failed (${sparqlRes.status})`);
  }

  const sparqlJson = (await sparqlRes.json()) as SparqlResponse;
  const bindings = sparqlJson.results?.bindings ?? [];
  if (bindings.length === 0) return [];

  // Group by most prominent matching film first (top sitelinks)
  const firstFilmQid = extractQid(bindings[0]?.film?.value);
  const targetBindings = firstFilmQid
    ? bindings.filter((b) => extractQid(b.film?.value) === firstFilmQid)
    : bindings;

  const firstTitle = targetBindings[0]?.filmTitle?.value?.trim() || query;
  const firstYearRaw = Number(targetBindings[0]?.releaseYear?.value);
  const firstYear =
    Number.isFinite(firstYearRaw) && firstYearRaw > 1880 && firstYearRaw <= 2030
      ? firstYearRaw
      : 2000;

  // Enrich with TMDB metadata (poster, overview, rating) if VITE_TMDB_API_KEY is present
  const tmdbMeta = await fetchTmdbMovieMetadata(firstTitle, firstYear);

  const seenIds = new Set<string>();
  const results: FilmingLocation[] = [];

  for (const row of targetBindings) {
    const filmQid = extractQid(row.film?.value);
    const locQid = extractQid(row.loc?.value);
    const coords = parseWktPoint(row.coord?.value);
    if (!filmQid || !locQid || !coords) continue;

    const id = `wd-${filmQid}-${locQid}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const movieTitle = row.filmTitle?.value?.trim() || firstTitle;
    const yearRaw = Number(row.releaseYear?.value);
    const releaseYear =
      Number.isFinite(yearRaw) && yearRaw > 1880 && yearRaw <= 2030 ? yearRaw : firstYear;

    const genresRaw = (row.genres?.value ?? '')
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    const settingsRaw = (row.settings?.value ?? '')
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);

    const realSpot = row.spotName?.value?.trim() || 'Filming Location';
    const realCity = row.cityName?.value?.trim() || realSpot;
    const realCountry = row.countryLabel?.value?.trim() || 'International';
    const continent = row.continentLabel?.value?.trim() || 'Global';
    const genres = normalizeGenres(genresRaw);
    const isStandIn = computeIsStandIn(settingsRaw, realSpot, realCity, realCountry);
    const movieSetting =
      settingsRaw.length > 0 ? settingsRaw.slice(0, 2).join(' · ') : `${realCity}, ${realCountry}`;

    const sceneNote =
      settingsRaw.length > 0 && isStandIn
        ? `Production of ${movieTitle} (${releaseYear}) filmed scenes on location at ${realSpot} in ${realCity}, ${realCountry}, standing in for ${movieSetting}.`
        : `${movieTitle} (${releaseYear}) filmed scenes on location at ${realSpot} in ${realCity}, ${realCountry}.`;

    results.push({
      id,
      movieTitle,
      releaseYear,
      mediaType: 'movie',
      accessStatus: 'public',
      genres,
      realSpot,
      realCity,
      realCountry,
      continent,
      movieSetting,
      shotDiffersFromSet: isStandIn,
      isStandIn,
      lat: coords.lat,
      lng: coords.lng,
      sceneNote,
      posterAccent: genres[0] === 'Sci-Fi' ? '#2563EB' : genres[0] === 'Action' ? '#DC2626' : '#475569',
      imdbId: row.imdbId?.value?.trim() || undefined,
      wikidataImageUrl: toHttpsImageUrl(row.posterImg?.value || row.fallbackImg?.value),
      wikidataQid: filmQid,
      tmdbPosterUrl: tmdbMeta.posterUrl,
      tmdbOverview: tmdbMeta.overview,
      tmdbRating: tmdbMeta.rating,
      isDynamicLookup: true,
    });
  }

  return results;
}
