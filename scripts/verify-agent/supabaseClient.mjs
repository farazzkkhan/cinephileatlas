import fs from 'node:fs/promises';
import { SEED_DATA_PATH } from './config.mjs';

function normalizeMediaType(raw) {
  const val = String(raw ?? 'movie').trim().toLowerCase();
  if (val === 'tv' || val === 'series' || val === 'tv show') return 'tv';
  if (val === 'anime') return 'anime';
  if (val === 'game' || val === 'video game' || val === 'videogame') return 'game';
  return 'movie';
}

export async function loadSeedPins() {
  const raw = await fs.readFile(SEED_DATA_PATH, 'utf8');
  const parsed = JSON.parse(raw);
  const pins = [];

  for (const row of parsed) {
    const lat = Number(row.lat);
    const lng = Number(row.lng);
    if (!row.id || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    pins.push({
      locationId: String(row.id),
      sourceType: 'seed',
      title: String(row.movieTitle ?? 'Untitled'),
      releaseYear: Number.isFinite(Number(row.releaseYear)) ? Number(row.releaseYear) : null,
      mediaType: normalizeMediaType(row.mediaType),
      realSpot: String(row.realSpot ?? ''),
      realCity: String(row.realCity ?? ''),
      realCountry: String(row.realCountry ?? ''),
      continent: String(row.continent ?? ''),
      movieSetting: String(row.fictionalLocation || row.movieSetting || ''),
      shotDiffersFromSet: Boolean(row.shotDiffersFromSet || row.isStandIn),
      lat,
      lng,
      sceneNote: String(row.sceneNote ?? ''),
      imdbId: row.imdbId ? String(row.imdbId) : null,
      wikidataQid: row.wikidataQid ? String(row.wikidataQid) : null,
      isHidden: false,
    });
  }
  return pins;
}

function authHeaders(config) {
  return {
    apikey: config.supabaseServiceRoleKey,
    Authorization: `Bearer ${config.supabaseServiceRoleKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

export function isSupabaseAgentReady(config) {
  return Boolean(config.supabaseUrl && config.supabaseServiceRoleKey);
}

export async function fetchCommunityPins(config) {
  if (!isSupabaseAgentReady(config)) return [];

  const pins = [];
  const pageSize = 500;
  let offset = 0;

  while (true) {
    const url = `${config.supabaseUrl}/rest/v1/community_locations?select=*&or=(is_hidden.is.null,is_hidden.eq.false)&order=created_at.desc&limit=${pageSize}&offset=${offset}`;
    const res = await fetch(url, {
      headers: authHeaders(config),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      throw new Error(`Supabase community_locations read failed (${res.status}): ${await res.text()}`);
    }
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) break;

    for (const row of rows) {
      if (row.is_hidden) continue;
      const lat = Number(row.lat);
      const lng = Number(row.lng);
      if (!row.id || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      const rawId = String(row.id);
      const locationId = rawId.startsWith('community-') ? rawId : `community-${rawId}`;
      const realSpot = String(row.location_name ?? row.real_spot ?? 'Community Spot');
      const realCity = String(row.city ?? row.real_city ?? realSpot);
      const realCountry = String(row.country ?? row.real_country ?? '');
      const movieSetting = String(row.fictional_location ?? row.movie_setting ?? realSpot);

      pins.push({
        locationId,
        sourceType: 'community',
        title: String(row.title ?? row.movie_title ?? 'Untitled'),
        releaseYear: Number.isFinite(Number(row.release_year)) ? Number(row.release_year) : null,
        mediaType: normalizeMediaType(row.media_type),
        realSpot,
        realCity,
        realCountry,
        continent: String(row.continent ?? ''),
        movieSetting,
        shotDiffersFromSet: Boolean(row.shot_differs_from_set),
        lat,
        lng,
        sceneNote: String(row.scene_description ?? row.scene_note ?? ''),
        imdbId: null,
        wikidataQid: null,
        isHidden: Boolean(row.is_hidden),
      });
    }

    if (rows.length < pageSize) break;
    offset += pageSize;
  }

  return pins;
}

export async function fetchExistingVerifications(config) {
  const map = new Map();
  if (!isSupabaseAgentReady(config)) return map;

  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const url = `${config.supabaseUrl}/rest/v1/pin_verifications?select=location_id,source_type,status,reviewed_by_admin,last_checked_at,checks_json&limit=${pageSize}&offset=${offset}`;
    const res = await fetch(url, {
      headers: authHeaders(config),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      throw new Error(`Supabase pin_verifications read failed (${res.status}): ${await res.text()}`);
    }
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) break;
    for (const row of rows) {
      map.set(row.location_id, row);
    }
    if (rows.length < pageSize) break;
    offset += pageSize;
  }

  return map;
}

export function selectVerificationQueue(communityPins, seedPins, existingMap, options) {
  const allById = new Map();
  for (const p of [...communityPins, ...seedPins]) {
    allById.set(p.locationId, p);
  }

  if (options.locationId) {
    const exact =
      allById.get(options.locationId) ??
      allById.get(`community-${options.locationId.replace(/^community-/, '')}`);
    if (!exact) return [];
    const prev = existingMap.get(exact.locationId);
    if (prev?.reviewed_by_admin && !options.force) {
      console.log(
        `Skipping ${exact.locationId} because reviewed_by_admin=true (pass --force to override).`
      );
      return [];
    }
    return [exact];
  }

  const filterAndSort = (pool) => {
    const candidates = pool.filter((pin) => {
      const prev = existingMap.get(pin.locationId);
      if (prev?.reviewed_by_admin && !options.force) return false;
      return true;
    });

    candidates.sort((a, b) => {
      const pa = existingMap.get(a.locationId);
      const pb = existingMap.get(b.locationId);
      if (!pa && pb) return -1;
      if (pa && !pb) return 1;
      if (!pa && !pb) return 0;
      return Date.parse(pa.last_checked_at) - Date.parse(pb.last_checked_at);
    });

    return candidates;
  };

  const orderedCommunity = filterAndSort(communityPins);
  const orderedSeed = filterAndSort(seedPins);

  return [...orderedCommunity, ...orderedSeed].slice(0, options.batchSize);
}

export async function upsertVerificationResult(config, record) {
  if (!isSupabaseAgentReady(config)) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required to write results.');
  }

  const url = `${config.supabaseUrl}/rest/v1/pin_verifications?on_conflict=location_id`;
  const nowIso = new Date().toISOString();
  const payload = {
    ...record,
    last_checked_at: nowIso,
    updated_at: nowIso,
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      ...authHeaders(config),
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12_000),
  });

  if (!res.ok) {
    throw new Error(`Supabase pin_verifications upsert failed (${res.status}): ${await res.text()}`);
  }
}
