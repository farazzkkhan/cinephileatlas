import type { UserProfile } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import type { BadgeId, PassportEntry } from '../utils/gamification';

export interface LeaderboardRow {
  id: string;
  username: string;
  avatar_url: string | null;
  home_city: string | null;
  xp: number;
  cityVisitCount?: number;
}

export interface FriendRequestItem {
  friendshipId: string;
  profile: UserProfile;
}

export interface FriendComparisonData {
  profile: UserProfile;
  visitedIds: string[];
  badges: BadgeId[];
}

export type FriendshipRelationStatus =
  | 'none'
  | 'accepted'
  | 'outgoing_pending'
  | 'incoming_pending';

export interface PublicExplorerProfileData {
  profile: UserProfile;
  entries: PassportEntry[];
  badges: string[];
  dailyCompletedCount: number;
  globalRank: number | null;
  friendshipStatus: FriendshipRelationStatus;
  friendshipId: string | null;
}

export type PublicProfileFetchResult =
  | { status: 'found'; data: PublicExplorerProfileData }
  | { status: 'not_found' }
  | { status: 'unavailable' };

export async function fetchGlobalLeaderboard(currentUserId?: string): Promise<{
  top50: LeaderboardRow[];
  myRank: number | null;
  myRow: LeaderboardRow | null;
}> {
  if (!supabase) return { top50: [], myRank: null, myRow: null };

  const { data } = await supabase
    .from('profiles')
    .select('id, username, avatar_url, home_city, xp')
    .not('username', 'is', null)
    .order('xp', { ascending: false })
    .limit(50);

  const top50 = ((data ?? []) as LeaderboardRow[]).filter((r) => Boolean(r.username));

  let myRank: number | null = null;
  let myRow: LeaderboardRow | null = null;

  if (currentUserId) {
    const idx = top50.findIndex((r) => r.id === currentUserId);
    if (idx !== -1) {
      myRank = idx + 1;
      myRow = top50[idx];
    } else {
      const { data: meData } = await supabase
        .from('profiles')
        .select('id, username, avatar_url, home_city, xp')
        .eq('id', currentUserId)
        .maybeSingle();

      if (meData && meData.username) {
        myRow = meData as LeaderboardRow;
        const { count } = await supabase
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .not('username', 'is', null)
          .gt('xp', myRow.xp);
        myRank = (count ?? 0) + 1;
      }
    }
  }

  return { top50, myRank, myRow };
}

export async function fetchFriendsLeaderboard(currentUserId: string): Promise<LeaderboardRow[]> {
  if (!supabase) return [];

  const { data: ships } = await supabase
    .from('friendships')
    .select('requester_id, addressee_id')
    .eq('status', 'accepted')
    .or(`requester_id.eq.${currentUserId},addressee_id.eq.${currentUserId}`);

  const ids = new Set<string>([currentUserId]);
  for (const s of ships ?? []) {
    ids.add(s.requester_id);
    ids.add(s.addressee_id);
  }

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, username, avatar_url, home_city, xp')
    .in('id', Array.from(ids))
    .not('username', 'is', null)
    .order('xp', { ascending: false });

  return (profiles ?? []) as LeaderboardRow[];
}

export async function fetchVisitedCities(): Promise<string[]> {
  if (!supabase) return [];

  const { data } = await supabase
    .from('passport_entries')
    .select('city')
    .eq('is_visited', true)
    .neq('city', '');

  const counts = new Map<string, number>();
  for (const row of data ?? []) {
    const c = (row.city as string | null)?.trim();
    if (!c) continue;
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([city]) => city);
}

export async function fetchCityLeaderboard(city: string): Promise<LeaderboardRow[]> {
  if (!supabase || !city) return [];

  const { data: entries } = await supabase
    .from('passport_entries')
    .select('user_id, location_id')
    .eq('is_visited', true)
    .ilike('city', city);

  const userLocations = new Map<string, Set<string>>();
  for (const row of entries ?? []) {
    const uid = row.user_id as string;
    const lid = row.location_id as string;
    if (!userLocations.has(uid)) userLocations.set(uid, new Set());
    userLocations.get(uid)!.add(lid);
  }

  const userIds = Array.from(userLocations.keys());
  if (userIds.length === 0) return [];

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, username, avatar_url, home_city, xp')
    .in('id', userIds)
    .not('username', 'is', null);

  const rows: LeaderboardRow[] = ((profiles ?? []) as LeaderboardRow[]).map((p) => ({
    ...p,
    cityVisitCount: userLocations.get(p.id)?.size ?? 0,
  }));

  rows.sort((a, b) => {
    const diff = (b.cityVisitCount ?? 0) - (a.cityVisitCount ?? 0);
    return diff !== 0 ? diff : b.xp - a.xp;
  });

  return rows;
}

export async function fetchFriendshipsState(currentUserId: string): Promise<{
  accepted: FriendRequestItem[];
  incomingPending: FriendRequestItem[];
  outgoingPendingIds: string[];
}> {
  if (!supabase) {
    return { accepted: [], incomingPending: [], outgoingPendingIds: [] };
  }

  const { data: rows } = await supabase
    .from('friendships')
    .select('id, requester_id, addressee_id, status')
    .or(`requester_id.eq.${currentUserId},addressee_id.eq.${currentUserId}`);

  const ships = (rows ?? []) as Array<{
    id: string;
    requester_id: string;
    addressee_id: string;
    status: string;
  }>;

  const otherIds = new Set<string>();
  for (const s of ships) {
    const other = s.requester_id === currentUserId ? s.addressee_id : s.requester_id;
    otherIds.add(other);
  }

  const profileMap = new Map<string, UserProfile>();
  if (otherIds.size > 0) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('*')
      .in('id', Array.from(otherIds));

    for (const p of (profiles ?? []) as UserProfile[]) {
      profileMap.set(p.id, p);
    }
  }

  const accepted: FriendRequestItem[] = [];
  const incomingPending: FriendRequestItem[] = [];
  const outgoingPendingIds: string[] = [];

  for (const s of ships) {
    const otherId = s.requester_id === currentUserId ? s.addressee_id : s.requester_id;
    const otherProfile = profileMap.get(otherId);
    if (!otherProfile) continue;

    if (s.status === 'accepted') {
      accepted.push({ friendshipId: s.id, profile: otherProfile });
    } else if (s.status === 'pending') {
      if (s.addressee_id === currentUserId) {
        incomingPending.push({ friendshipId: s.id, profile: otherProfile });
      } else {
        outgoingPendingIds.push(otherId);
      }
    }
  }

  return { accepted, incomingPending, outgoingPendingIds };
}

export async function searchUsersByUsername(
  queryText: string,
  currentUserId: string
): Promise<UserProfile[]> {
  if (!supabase) return [];
  const clean = queryText.trim().replace(/^@/, '').toLowerCase();
  if (clean.length < 2) return [];

  const { data } = await supabase
    .from('profiles')
    .select('*')
    .ilike('username', `%${clean}%`)
    .neq('id', currentUserId)
    .not('username', 'is', null)
    .limit(10);

  return (data ?? []) as UserProfile[];
}

export async function sendFriendRequest(
  requesterId: string,
  addresseeId: string
): Promise<{ error?: string }> {
  if (!supabase) return { error: 'Supabase not configured' };

  const { data: existing } = await supabase
    .from('friendships')
    .select('id, status')
    .or(
      `and(requester_id.eq.${requesterId},addressee_id.eq.${addresseeId}),and(requester_id.eq.${addresseeId},addressee_id.eq.${requesterId})`
    )
    .maybeSingle();

  if (existing) {
    if (existing.status === 'accepted') return { error: 'Already friends!' };
    if (existing.status === 'pending') return { error: 'Friend request already pending.' };
    await supabase
      .from('friendships')
      .update({ requester_id: requesterId, addressee_id: addresseeId, status: 'pending' })
      .eq('id', existing.id);
    return {};
  }

  const { error } = await supabase.from('friendships').insert({
    requester_id: requesterId,
    addressee_id: addresseeId,
    status: 'pending',
  });

  return error ? { error: error.message } : {};
}

export async function respondToFriendRequest(
  friendshipId: string,
  accept: boolean
): Promise<void> {
  if (!supabase) return;
  await supabase
    .from('friendships')
    .update({ status: accept ? 'accepted' : 'declined' })
    .eq('id', friendshipId);
}

export async function fetchFriendComparisonData(
  friendProfile: UserProfile
): Promise<FriendComparisonData> {
  if (!supabase) {
    return { profile: friendProfile, visitedIds: [], badges: [] };
  }

  const [entriesRes, badgesRes] = await Promise.all([
    supabase
      .from('passport_entries')
      .select('location_id')
      .eq('user_id', friendProfile.id)
      .eq('is_visited', true),
    supabase.from('user_badges').select('badge_id').eq('user_id', friendProfile.id),
  ]);

  return {
    profile: friendProfile,
    visitedIds: (entriesRes.data ?? []).map((r) => r.location_id as string),
    badges: (badgesRes.data ?? []).map((b) => b.badge_id as BadgeId),
  };
}

export async function fetchPublicExplorerProfile(
  rawUsername: string,
  viewerUserId?: string
): Promise<PublicProfileFetchResult> {
  if (!supabase) return { status: 'unavailable' };

  const cleanHandle = rawUsername.trim().replace(/^@+/, '');
  if (!cleanHandle) return { status: 'not_found' };

  const { data: profileData, error: profileErr } = await supabase
    .from('profiles')
    .select('*')
    .ilike('username', cleanHandle)
    .maybeSingle();

  if (profileErr || !profileData) {
    return { status: 'not_found' };
  }

  const profile = profileData as UserProfile;

  const [entriesRes, badgesRes, dailyRes, rankRes, shipRes] = await Promise.all([
    supabase
      .from('passport_entries')
      .select(
        'location_id, is_visited, is_bucket_list, gps_verified, recreated_photo_url, city, visited_at'
      )
      .eq('user_id', profile.id),
    supabase.from('user_badges').select('badge_id').eq('user_id', profile.id),
    supabase
      .from('daily_challenge_attempts')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', profile.id),
    supabase
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .not('username', 'is', null)
      .gt('xp', profile.xp ?? 0),
    viewerUserId && viewerUserId !== profile.id
      ? supabase
          .from('friendships')
          .select('id, requester_id, addressee_id, status')
          .or(
            `and(requester_id.eq.${viewerUserId},addressee_id.eq.${profile.id}),and(requester_id.eq.${profile.id},addressee_id.eq.${viewerUserId})`
          )
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const entries: PassportEntry[] = (entriesRes.data ?? []).map((r) => ({
    locationId: r.location_id as string,
    isVisited: Boolean(r.is_visited),
    isBucketList: Boolean(r.is_bucket_list),
    gpsVerified: Boolean(r.gps_verified),
    recreatedPhotoUrl: (r.recreated_photo_url as string | null) ?? null,
    city: (r.city as string) ?? '',
    visitedAt: (r.visited_at as string | undefined) ?? undefined,
  }));

  const badges = (badgesRes.data ?? []).map((b) => b.badge_id as string);
  const dailyCompletedCount = dailyRes.count ?? 0;
  const globalRank = rankRes.count !== null ? rankRes.count + 1 : null;

  let friendshipStatus: FriendshipRelationStatus = 'none';
  let friendshipId: string | null = null;
  const ship = shipRes.data as {
    id: string;
    requester_id: string;
    addressee_id: string;
    status: string;
  } | null;

  if (ship) {
    friendshipId = ship.id;
    if (ship.status === 'accepted') {
      friendshipStatus = 'accepted';
    } else if (ship.status === 'pending') {
      friendshipStatus =
        ship.requester_id === viewerUserId ? 'outgoing_pending' : 'incoming_pending';
    }
  }

  return {
    status: 'found',
    data: {
      profile,
      entries,
      badges,
      dailyCompletedCount,
      globalRank,
      friendshipStatus,
      friendshipId,
    },
  };
}
