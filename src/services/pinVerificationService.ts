import { supabase } from '../lib/supabase';
import type { FilmingLocation } from '../types/location';
import {
  mapCommunityRowToLocation,
  setCommunityLocationHidden,
  type CommunityLocationRow,
} from './communityLocationsService';

export type PinVerificationStatus =
  | 'pending'
  | 'verified'
  | 'needs_review'
  | 'flagged'
  | 'unverifiable';

export type LocationRelationType =
  | 'shot_on_location'
  | 'real_life_inspiration'
  | 'set_here_filmed_elsewhere'
  | 'unknown';

export interface PinVerificationRecord {
  location_id: string;
  source_type: 'community' | 'seed';
  status: PinVerificationStatus;
  location_relation: LocationRelationType;
  confidence: number;
  reasoning: string;
  suggested_fixes: Record<string, unknown>;
  checks_json?: Record<string, unknown>;
  evidence_urls: string[];
  reviewed_by_admin: boolean;
  admin_note?: string | null;
  last_checked_at: string;
}

export interface AgentRunRecord {
  id: string;
  started_at: string;
  finished_at: string | null;
  trigger_source: string;
  llm_provider: string | null;
  batch_size: number;
  processed_count: number;
  verified_count: number;
  needs_review_count: number;
  flagged_count: number;
  unverifiable_count: number;
  error_count: number;
  status: 'running' | 'completed' | 'failed';
  notes: string | null;
}

export interface MonitorPinRow {
  locationId: string;
  sourceTable: 'community' | 'seed';
  location: FilmingLocation;
  verification: PinVerificationRecord | null;
  effectiveStatus: PinVerificationStatus | 'remaining';
}

export interface VerificationMonitorSummary {
  total: number;
  checked: number;
  verified: number;
  needsReview: number;
  flagged: number;
  unverifiable: number;
  remaining: number;
  communityTotal: number;
  communityChecked: number;
  seedTotal: number;
  seedChecked: number;
  lastCheckedAt: string | null;
  isStale48h: boolean;
  rows: MonitorPinRow[];
}

const verificationCache = new Map<string, PinVerificationRecord | null>();

export async function fetchPinVerification(
  locationId: string
): Promise<PinVerificationRecord | null> {
  if (!supabase || !locationId) return null;

  if (verificationCache.has(locationId)) {
    return verificationCache.get(locationId) ?? null;
  }

  const candidateIds = Array.from(
    new Set([locationId, locationId.replace(/^community-/, '')].filter(Boolean))
  );

  const { data, error } = await supabase
    .from('pin_verifications')
    .select(
      'location_id, source_type, status, location_relation, confidence, reasoning, suggested_fixes, evidence_urls, reviewed_by_admin, admin_note, last_checked_at'
    )
    .in('location_id', candidateIds)
    .limit(1)
    .maybeSingle();

  if (error) {
    return null;
  }

  const record = (data as PinVerificationRecord | null) ?? null;
  verificationCache.set(locationId, record);
  return record;
}

/**
 * Paginated fetch over public.pin_verifications (>1,000 rows safe — never hits PostgREST 1,000 cap).
 */
export async function fetchAllPinVerifications(): Promise<PinVerificationRecord[]> {
  if (!supabase) return [];

  const allRows: PinVerificationRecord[] = [];
  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from('pin_verifications')
      .select(
        'location_id, source_type, status, location_relation, confidence, reasoning, suggested_fixes, evidence_urls, reviewed_by_admin, admin_note, last_checked_at'
      )
      .order('last_checked_at', { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(`Could not load pin_verifications: ${error.message}`);
    }

    const batch = (data ?? []) as PinVerificationRecord[];
    for (const row of batch) {
      allRows.push({
        ...row,
        evidence_urls: Array.isArray(row.evidence_urls) ? row.evidence_urls : [],
        suggested_fixes: row.suggested_fixes ?? {},
      });
    }

    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  return allRows;
}

export async function fetchRecentAgentRuns(limit = 15): Promise<{
  available: boolean;
  runs: AgentRunRecord[];
}> {
  if (!supabase) return { available: false, runs: [] };

  const { data, error } = await supabase
    .from('agent_runs')
    .select('*')
    .order('started_at', { ascending: false })
    .limit(limit);

  if (error) {
    return { available: false, runs: [] };
  }

  return {
    available: true,
    runs: (data ?? []) as AgentRunRecord[],
  };
}

export function normalizeMasterLocationId(loc: FilmingLocation): string {
  const isCommunity = Boolean(loc.isCommunity || loc.isCommunityPin || loc.id.startsWith('community-'));
  if (!isCommunity) return loc.id;
  return loc.id.startsWith('community-') ? loc.id : `community-${loc.id}`;
}

export function buildVerificationMonitorSummary(
  allLocations: FilmingLocation[],
  verifications: PinVerificationRecord[]
): VerificationMonitorSummary {
  const verMap = new Map<string, PinVerificationRecord>();
  let lastCheckedAt: string | null = null;
  let maxCheckedMs = 0;

  for (const v of verifications) {
    verMap.set(v.location_id, v);
    if (!v.location_id.startsWith('community-') && v.source_type === 'community') {
      verMap.set(`community-${v.location_id}`, v);
    }
    if (v.status !== 'pending' && v.last_checked_at) {
      const ms = Date.parse(v.last_checked_at);
      if (Number.isFinite(ms) && ms > maxCheckedMs) {
        maxCheckedMs = ms;
        lastCheckedAt = v.last_checked_at;
      }
    }
  }

  // Deduplicate live non-hidden locations cleanly by normalized master ID
  const masterMap = new Map<string, { loc: FilmingLocation; sourceTable: 'community' | 'seed' }>();
  for (const loc of allLocations) {
    if (loc.isHidden) continue;
    const isCommunity = Boolean(
      loc.isCommunity || loc.isCommunityPin || loc.id.startsWith('community-')
    );
    const key = normalizeMasterLocationId(loc);
    const existing = masterMap.get(key);
    // Community entry takes precedence if any collision occurs
    if (!existing || (isCommunity && existing.sourceTable !== 'community')) {
      masterMap.set(key, {
        loc: { ...loc, id: key },
        sourceTable: isCommunity ? 'community' : 'seed',
      });
    }
  }

  let checked = 0;
  let verified = 0;
  let needsReview = 0;
  let flagged = 0;
  let unverifiable = 0;
  let remaining = 0;
  let communityTotal = 0;
  let communityChecked = 0;
  let seedTotal = 0;
  let seedChecked = 0;

  const rows: MonitorPinRow[] = [];

  for (const [locationId, { loc, sourceTable }] of masterMap.entries()) {
    const bareId = locationId.replace(/^community-/, '');
    const verification = verMap.get(locationId) ?? verMap.get(bareId) ?? null;

    if (sourceTable === 'community') communityTotal += 1;
    else seedTotal += 1;

    const effectiveStatus: MonitorPinRow['effectiveStatus'] =
      !verification || verification.status === 'pending'
        ? 'remaining'
        : verification.status;

    if (effectiveStatus === 'remaining') {
      remaining += 1;
    } else {
      checked += 1;
      if (sourceTable === 'community') communityChecked += 1;
      else seedChecked += 1;

      if (effectiveStatus === 'verified') verified += 1;
      else if (effectiveStatus === 'needs_review') needsReview += 1;
      else if (effectiveStatus === 'flagged') flagged += 1;
      else if (effectiveStatus === 'unverifiable') unverifiable += 1;
    }

    rows.push({
      locationId,
      sourceTable,
      location: loc,
      verification,
      effectiveStatus,
    });
  }

  const total = masterMap.size;
  const isStale48h = Boolean(
    lastCheckedAt && Date.now() - Date.parse(lastCheckedAt) > 48 * 60 * 60 * 1000
  );

  return {
    total,
    checked,
    verified,
    needsReview,
    flagged,
    unverifiable,
    remaining,
    communityTotal,
    communityChecked,
    seedTotal,
    seedChecked,
    lastCheckedAt,
    isStale48h,
    rows,
  };
}

export async function adminMarkPinVerified(
  locationId: string,
  sourceType: 'community' | 'seed',
  adminNote?: string
): Promise<PinVerificationRecord> {
  if (!supabase) throw new Error('Supabase is not configured.');

  const nowIso = new Date().toISOString();
  const noteTrimmed = adminNote?.trim() || null;

  const { data, error } = await supabase
    .from('pin_verifications')
    .upsert(
      {
        location_id: locationId,
        source_type: sourceType,
        status: 'verified',
        reviewed_by_admin: true,
        ...(noteTrimmed ? { admin_note: noteTrimmed } : {}),
        last_checked_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'location_id' }
    )
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not mark pin verified.');
  }

  verificationCache.delete(locationId);
  verificationCache.delete(locationId.replace(/^community-/, ''));
  return data as PinVerificationRecord;
}

export async function adminToggleCommunityHiddenVerification(
  locationId: string,
  sourceType: 'community' | 'seed',
  hide: boolean,
  currentStatus?: string | null
): Promise<{ updatedLocation: FilmingLocation | null; verification: PinVerificationRecord }> {
  if (!supabase) throw new Error('Supabase is not configured.');

  let updatedLocation: FilmingLocation | null = null;
  if (sourceType === 'community' || locationId.startsWith('community-')) {
    updatedLocation = await setCommunityLocationHidden(locationId, hide);
  }

  const nextStatus = hide
    ? 'flagged'
    : currentStatus && currentStatus !== 'flagged' && currentStatus !== 'pending'
      ? currentStatus
      : 'needs_review';

  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('pin_verifications')
    .upsert(
      {
        location_id: locationId,
        source_type: sourceType,
        status: nextStatus,
        reviewed_by_admin: true,
        last_checked_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'location_id' }
    )
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Failed to update moderation status.');
  }

  verificationCache.delete(locationId);
  verificationCache.delete(locationId.replace(/^community-/, ''));
  return { updatedLocation, verification: data as PinVerificationRecord };
}

export async function adminHideVerificationPin(
  locationId: string,
  sourceType: 'community' | 'seed'
): Promise<void> {
  await adminToggleCommunityHiddenVerification(locationId, sourceType, true);
}

export async function adminRequeuePin(
  locationId: string,
  sourceType: 'community' | 'seed'
): Promise<PinVerificationRecord> {
  if (!supabase) throw new Error('Supabase is not configured.');

  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('pin_verifications')
    .upsert(
      {
        location_id: locationId,
        source_type: sourceType,
        status: 'pending',
        reviewed_by_admin: false,
        updated_at: nowIso,
      },
      { onConflict: 'location_id' }
    )
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not re-queue pin.');
  }

  verificationCache.delete(locationId);
  verificationCache.delete(locationId.replace(/^community-/, ''));
  return data as PinVerificationRecord;
}

export async function adminEditAndVerifyPin(params: {
  locationId: string;
  sourceType: 'community' | 'seed';
  title?: string;
  realSpot?: string;
  realCity?: string;
  realCountry?: string;
  lat?: number;
  lng?: number;
  adminNote?: string;
}): Promise<{ updatedLocation: FilmingLocation | null; verification: PinVerificationRecord }> {
  if (!supabase) throw new Error('Supabase is not configured.');

  let updatedLocation: FilmingLocation | null = null;
  const isCommunity =
    params.sourceType === 'community' || params.locationId.startsWith('community-');

  if (isCommunity) {
    const cleanRowId = params.locationId.replace(/^community-/, '');
    const patch: Record<string, unknown> = {};
    if (params.title?.trim()) patch.title = params.title.trim();
    if (params.realSpot?.trim()) patch.location_name = params.realSpot.trim();
    if (params.realCity?.trim()) patch.city = params.realCity.trim();
    if (params.realCountry?.trim()) patch.country = params.realCountry.trim();
    if (typeof params.lat === 'number' && Number.isFinite(params.lat)) {
      patch.lat = Number(params.lat.toFixed(5));
    }
    if (typeof params.lng === 'number' && Number.isFinite(params.lng)) {
      patch.lng = Number(params.lng.toFixed(5));
    }

    if (Object.keys(patch).length > 0) {
      const { data, error } = await supabase
        .from('community_locations')
        .update(patch)
        .eq('id', cleanRowId)
        .select()
        .single();

      if (error) {
        throw new Error(error.message);
      }
      if (data) {
        updatedLocation = mapCommunityRowToLocation(data as CommunityLocationRow);
      }
    }
  }

  const nowIso = new Date().toISOString();
  const verificationPatch: Record<string, unknown> = {
    location_id: params.locationId,
    source_type: params.sourceType,
    status: 'verified',
    reviewed_by_admin: true,
    last_checked_at: nowIso,
    updated_at: nowIso,
  };
  if (params.adminNote?.trim()) {
    verificationPatch.admin_note = params.adminNote.trim();
  }

  const { data: verData, error: verErr } = await supabase
    .from('pin_verifications')
    .upsert(verificationPatch, { onConflict: 'location_id' })
    .select()
    .single();

  if (verErr || !verData) {
    throw new Error(verErr?.message || 'Failed to save verification state.');
  }

  verificationCache.delete(params.locationId);
  return {
    updatedLocation,
    verification: verData as PinVerificationRecord,
  };
}
