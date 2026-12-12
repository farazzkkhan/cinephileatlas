import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Bookmark,
  Camera,
  Check,
  CheckCircle2,
  Clapperboard,
  Compass,
  Copy,
  Edit3,
  Flame,
  Loader2,
  MapPin,
  Share2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  fetchPublicExplorerProfile,
  respondToFriendRequest,
  sendFriendRequest,
  type FriendComparisonData,
  type PublicExplorerProfileData,
} from '../services/socialService';
import type { FilmingLocation, MediaType } from '../types/location';
import {
  BADGE_DEFINITIONS,
  getExplorerRank,
  type BadgeId,
  type PassportEntry,
} from '../utils/gamification';
import { getMediaPinStyle, normalizeMediaType } from '../utils/mediaPinStyle';
import { AvatarPicker, CinemaAvatar } from './CinemaAvatar';
import { TiltCard3D } from './Cinema3DDecor';

interface UserProfilePageProps {
  username: string | null;
  allLocations: FilmingLocation[];
  onClose: () => void;
  onSelectLocation: (location: FilmingLocation) => void;
  onCompareFriend: (data: FriendComparisonData) => void;
  onFriendshipsChanged?: () => void;
}

type ProfileTab = 'visited' | 'recreated' | 'bucketList';
type CategoryChip = 'all' | MediaType;

export const UserProfilePage = memo(function UserProfilePage({
  username,
  allLocations,
  onClose,
  onSelectLocation,
  onCompareFriend,
  onFriendshipsChanged,
}: UserProfilePageProps) {
  const { user, signInWithGoogle, updateProfileLocally } = useAuth();

  const [loading, setLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [profileData, setProfileData] = useState<PublicExplorerProfileData | null>(null);

  const [tab, setTab] = useState<ProfileTab>('visited');
  const [categoryChip, setCategoryChip] = useState<CategoryChip>('all');
  const [shareCopied, setShareCopied] = useState(false);

  // Friend action state
  const [friendActionLoading, setFriendActionLoading] = useState(false);
  const [friendActionFeedback, setFriendActionFeedback] = useState<string | null>(null);

  // Own-profile editor state
  const [isEditingOwn, setIsEditingOwn] = useState(false);
  const [editHomeCity, setEditHomeCity] = useState('');
  const [editAvatarUrl, setEditAvatarUrl] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!username) return;
    setLoading(true);
    setNotFound(false);
    setFriendActionFeedback(null);
    try {
      const res = await fetchPublicExplorerProfile(username, user?.id);
      if (res.status === 'found') {
        setProfileData(res.data);
        setEditHomeCity(res.data.profile.home_city ?? '');
        setEditAvatarUrl(res.data.profile.avatar_url ?? null);
      } else {
        setProfileData(null);
        setNotFound(true);
      }
    } finally {
      setLoading(false);
    }
  }, [username, user?.id]);

  useEffect(() => {
    setTab('visited');
    setCategoryChip('all');
    setIsEditingOwn(false);
    setShareCopied(false);
    if (username) {
      void loadProfile();
    } else {
      setProfileData(null);
      setNotFound(false);
    }
  }, [username, loadProfile]);

  const locationMap = useMemo(() => {
    const map = new Map<string, FilmingLocation>();
    for (const loc of allLocations) map.set(loc.id, loc);
    return map;
  }, [allLocations]);

  const googlePhotoUrl = useMemo(() => {
    if (!user) return null;
    const meta = user.user_metadata ?? {};
    return (
      (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
      (typeof meta.picture === 'string' && meta.picture) ||
      null
    );
  }, [user]);

  const visitedItems = useMemo(() => {
    if (!profileData) return [];
    return profileData.entries
      .filter((e) => e.isVisited)
      .map((entry) => ({ entry, location: locationMap.get(entry.locationId) }))
      .filter((x): x is { entry: PassportEntry; location: FilmingLocation } => Boolean(x.location));
  }, [profileData, locationMap]);

  const recreatedItems = useMemo(() => {
    if (!profileData) return [];
    return profileData.entries
      .filter((e) => Boolean(e.recreatedPhotoUrl))
      .map((entry) => ({ entry, location: locationMap.get(entry.locationId) }))
      .filter((x): x is { entry: PassportEntry; location: FilmingLocation } => Boolean(x.location));
  }, [profileData, locationMap]);

  const bucketItems = useMemo(() => {
    if (!profileData) return [];
    return profileData.entries
      .filter((e) => e.isBucketList)
      .map((entry) => ({ entry, location: locationMap.get(entry.locationId) }))
      .filter((x): x is { entry: PassportEntry; location: FilmingLocation } => Boolean(x.location));
  }, [profileData, locationMap]);

  const categoryCounts = useMemo(() => {
    const counts: Record<MediaType, number> = { movie: 0, tv: 0, anime: 0, game: 0 };
    for (const item of visitedItems) {
      const mt = normalizeMediaType(item.location.mediaType);
      counts[mt] += 1;
    }
    return counts;
  }, [visitedItems]);

  const filteredVisitedItems = useMemo(() => {
    if (categoryChip === 'all') return visitedItems;
    return visitedItems.filter(
      (item) => normalizeMediaType(item.location.mediaType) === categoryChip
    );
  }, [visitedItems, categoryChip]);

  const gpsVerifiedCount = useMemo(
    () => visitedItems.filter((item) => item.entry.gpsVerified).length,
    [visitedItems]
  );

  if (!username) return null;

  const cleanHandle = username.trim().replace(/^@+/, '');

  const handleShareProfile = async (targetHandle: string, useNativeShare = true) => {
    const url = `${window.location.origin}/u/${encodeURIComponent(targetHandle)}`;
    if (useNativeShare && navigator.share) {
      try {
        await navigator.share({
          title: `@${targetHandle} on CinephileAtlas`,
          text: `Check out @${targetHandle}’s Film Passport on CinephileAtlas!`,
          url,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2500);
    } catch {
      setFriendActionFeedback(`Share link: ${url}`);
    }
  };

  const handleFriendAction = async () => {
    if (!profileData) return;
    if (!user) {
      await signInWithGoogle();
      return;
    }
    if (friendActionLoading || user.id === profileData.profile.id) return;

    setFriendActionLoading(true);
    setFriendActionFeedback(null);

    try {
      if (profileData.friendshipStatus === 'none') {
        const res = await sendFriendRequest(user.id, profileData.profile.id);
        if (res.error) {
          setFriendActionFeedback(res.error);
        } else {
          setProfileData((prev) =>
            prev ? { ...prev, friendshipStatus: 'outgoing_pending' } : prev
          );
          onFriendshipsChanged?.();
        }
      } else if (
        profileData.friendshipStatus === 'incoming_pending' &&
        profileData.friendshipId
      ) {
        await respondToFriendRequest(profileData.friendshipId, true);
        setProfileData((prev) => (prev ? { ...prev, friendshipStatus: 'accepted' } : prev));
        onFriendshipsChanged?.();
      }
    } finally {
      setFriendActionLoading(false);
    }
  };

  const handleSaveOwnProfile = async () => {
    if (!user || !supabase || !profileData || user.id !== profileData.profile.id) return;
    setIsSavingEdit(true);
    try {
      const nextCity = editHomeCity.trim() || null;
      const { error } = await supabase
        .from('profiles')
        .update({
          avatar_url: editAvatarUrl,
          home_city: nextCity,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id);

      if (!error) {
        updateProfileLocally({ avatar_url: editAvatarUrl, home_city: nextCity });
        setProfileData((prev) =>
          prev
            ? {
                ...prev,
                profile: {
                  ...prev.profile,
                  avatar_url: editAvatarUrl,
                  home_city: nextCity,
                },
              }
            : prev
        );
        setIsEditingOwn(false);
      }
    } finally {
      setIsSavingEdit(false);
    }
  };

  const isOwnProfile = Boolean(user && profileData && user.id === profileData.profile.id);
  const displayProfile = profileData?.profile;
  const rank = getExplorerRank(displayProfile?.xp ?? 0);

  return (
    <div
      style={{
        paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))',
      }}
      className="fixed inset-0 z-40 bg-zinc-950/96 backdrop-blur-2xl text-zinc-100 overflow-y-auto overflow-x-hidden atlas-scroll pointer-events-auto"
    >
      {/* Sticky Obsidian Top Bar */}
      <header
        style={{ paddingTop: 'max(0.65rem, env(safe-area-inset-top))' }}
        className="sticky top-0 z-20 bg-zinc-950/90 backdrop-blur-xl border-b border-white/10 px-3 sm:px-6 pb-3"
      >
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-3 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-xs sm:text-sm font-bold text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Map</span>
          </button>

          <div className="min-w-0 px-2 text-center">
            <span className="text-xs sm:text-sm font-mono font-bold text-amber-300 truncate block">
              @{displayProfile?.username ?? cleanHandle}
            </span>
          </div>

          <button
            type="button"
            disabled={!displayProfile}
            onClick={() =>
              void handleShareProfile(displayProfile?.username ?? cleanHandle, true)
            }
            className="min-h-[44px] px-3 rounded-full bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-bold text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            {shareCopied ? (
              <>
                <Check className="w-4 h-4 text-emerald-300" />
                <span>Link Copied!</span>
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4" />
                <span className="hidden sm:inline">Share Profile</span>
                <span className="sm:hidden">Share</span>
              </>
            )}
          </button>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-3 sm:px-6 pt-5 space-y-5">
        {loading ? (
          <div className="py-24 flex flex-col items-center gap-3 text-zinc-400">
            <Loader2 className="w-8 h-8 animate-spin text-rose-500" />
            <p className="text-sm font-medium">Opening Explorer Passport…</p>
          </div>
        ) : notFound || !profileData || !displayProfile ? (
          /* Cinema-Themed Explorer Not Found State */
          <div className="my-10 p-8 rounded-3xl bg-zinc-900/90 border border-white/15 text-center space-y-4 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-rose-500/15 border border-rose-400/30 text-rose-400 flex items-center justify-center mx-auto">
              <Clapperboard className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-display font-extrabold text-white">
                Explorer Not Found
              </h1>
              <p className="text-xs sm:text-sm text-zinc-400 max-w-md mx-auto leading-relaxed">
                We couldn’t find an explorer matching{' '}
                <span className="font-mono font-bold text-amber-300">@{cleanHandle}</span> on
                CinephileAtlas. Check the spelling or return to the globe.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Return to Atlas</span>
            </button>
          </div>
        ) : (
          <>
            {/* Hero Profile Header Card (3D Tilt) */}
            <TiltCard3D className="rounded-3xl">
              <div className="rounded-3xl bg-gradient-to-br from-zinc-900 via-zinc-950 to-rose-950/35 border border-white/15 shadow-2xl overflow-hidden">
                <div className="h-3 w-full bg-zinc-900 film-perforated-top border-b border-white/10" />

                <div className="p-4 sm:p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <CinemaAvatar
                        avatarUrl={displayProfile.avatar_url}
                        username={displayProfile.username}
                        size={72}
                        className="border-2 border-amber-400/80 shadow-[0_0_24px_rgba(245,158,11,0.3)] shrink-0"
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h1 className="text-xl sm:text-2xl font-display font-extrabold text-white truncate">
                            @{displayProfile.username}
                          </h1>
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[11px] font-bold inline-flex items-center gap-1">
                            <Award className="w-3 h-3" />
                            {rank.title}
                          </span>
                        </div>

                        {displayProfile.display_name && (
                          <div className="text-xs sm:text-sm font-medium text-zinc-300 truncate">
                            {displayProfile.display_name}
                          </div>
                        )}

                        {displayProfile.home_city && (
                          <div className="text-xs text-zinc-400 inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                            <span>{displayProfile.home_city}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Context-Aware Action Buttons */}
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                      {isOwnProfile ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void handleShareProfile(displayProfile.username ?? cleanHandle, false)
                            }
                            className="flex-1 sm:flex-none min-h-[44px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            {shareCopied ? (
                              <>
                                <Check className="w-4 h-4 text-emerald-400" />
                                <span>Link Copied!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-4 h-4 text-amber-300" />
                                <span>Copy My Profile Link</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsEditingOwn((p) => !p)}
                            className="flex-1 sm:flex-none min-h-[44px] px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                            <span>Edit Avatar & City</span>
                          </button>
                        </>
                      ) : (
                        <>
                          {profileData.friendshipStatus === 'accepted' ? (
                            <span className="flex-1 sm:flex-none min-h-[44px] px-3.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold inline-flex items-center justify-center gap-1.5">
                              <UserCheck className="w-4 h-4" />
                              <span>Friends ✓</span>
                            </span>
                          ) : profileData.friendshipStatus === 'outgoing_pending' ? (
                            <span className="flex-1 sm:flex-none min-h-[44px] px-3.5 rounded-xl bg-zinc-800 border border-white/15 text-zinc-300 text-xs font-bold inline-flex items-center justify-center gap-1.5">
                              <Check className="w-4 h-4 text-amber-300" />
                              <span>Request Sent</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={friendActionLoading}
                              onClick={() => void handleFriendAction()}
                              className="flex-1 sm:flex-none min-h-[44px] px-3.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              {friendActionLoading ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <UserPlus className="w-4 h-4 text-rose-600" />
                              )}
                              <span>
                                {profileData.friendshipStatus === 'incoming_pending'
                                  ? 'Accept Request'
                                  : 'Add Friend'}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              onCompareFriend({
                                profile: displayProfile,
                                visitedIds: visitedItems.map((v) => v.location.id),
                                badges: profileData.badges as BadgeId[],
                              });
                              onClose();
                            }}
                            className="flex-1 sm:flex-none min-h-[44px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Compass className="w-4 h-4" />
                            <span>Compare on Map</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {friendActionFeedback && (
                    <p className="text-xs text-amber-300 font-medium">{friendActionFeedback}</p>
                  )}

                  {/* Animated XP Progress Bar */}
                  <div>
                    <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400 mb-1.5">
                      <span>{rank.title}</span>
                      <span>
                        {rank.nextTitle && rank.nextMinXp !== null
                          ? `${Math.max(0, rank.nextMinXp - (displayProfile.xp ?? 0))} XP to ${rank.nextTitle}`
                          : 'Max Rank Achieved'}
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        style={{ width: `${rank.progressPercent}%` }}
                        className="h-full bg-gradient-to-r from-amber-400 via-amber-500 to-rose-500 rounded-full transition-all duration-500"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </TiltCard3D>

            {/* Inline Avatar & Home City Editor (Own Profile Only) */}
            {isOwnProfile && isEditingOwn && (
              <div className="p-4 sm:p-5 rounded-3xl bg-zinc-900/90 border border-amber-400/35 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white">Edit Avatar & Home City</h2>
                  <button
                    type="button"
                    onClick={() => setIsEditingOwn(false)}
                    className="text-xs text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Home City
                  </label>
                  <input
                    type="text"
                    value={editHomeCity}
                    onChange={(e) => setEditHomeCity(e.target.value)}
                    placeholder="e.g., London, New York, Tokyo"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-white/15 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400 select-text"
                  />
                </div>

                <AvatarPicker
                  selectedAvatarUrl={editAvatarUrl}
                  googlePhotoUrl={googlePhotoUrl}
                  onSelect={(val) => setEditAvatarUrl(val)}
                  isSaving={isSavingEdit}
                />

                <button
                  type="button"
                  disabled={isSavingEdit}
                  onClick={() => void handleSaveOwnProfile()}
                  className="w-full min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isSavingEdit && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Save Profile Changes</span>
                </button>
              </div>
            )}

            {/* 4-Card Stats Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3.5 rounded-2xl bg-zinc-900/85 border border-white/10 space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Total XP
                </div>
                <div className="text-lg sm:text-xl font-mono font-extrabold text-amber-300">
                  {(displayProfile.xp ?? 0).toLocaleString()}
                </div>
                <div className="text-[11px] font-mono text-zinc-400">
                  {profileData.globalRank ? `Global Rank #${profileData.globalRank}` : 'Explorer'}
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-zinc-900/85 border border-white/10 space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Visited Spots
                </div>
                <div className="text-lg sm:text-xl font-mono font-extrabold text-white">
                  {visitedItems.length}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-zinc-300 pt-0.5">
                  <span className="inline-flex items-center gap-1">
                    <span
                      style={{ backgroundColor: '#E11D48' }}
                      className="w-2 h-2 rounded-full"
                    />
                    {categoryCounts.movie}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span
                      style={{ backgroundColor: '#2563EB' }}
                      className="w-2 h-2 rounded-full"
                    />
                    {categoryCounts.tv}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span
                      style={{ backgroundColor: '#9333EA' }}
                      className="w-2 h-2 rounded-full"
                    />
                    {categoryCounts.anime}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span
                      style={{ backgroundColor: '#10B981' }}
                      className="w-2 h-2 rounded-full"
                    />
                    {categoryCounts.game}
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-zinc-900/85 border border-white/10 space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  GPS Stamps
                </div>
                <div className="text-lg sm:text-xl font-mono font-extrabold text-amber-400">
                  {gpsVerifiedCount}
                </div>
                <div className="text-[11px] text-zinc-400">Verified on-site</div>
              </div>

              <div className="p-3.5 rounded-2xl bg-zinc-900/85 border border-white/10 space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Daily Challenges
                </div>
                <div className="text-lg sm:text-xl font-mono font-extrabold text-emerald-400 flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{profileData.dailyCompletedCount}</span>
                </div>
                <div className="text-[11px] text-zinc-400">Days played</div>
              </div>
            </div>

            {/* Trophy Case (Unlocked Badges) */}
            <section className="p-4 sm:p-5 rounded-3xl bg-zinc-900/80 border border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-amber-400" />
                  <span>Trophy Case ({profileData.badges.length})</span>
                </h2>
              </div>

              {profileData.badges.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  No badges unlocked yet. Log filming spots, stand-in illusions, and GPS stamps
                  to earn medallions.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {profileData.badges.map((badgeId, idx) => {
                    const def = BADGE_DEFINITIONS.find((b) => b.id === badgeId);
                    const tilt = idx % 2 === 0 ? '-rotate-1' : 'rotate-1';
                    const name =
                      def?.name ??
                      badgeId
                        .replace(/_/g, ' ')
                        .replace(/\b\w/g, (c) => c.toUpperCase());
                    const desc = def?.description ?? 'Special CinephileAtlas Achievement';

                    return (
                      <div
                        key={badgeId}
                        className={`p-3 rounded-2xl border-2 border-dashed border-amber-400/70 bg-amber-500/12 text-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.18)] ${tilt}`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-8 h-8 rounded-xl bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
                            <Award className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold truncate">{name}</div>
                            <div className="text-[10px] text-amber-200/80 line-clamp-2 leading-snug">
                              {desc}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Interactive Passport Tabs */}
            <section className="space-y-3">
              <div className="grid grid-cols-3 rounded-2xl bg-zinc-900 p-1 border border-white/10">
                <button
                  type="button"
                  onClick={() => setTab('visited')}
                  className={`min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    tab === 'visited' ? 'bg-zinc-800 text-white shadow-xs' : 'text-zinc-400'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">Visited ({visitedItems.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('recreated')}
                  className={`min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    tab === 'recreated' ? 'bg-zinc-800 text-white shadow-xs' : 'text-zinc-400'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span className="truncate">Shots ({recreatedItems.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('bucketList')}
                  className={`min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    tab === 'bucketList' ? 'bg-zinc-800 text-white shadow-xs' : 'text-zinc-400'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">Bucket ({bucketItems.length})</span>
                </button>
              </div>

              {tab === 'visited' && (
                <div className="space-y-3">
                  {/* Category Filter Chips */}
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                    {(
                      [
                        { id: 'all', label: 'All', hex: '#A1A1AA' },
                        { id: 'movie', label: 'Movies', hex: '#E11D48' },
                        { id: 'tv', label: 'TV', hex: '#2563EB' },
                        { id: 'anime', label: 'Anime', hex: '#9333EA' },
                        { id: 'game', label: 'Games', hex: '#10B981' },
                      ] as const
                    ).map((chip) => {
                      const active = categoryChip === chip.id;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setCategoryChip(chip.id)}
                          className={`shrink-0 min-h-[38px] px-3 rounded-full border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                            active
                              ? 'bg-white text-zinc-950 border-white'
                              : 'bg-zinc-900 text-zinc-300 border-white/10 hover:border-white/25'
                          }`}
                        >
                          <span
                            style={{ backgroundColor: chip.hex }}
                            className="w-2 h-2 rounded-full"
                          />
                          <span>{chip.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {filteredVisitedItems.length === 0 ? (
                    <div className="p-8 rounded-2xl bg-zinc-900/60 border border-white/10 text-center text-xs text-zinc-400">
                      No visited filming locations in this category yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {filteredVisitedItems.map(({ entry, location }) => {
                        const style = getMediaPinStyle(location.mediaType);
                        return (
                          <button
                            key={location.id}
                            type="button"
                            onClick={() => {
                              onSelectLocation(location);
                              onClose();
                            }}
                            className="w-full text-left p-3.5 rounded-2xl bg-zinc-900/80 hover:bg-zinc-900 border border-white/10 hover:border-white/25 transition-all flex items-start justify-between gap-3 cursor-pointer"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  style={{
                                    backgroundColor: `${style.fill}26`,
                                    color: style.fill,
                                    borderColor: `${style.fill}55`,
                                  }}
                                  className="px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase"
                                >
                                  {style.shortLabel}
                                </span>
                                {entry.gpsVerified && (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40 text-[10px] font-mono font-bold inline-flex items-center gap-1">
                                    <Award className="w-3 h-3" />
                                    GPS Verified
                                  </span>
                                )}
                              </div>
                              <div className="text-sm font-bold text-white truncate">
                                {location.movieTitle}
                              </div>
                              <div className="text-xs text-zinc-400 truncate">
                                {location.realSpot} · {location.realCity}
                              </div>
                            </div>
                            <MapPin
                              style={{ color: style.fill }}
                              className="w-4 h-4 shrink-0 mt-1"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {tab === 'recreated' &&
                (recreatedItems.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-zinc-900/60 border border-white/10 text-center space-y-2">
                    <Camera className="w-8 h-8 text-zinc-500 mx-auto" />
                    <p className="text-sm font-bold text-zinc-200">No Recreated Shots Yet</p>
                    <p className="text-xs text-zinc-400">
                      Use “Recreate the Shot” at a filming spot to capture your side-by-side photo.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {recreatedItems.map(({ entry, location }) => (
                      <button
                        key={location.id}
                        type="button"
                        onClick={() => {
                          onSelectLocation(location);
                          onClose();
                        }}
                        className="text-left rounded-2xl overflow-hidden bg-zinc-900/85 border border-white/10 hover:border-rose-400/50 transition-all cursor-pointer group"
                      >
                        <img
                          src={entry.recreatedPhotoUrl ?? ''}
                          alt={`${location.movieTitle} recreated shot`}
                          className="w-full h-44 object-cover group-hover:scale-[1.02] transition-transform"
                        />
                        <div className="p-3">
                          <div className="text-xs font-bold text-white truncate">
                            {location.movieTitle}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate">
                            {location.realSpot} · {location.realCity}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                ))}

              {tab === 'bucketList' &&
                (bucketItems.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-zinc-900/60 border border-white/10 text-center text-xs text-zinc-400">
                    No Bucket List spots saved yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {bucketItems.map(({ location }) => {
                      const style = getMediaPinStyle(location.mediaType);
                      return (
                        <button
                          key={location.id}
                          type="button"
                          onClick={() => {
                            onSelectLocation(location);
                            onClose();
                          }}
                          className="w-full text-left p-3.5 rounded-2xl bg-zinc-900/80 hover:bg-zinc-900 border border-white/10 hover:border-amber-400/50 transition-all flex items-start justify-between gap-3 cursor-pointer"
                        >
                          <div className="min-w-0 space-y-1">
                            <span
                              style={{
                                backgroundColor: `${style.fill}26`,
                                color: style.fill,
                                borderColor: `${style.fill}55`,
                              }}
                              className="inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase"
                            >
                              {style.shortLabel}
                            </span>
                            <div className="text-sm font-bold text-white truncate">
                              {location.movieTitle}
                            </div>
                            <div className="text-xs text-zinc-400 truncate">
                              {location.realSpot} · {location.realCity}
                            </div>
                          </div>
                          <Bookmark className="w-4 h-4 text-amber-400 shrink-0 mt-1" />
                        </button>
                      );
                    })}
                  </div>
                ))}
            </section>
          </>
        )}
      </div>
    </div>
  );
});
