import { supabase } from '../lib/supabase';
import type { FilmingLocation } from '../types/location';
import { hideCommunityLocation, mapCommunityRowToLocation, type CommunityLocationRow } from './communityLocationsService';

export type PinVerificationStatus =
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
  checks_json: Record<string, unknown>;
  evidence_urls: string[];
  reviewed_by_admin: boolean;
  last_checked_at: string;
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
    .select('*')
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

export async function fetchVerificationQueue(): Promise<PinVerificationRecord[]> {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('pin_verifications')
    .select('*')
    .in('status', ['flagged', 'needs_review'])
    .eq('reviewed_by_admin', false)
    .order('last_checked_at', { ascending: false })
    .limit(60);

  if (error || !data) {
    return [];
  }

  return (data as PinVerificationRecord[]).map((row) => ({
    ...row,
    evidence_urls: Array.isArray(row.evidence_urls) ? row.evidence_urls : [],
    suggested_fixes: row.suggested_fixes ?? {},
    checks_json: row.checks_json ?? {},
  }));
}

export async function adminMarkPinVerified(locationId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured.');

  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from('pin_verifications')
    .update({
      status: 'verified',
      reviewed_by_admin: true,
      updated_at: nowIso,
    })
    .eq('location_id', locationId);

  if (error) {
    throw new Error(error.message);
  }
  verificationCache.delete(locationId);
  verificationCache.delete(`community-${locationId.replace(/^community-/, '')}`);
}

export async function adminHideVerificationPin(
  locationId: string,
  sourceType: 'community' | 'seed'
): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured.');

  if (sourceType === 'community' || locationId.startsWith('community-')) {
    await hideCommunityLocation(locationId);
  }

  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from('pin_verifications')
    .update({
      reviewed_by_admin: true,
      updated_at: nowIso,
    })
    .eq('location_id', locationId);

  if (error) {
    throw new Error(error.message);
  }
  verificationCache.delete(locationId);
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
}): Promise<FilmingLocation | null> {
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
    status: 'verified',
    reviewed_by_admin: true,
    updated_at: nowIso,
  };
  if (params.adminNote?.trim()) {
    verificationPatch.reasoning = params.adminNote.trim();
  }

  const { error: verErr } = await supabase
    .from('pin_verifications')
    .update(verificationPatch)
    .eq('location_id', params.locationId);

  if (verErr) {
    throw new Error(verErr.message);
  }

  verificationCache.delete(params.locationId);
  return updatedLocation;
}
