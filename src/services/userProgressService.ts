import { supabase } from '../lib/supabase';
import type { FilmingLocation } from '../types/location';
import {
  calculateTotalXp,
  evaluateEarnedBadges,
  type BadgeId,
  type PassportEntry,
} from '../utils/gamification';

export interface PassportState {
  entries: Record<string, PassportEntry>;
  badges: BadgeId[];
  xp: number;
}

const STORAGE_KEY = 'cinephileatlas_passport_v2';
const LEGACY_V1_KEY = 'cinephileatlas_user_progress_v1';
const LEGACY_FILMATLAS_KEY = 'filmatlas_user_progress_v1';

function buildEmptyState(): PassportState {
  return { entries: {}, badges: [], xp: 0 };
}

function hydrateLegacyIds(
  visitedIds: string[],
  bucketListIds: string[],
  locationMap: Map<string, FilmingLocation>
): Record<string, PassportEntry> {
  const entries: Record<string, PassportEntry> = {};

  for (const id of visitedIds) {
    const loc = locationMap.get(id);
    entries[id] = {
      locationId: id,
      isVisited: true,
      isBucketList: bucketListIds.includes(id),
      gpsVerified: false,
      recreatedPhotoUrl: null,
      city: loc?.realCity ?? '',
    };
  }

  for (const id of bucketListIds) {
    if (!entries[id]) {
      const loc = locationMap.get(id);
      entries[id] = {
        locationId: id,
        isVisited: false,
        isBucketList: true,
        gpsVerified: false,
        recreatedPhotoUrl: null,
        city: loc?.realCity ?? '',
      };
    }
  }

  return entries;
}

export function loadGuestPassport(locationMap: Map<string, FilmingLocation>): PassportState {
  try {
    const v2Raw = localStorage.getItem(STORAGE_KEY);
    if (v2Raw) {
      const parsed = JSON.parse(v2Raw) as Partial<PassportState>;
      const entries = parsed.entries ?? {};
      const badges = evaluateEarnedBadges(entries, locationMap);
      const xp = calculateTotalXp(entries);
      return { entries, badges, xp };
    }

    const legacyRaw =
      localStorage.getItem(LEGACY_V1_KEY) ?? localStorage.getItem(LEGACY_FILMATLAS_KEY);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw) as {
        visitedIds?: string[];
        bucketListIds?: string[];
      };
      const entries = hydrateLegacyIds(
        Array.isArray(parsed.visitedIds) ? parsed.visitedIds : [],
        Array.isArray(parsed.bucketListIds) ? parsed.bucketListIds : [],
        locationMap
      );
      const badges = evaluateEarnedBadges(entries, locationMap);
      const xp = calculateTotalXp(entries);
      const migrated: PassportState = { entries, badges, xp };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      return migrated;
    }

    return buildEmptyState();
  } catch {
    return buildEmptyState();
  }
}

export function saveGuestPassport(state: PassportState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

interface DbPassportRow {
  location_id: string;
  is_visited: boolean;
  is_bucket_list: boolean;
  gps_verified: boolean;
  recreated_photo_url: string | null;
  city: string | null;
  visited_at: string | null;
}

interface DbBadgeRow {
  badge_id: string;
}

class UserProgressService {
  async loadCloudPassport(
    userId: string,
    locationMap: Map<string, FilmingLocation>
  ): Promise<PassportState> {
    if (!supabase) return loadGuestPassport(locationMap);

    const [entriesRes, badgesRes] = await Promise.all([
      supabase
        .from('passport_entries')
        .select(
          'location_id, is_visited, is_bucket_list, gps_verified, recreated_photo_url, city, visited_at'
        )
        .eq('user_id', userId),
      supabase.from('user_badges').select('badge_id').eq('user_id', userId),
    ]);

    const entries: Record<string, PassportEntry> = {};
    for (const row of (entriesRes.data as DbPassportRow[] | null) ?? []) {
      entries[row.location_id] = {
        locationId: row.location_id,
        isVisited: Boolean(row.is_visited),
        isBucketList: Boolean(row.is_bucket_list),
        gpsVerified: Boolean(row.gps_verified),
        recreatedPhotoUrl: row.recreated_photo_url,
        city: row.city ?? locationMap.get(row.location_id)?.realCity ?? '',
        visitedAt: row.visited_at ?? undefined,
      };
    }

    const dbBadges = ((badgesRes.data as DbBadgeRow[] | null) ?? []).map(
      (b) => b.badge_id as BadgeId
    );
    const computedBadges = evaluateEarnedBadges(entries, locationMap);
    const mergedBadges = Array.from(new Set([...dbBadges, ...computedBadges]));
    const xp = calculateTotalXp(entries);

    return { entries, badges: mergedBadges, xp };
  }

  async persistCloudEntryAndRewards(
    userId: string,
    entry: PassportEntry,
    nextEntries: Record<string, PassportEntry>,
    locationMap: Map<string, FilmingLocation>
  ): Promise<{ badges: BadgeId[]; xp: number }> {
    const nextBadges = evaluateEarnedBadges(nextEntries, locationMap);
    const nextXp = calculateTotalXp(nextEntries);

    if (!supabase) {
      return { badges: nextBadges, xp: nextXp };
    }

    if (!entry.isVisited && !entry.isBucketList && !entry.recreatedPhotoUrl) {
      await supabase
        .from('passport_entries')
        .delete()
        .eq('user_id', userId)
        .eq('location_id', entry.locationId);
    } else {
      await supabase.from('passport_entries').upsert(
        {
          user_id: userId,
          location_id: entry.locationId,
          is_visited: entry.isVisited,
          is_bucket_list: entry.isBucketList,
          gps_verified: entry.gpsVerified,
          recreated_photo_url: entry.recreatedPhotoUrl ?? null,
          city: entry.city || locationMap.get(entry.locationId)?.realCity || '',
          visited_at: entry.visitedAt ?? (entry.isVisited ? new Date().toISOString() : null),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,location_id' }
      );
    }

    if (nextBadges.length > 0) {
      await supabase.from('user_badges').upsert(
        nextBadges.map((badgeId) => ({
          user_id: userId,
          badge_id: badgeId,
        })),
        { onConflict: 'user_id,badge_id' }
      );
    }

    await supabase
      .from('profiles')
      .update({ xp: nextXp, updated_at: new Date().toISOString() })
      .eq('id', userId);

    return { badges: nextBadges, xp: nextXp };
  }

  /**
   * Merges guest localStorage Passport entries into Supabase when user signs in / completes onboarding.
   */
  async syncGuestDataToCloud(
    userId: string,
    locationMap: Map<string, FilmingLocation>
  ): Promise<PassportState> {
    const guest = loadGuestPassport(locationMap);
    const cloud = await this.loadCloudPassport(userId, locationMap);

    const guestList = Object.values(guest.entries);
    if (!supabase || guestList.length === 0) {
      return cloud;
    }

    const mergedEntries: Record<string, PassportEntry> = { ...cloud.entries };
    const upserts: Array<Record<string, unknown>> = [];

    for (const g of guestList) {
      const existing = mergedEntries[g.locationId];
      const merged: PassportEntry = {
        locationId: g.locationId,
        isVisited: Boolean(existing?.isVisited || g.isVisited),
        isBucketList: Boolean(existing?.isBucketList || g.isBucketList),
        gpsVerified: Boolean(existing?.gpsVerified || g.gpsVerified),
        recreatedPhotoUrl: existing?.recreatedPhotoUrl ?? g.recreatedPhotoUrl ?? null,
        city: existing?.city || g.city || locationMap.get(g.locationId)?.realCity || '',
        visitedAt: existing?.visitedAt ?? g.visitedAt ?? new Date().toISOString(),
      };
      mergedEntries[g.locationId] = merged;

      if (merged.isVisited || merged.isBucketList || merged.recreatedPhotoUrl) {
        upserts.push({
          user_id: userId,
          location_id: merged.locationId,
          is_visited: merged.isVisited,
          is_bucket_list: merged.isBucketList,
          gps_verified: merged.gpsVerified,
          recreated_photo_url: merged.recreatedPhotoUrl ?? null,
          city: merged.city,
          visited_at: merged.visitedAt,
          updated_at: new Date().toISOString(),
        });
      }
    }

    if (upserts.length > 0) {
      await supabase
        .from('passport_entries')
        .upsert(upserts, { onConflict: 'user_id,location_id' });
    }

    const badges = evaluateEarnedBadges(mergedEntries, locationMap);
    const xp = calculateTotalXp(mergedEntries);

    if (badges.length > 0) {
      await supabase.from('user_badges').upsert(
        badges.map((badgeId) => ({ user_id: userId, badge_id: badgeId })),
        { onConflict: 'user_id,badge_id' }
      );
    }

    await supabase
      .from('profiles')
      .update({ xp, updated_at: new Date().toISOString() })
      .eq('id', userId);

    // Clear guest V2 storage after successful cloud merge so subsequent sign-outs stay clean
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(LEGACY_V1_KEY);
      localStorage.removeItem(LEGACY_FILMATLAS_KEY);
    } catch {
      // ignore
    }

    return { entries: mergedEntries, badges, xp };
  }
}

export const userProgressService = new UserProgressService();
