import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Bookmark,
  Camera,
  Check,
  CheckCircle2,
  Clapperboard,
  Columns2,
  Copy,
  Edit3,
  Film,
  Flame,
  Gamepad2,
  Loader2,
  MapPin,
  Share2,
  Sparkles,
  Tv,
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

interface UserProfilePageProps {
  username: string | null;
  allLocations: FilmingLocation[];
  googleMapsApiKey?: string;
  onClose: () => void;
  onSelectLocation: (location: FilmingLocation) => void;
  onCompareFriend: (data: FriendComparisonData) => void;
  onFriendshipsChanged?: () => void;
}

type ProfileTab = 'visited' | 'recreated' | 'bucketList';
type CategoryChip = 'all' | MediaType;

function VisualLocationCard({
  location,
  gpsVerified,
  googleMapsApiKey,
  onClick,
}: {
  location: FilmingLocation;
  gpsVerified?: boolean;
  googleMapsApiKey?: string;
  onClick: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const style = getMediaPinStyle(location.mediaType);
  const mediaType = style.mediaType;

  const streetViewFallback = googleMapsApiKey
    ? `https://maps.googleapis.com/maps/api/streetview?size=640x400&location=${location.lat},${location.lng}&return_error_code=true&key=${encodeURIComponent(
        googleMapsApiKey
      )}`
    : null;

  const photoUrl = !imgFailed
    ? location.proofImageUrl ||
      location.sceneStillUrl ||
      location.tmdbBackdropUrl ||
      location.realLifePhotoUrl ||
      streetViewFallback
    : null;

  const fallbackIcon =
    mediaType === 'game' ? (
      <Gamepad2 className="w-7 h-7 opacity-40" />
    ) : mediaType === 'tv' ? (
      <Tv className="w-7 h-7 opacity-40" />
    ) : mediaType === 'anime' ? (
      <Sparkles className="w-7 h-7 opacity-40" />
    ) : (
      <Film className="w-7 h-7 opacity-40" />
    );

  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative w-full text-left rounded-2xl overflow-hidden border border-white/10 hover:border-white/20 bg-zinc-900/90 transition-all duration-200 hover:-translate-y-0.5 shadow-lg cursor-pointer"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-zinc-950">
        {photoUrl ? (
          <img
            src={photoUrl}
            alt={`${location.movieTitle} — ${location.realSpot}`}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <div
            style={{
              background: `linear-gradient(135deg, ${style.fill}38 0%, #09090b 85%)`,
            }}
            className="w-full h-full flex items-center justify-center text-white"
          >
            {fallbackIcon}
          </div>
        )}

        {/* Dark bottom gradient scrim */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/15" />

        {/* Top-left category pill */}
        <span
          style={{
            backgroundColor: `${style.fill}D9`,
          }}
          className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide text-white shadow-sm backdrop-blur-xs"
        >
          {style.shortLabel}
        </span>

        {/* Top-right GPS Verified seal */}
        {gpsVerified && (
          <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-amber-400/90 text-zinc-950 text-[10px] font-mono font-extrabold inline-flex items-center gap-1 shadow-sm">
            <Award className="w-3 h-3" />
            GPS
          </span>
        )}

        {/* Title + Real-World City overlaid at bottom */}
        <div className="absolute inset-x-0 bottom-0 p-3">
          <div className="text-sm font-bold text-white truncate leading-snug drop-shadow-xs">
            {location.movieTitle}
          </div>
          <div className="text-[11px] text-zinc-300 truncate flex items-center gap-1 mt-0.5">
            <MapPin className="w-3 h-3 shrink-0 text-zinc-400" />
            <span className="truncate">
              {location.realSpot} · {location.realCity}
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}

export const UserProfilePage = memo(function UserProfilePage({
  username,
  allLocations,
  googleMapsApiKey,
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

  // Escape key closes floating profile showcase cleanly
  useEffect(() => {
    if (!username) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [username, onClose]);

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

  const dominantCategoryHex = useMemo(() => {
    const entries: Array<[MediaType, number]> = [
      ['movie', categoryCounts.movie],
      ['tv', categoryCounts.tv],
      ['anime', categoryCounts.anime],
      ['game', categoryCounts.game],
    ];
    entries.sort((a, b) => b[1] - a[1]);
    if (entries[0][1] === 0) return '#E11D48';
    return getMediaPinStyle(entries[0][0]).fill;
  }, [categoryCounts]);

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
  const totalMixCount =
    categoryCounts.movie + categoryCounts.tv + categoryCounts.anime + categoryCounts.game;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-40 bg-zinc-950/55 backdrop-blur-md flex items-end md:items-center justify-center p-0 md:p-6 pointer-events-auto"
    >
      {/* Floating Obsidian Glass Showcase (Mobile sheet peeking map at top; Desktop centered card) */}
      <div className="mt-10 h-[calc(100dvh-2.5rem)] w-full rounded-t-3xl md:mt-0 md:h-auto md:max-w-3xl md:max-h-[88vh] md:rounded-3xl bg-zinc-950/88 backdrop-blur-2xl border-t md:border border-white/10 shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden flex flex-col text-zinc-100">
        {/* Clean Floating Header Bar */}
        <header className="h-14 px-4 sm:px-5 border-b border-white/8 flex items-center justify-between gap-2 shrink-0 bg-zinc-950/50 backdrop-blur-xl">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-3 rounded-full bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-semibold text-zinc-100 inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Map</span>
          </button>

          <div className="min-w-0 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] font-mono text-zinc-300 truncate max-w-[170px] sm:max-w-xs">
            <span className="hidden sm:inline">
              cinephileatlas.com/u/{displayProfile?.username ?? cleanHandle}
            </span>
            <span className="sm:hidden">@{displayProfile?.username ?? cleanHandle}</span>
          </div>

          <button
            type="button"
            disabled={!displayProfile}
            onClick={() =>
              void handleShareProfile(displayProfile?.username ?? cleanHandle, true)
            }
            className="min-h-[38px] px-3 rounded-full bg-white/10 hover:bg-white/18 border border-white/12 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            {shareCopied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-300">Copied</span>
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5 text-amber-300" />
                <span>Share</span>
              </>
            )}
          </button>
        </header>

        {/* Scrollable Content */}
        <div
          style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
          className="flex-1 overflow-y-auto overflow-x-hidden atlas-scroll relative"
        >
          {loading ? (
            <div className="py-24 flex flex-col items-center gap-3 text-zinc-400">
              <Loader2 className="w-7 h-7 animate-spin text-rose-500" />
              <p className="text-xs sm:text-sm font-medium">Loading Explorer Showcase…</p>
            </div>
          ) : notFound || !profileData || !displayProfile ? (
            <div className="m-5 sm:m-8 p-8 rounded-3xl bg-zinc-900/75 border border-white/10 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-400/30 text-rose-400 flex items-center justify-center mx-auto">
                <Clapperboard className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-lg sm:text-xl font-bold text-white">Explorer Not Found</h1>
                <p className="text-xs sm:text-sm text-zinc-400 max-w-md mx-auto leading-relaxed">
                  No explorer matching{' '}
                  <span className="font-mono font-bold text-amber-300">@{cleanHandle}</span> was
                  found on CinephileAtlas.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Return to Atlas</span>
              </button>
            </div>
          ) : (
            <div className="relative p-4 sm:p-6 space-y-5">
              {/* Subtle Atmospheric Ambient Glow Behind Hero */}
              <div
                aria-hidden="true"
                style={{
                  background: `radial-gradient(60% 100% at 20% 0%, ${dominantCategoryHex}26 0%, rgba(245,158,11,0.08) 45%, transparent 100%)`,
                }}
                className="pointer-events-none absolute inset-x-0 top-0 h-52"
              />

              {/* Editorial Hero Section */}
              <section className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="relative shrink-0">
                    <CinemaAvatar
                      avatarUrl={displayProfile.avatar_url}
                      username={displayProfile.username}
                      size={80}
                      className="ring-2 ring-white/20 shadow-xl"
                    />
                    <span
                      title={rank.title}
                      className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-zinc-900 border border-amber-400/50 text-amber-300 flex items-center justify-center shadow-md"
                    >
                      <Award className="w-3.5 h-3.5" />
                    </span>
                  </div>

                  <div className="min-w-0 space-y-1">
                    <h1 className="font-[family-name:var(--font-editorial)] text-xl sm:text-2xl font-bold text-white tracking-tight truncate">
                      {displayProfile.display_name || `@${displayProfile.username}`}
                    </h1>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono text-zinc-300">@{displayProfile.username}</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-300 text-[11px] font-semibold">
                        {rank.title}
                      </span>
                    </div>

                    {displayProfile.home_city && (
                      <div className="text-xs text-zinc-400 inline-flex items-center gap-1 pt-0.5">
                        <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        <span>{displayProfile.home_city}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Clean Compact Action Row */}
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                  {isOwnProfile ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setIsEditingOwn((p) => !p)}
                        className="flex-1 sm:flex-none h-10 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Edit3 className="w-4 h-4" />
                        <span>Edit Profile</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleShareProfile(displayProfile.username ?? cleanHandle, false)
                        }
                        className="flex-1 sm:flex-none h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/12 text-white font-medium text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        {shareCopied ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-400" />
                            <span>Link Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4 text-amber-300" />
                            <span>Share Link</span>
                          </>
                        )}
                      </button>
                    </>
                  ) : (
                    <>
                      {profileData.friendshipStatus === 'accepted' ? (
                        <span className="flex-1 sm:flex-none h-10 px-3.5 rounded-xl bg-emerald-500/18 border border-emerald-400/35 text-emerald-200 font-medium text-sm inline-flex items-center justify-center gap-1.5">
                          <UserCheck className="w-4 h-4" />
                          <span>Friends ✓</span>
                        </span>
                      ) : profileData.friendshipStatus === 'outgoing_pending' ? (
                        <span className="flex-1 sm:flex-none h-10 px-3.5 rounded-xl bg-zinc-900 border border-white/12 text-zinc-300 font-medium text-sm inline-flex items-center justify-center gap-1.5">
                          <Check className="w-4 h-4 text-amber-300" />
                          <span>Request Sent</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={friendActionLoading}
                          onClick={() => void handleFriendAction()}
                          className="flex-1 sm:flex-none h-10 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-medium text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          {friendActionLoading ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <UserPlus className="w-4 h-4" />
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
                        className="flex-1 sm:flex-none h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/12 text-white font-medium text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Columns2 className="w-4 h-4 text-blue-400" />
                        <span>Compare on Map</span>
                      </button>
                    </>
                  )}
                </div>
              </section>

              {friendActionFeedback && (
                <p className="text-xs text-amber-300 font-medium">{friendActionFeedback}</p>
              )}

              {/* Inline Avatar & Home City Editor (Own Profile Only) */}
              {isOwnProfile && isEditingOwn && (
                <div className="p-4 rounded-2xl bg-zinc-900/85 border border-amber-400/35 space-y-4">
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
                    className="w-full min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isSavingEdit && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Save Profile Changes</span>
                  </button>
                </div>
              )}

              {/* Asymmetric 2-Row Bento Stats & Media Mix Bar */}
              <section className="space-y-2.5">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                  {/* XP & Rank Progress Card */}
                  <div className="md:col-span-6 p-3.5 rounded-2xl bg-zinc-900/65 border border-white/8 flex flex-col justify-between gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                          Explorer XP
                        </div>
                        <div className="text-2xl font-mono font-bold text-white leading-tight mt-0.5">
                          {(displayProfile.xp ?? 0).toLocaleString()}
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-white/8 border border-white/10 text-[11px] font-mono font-semibold text-amber-300">
                        {profileData.globalRank ? `Global #${profileData.globalRank}` : 'Scout'}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                        <span>{rank.title}</span>
                        <span>
                          {rank.nextTitle && rank.nextMinXp !== null
                            ? `${Math.max(0, rank.nextMinXp - (displayProfile.xp ?? 0))} XP to ${rank.nextTitle}`
                            : 'Max Rank'}
                        </span>
                      </div>
                      <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
                        <div
                          style={{ width: `${rank.progressPercent}%` }}
                          className="h-full bg-gradient-to-r from-amber-400 via-amber-500 to-rose-500 rounded-full transition-all duration-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 3 Compact Metric Tiles */}
                  <div className="md:col-span-6 grid grid-cols-3 gap-2.5">
                    <div className="p-3.5 rounded-2xl bg-zinc-900/65 border border-white/8 flex flex-col justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        Visited
                      </span>
                      <div className="text-xl font-mono font-bold text-white mt-1">
                        {visitedItems.length}
                      </div>
                      <span className="text-[10px] text-zinc-500">Spots logged</span>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-zinc-900/65 border border-amber-400/20 flex flex-col justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300/90">
                        GPS Stamps
                      </span>
                      <div className="text-xl font-mono font-bold text-amber-400 mt-1">
                        {gpsVerifiedCount}
                      </div>
                      <span className="text-[10px] text-amber-200/60">On-site</span>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-zinc-900/65 border border-white/8 flex flex-col justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        Daily Plays
                      </span>
                      <div className="text-xl font-mono font-bold text-emerald-400 flex items-center gap-1 mt-1">
                        <Flame className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>{profileData.dailyCompletedCount}</span>
                      </div>
                      <span className="text-[10px] text-zinc-500">Completed</span>
                    </div>
                  </div>
                </div>

                {/* Category Mix Bar (Visual DNA) */}
                <div className="p-3.5 rounded-2xl bg-zinc-900/55 border border-white/8 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold uppercase tracking-wider text-zinc-400">
                      Atlas DNA Mix
                    </span>
                    <span className="font-mono text-zinc-400">
                      {totalMixCount} {totalMixCount === 1 ? 'visit' : 'visits'}
                    </span>
                  </div>

                  <div className="h-2 rounded-full overflow-hidden flex bg-white/8">
                    {totalMixCount > 0 ? (
                      <>
                        {categoryCounts.movie > 0 && (
                          <div
                            style={{
                              width: `${(categoryCounts.movie / totalMixCount) * 100}%`,
                              backgroundColor: '#E11D48',
                            }}
                            title={`Movies: ${categoryCounts.movie}`}
                          />
                        )}
                        {categoryCounts.tv > 0 && (
                          <div
                            style={{
                              width: `${(categoryCounts.tv / totalMixCount) * 100}%`,
                              backgroundColor: '#2563EB',
                            }}
                            title={`TV Shows: ${categoryCounts.tv}`}
                          />
                        )}
                        {categoryCounts.anime > 0 && (
                          <div
                            style={{
                              width: `${(categoryCounts.anime / totalMixCount) * 100}%`,
                              backgroundColor: '#9333EA',
                            }}
                            title={`Anime: ${categoryCounts.anime}`}
                          />
                        )}
                        {categoryCounts.game > 0 && (
                          <div
                            style={{
                              width: `${(categoryCounts.game / totalMixCount) * 100}%`,
                              backgroundColor: '#10B981',
                            }}
                            title={`Games: ${categoryCounts.game}`}
                          />
                        )}
                      </>
                    ) : (
                      <div className="w-full bg-white/5" />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-zinc-300">
                    <span className="inline-flex items-center gap-1.5">
                      <span style={{ backgroundColor: '#E11D48' }} className="w-2 h-2 rounded-full" />
                      Movies {categoryCounts.movie}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span style={{ backgroundColor: '#2563EB' }} className="w-2 h-2 rounded-full" />
                      TV {categoryCounts.tv}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span style={{ backgroundColor: '#9333EA' }} className="w-2 h-2 rounded-full" />
                      Anime {categoryCounts.anime}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span style={{ backgroundColor: '#10B981' }} className="w-2 h-2 rounded-full" />
                      Games {categoryCounts.game}
                    </span>
                  </div>
                </div>
              </section>

              {/* Refined Trophy Shelf */}
              <section className="space-y-2">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-amber-400" />
                  <span>Trophy Shelf ({profileData.badges.length})</span>
                </h2>

                {profileData.badges.length === 0 ? (
                  <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-zinc-900/70 border border-white/8 text-xs text-zinc-400">
                    <Award className="w-3.5 h-3.5 text-zinc-500" />
                    <span>No medallions unlocked yet — visit spots to earn trophies.</span>
                  </div>
                ) : (
                  <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                    {profileData.badges.map((badgeId) => {
                      const def = BADGE_DEFINITIONS.find((b) => b.id === badgeId);
                      const name =
                        def?.name ??
                        badgeId
                          .replace(/_/g, ' ')
                          .replace(/\b\w/g, (c) => c.toUpperCase());
                      const desc = def?.description ?? 'CinephileAtlas Achievement';

                      return (
                        <div
                          key={badgeId}
                          title={desc}
                          className="shrink-0 px-3.5 py-2.5 rounded-2xl bg-gradient-to-br from-zinc-800/90 to-zinc-900 border border-amber-400/30 hover:border-amber-300/60 transition-colors flex items-center gap-2.5 shadow-md"
                        >
                          <span className="w-8 h-8 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
                            <Award className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-amber-100 whitespace-nowrap">
                              {name}
                            </div>
                            <div className="text-[10px] text-zinc-400 max-w-[160px] truncate">
                              {desc}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Visual Poster-Style Passport Tabs */}
              <section className="space-y-3">
                <div className="grid grid-cols-3 rounded-xl bg-zinc-900/90 p-1 border border-white/8">
                  <button
                    type="button"
                    onClick={() => setTab('visited')}
                    className={`min-h-[40px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      tab === 'visited' ? 'bg-zinc-800 text-white shadow-xs' : 'text-zinc-400'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">Visited ({visitedItems.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('recreated')}
                    className={`min-h-[40px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      tab === 'recreated' ? 'bg-zinc-800 text-white shadow-xs' : 'text-zinc-400'
                    }`}
                  >
                    <Camera className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span className="truncate">Recreated ({recreatedItems.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('bucketList')}
                    className={`min-h-[40px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      tab === 'bucketList' ? 'bg-zinc-800 text-white shadow-xs' : 'text-zinc-400'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="truncate">Bucket List ({bucketItems.length})</span>
                  </button>
                </div>

                {tab === 'visited' && (
                  <div className="space-y-3">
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
                            className={`shrink-0 min-h-[34px] px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                              active
                                ? 'bg-white text-zinc-950 border-white'
                                : 'bg-zinc-900/80 text-zinc-300 border-white/10 hover:border-white/25'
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
                      <div className="p-8 rounded-2xl bg-zinc-900/50 border border-white/8 text-center text-xs text-zinc-400">
                        No visited spots in this category yet.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {filteredVisitedItems.map(({ entry, location }) => (
                          <VisualLocationCard
                            key={location.id}
                            location={location}
                            gpsVerified={entry.gpsVerified}
                            googleMapsApiKey={googleMapsApiKey}
                            onClick={() => {
                              onSelectLocation(location);
                              onClose();
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {tab === 'recreated' &&
                  (recreatedItems.length === 0 ? (
                    <div className="p-8 rounded-2xl bg-zinc-900/50 border border-white/8 text-center space-y-2">
                      <Camera className="w-7 h-7 text-zinc-500 mx-auto" />
                      <p className="text-sm font-bold text-zinc-200">No Recreated Shots Yet</p>
                      <p className="text-xs text-zinc-400">
                        Use &ldquo;Recreate the Shot&rdquo; on location to capture side-by-side
                        photos.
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
                          className="text-left rounded-2xl overflow-hidden bg-zinc-900/85 border border-white/10 hover:border-white/20 hover:-translate-y-0.5 transition-all cursor-pointer group"
                        >
                          <div className="relative aspect-[16/10] w-full overflow-hidden">
                            <img
                              src={entry.recreatedPhotoUrl ?? ''}
                              alt={`${location.movieTitle} recreated shot`}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                            <div className="absolute inset-x-0 bottom-0 p-3">
                              <div className="text-sm font-bold text-white truncate">
                                {location.movieTitle}
                              </div>
                              <div className="text-[11px] text-zinc-300 truncate">
                                {location.realSpot} · {location.realCity}
                              </div>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  ))}

                {tab === 'bucketList' &&
                  (bucketItems.length === 0 ? (
                    <div className="p-8 rounded-2xl bg-zinc-900/50 border border-white/8 text-center text-xs text-zinc-400">
                      No Bucket List spots saved yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {bucketItems.map(({ location }) => (
                        <VisualLocationCard
                          key={location.id}
                          location={location}
                          googleMapsApiKey={googleMapsApiKey}
                          onClick={() => {
                            onSelectLocation(location);
                            onClose();
                          }}
                        />
                      ))}
                    </div>
                  ))}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
