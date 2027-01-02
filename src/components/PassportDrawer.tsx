import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Bookmark,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Edit3,
  ExternalLink,
  EyeOff,
  Loader2,
  LogIn,
  LogOut,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth, type UserProfile } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { fetchCommunityLocationsByIds } from '../services/communityLocationsService';
import {
  fetchOpenLocationReports,
  hideReportedCommunityPin,
  resolveLocationReport,
  type LocationReportRow,
} from '../services/moderationService';
import {
  adminEditAndVerifyPin,
  adminHideVerificationPin,
  adminMarkPinVerified,
  fetchVerificationQueue,
  type PinVerificationRecord,
} from '../services/pinVerificationService';
import {
  fetchFriendComparisonData,
  fetchFriendshipsState,
  respondToFriendRequest,
  searchUsersByUsername,
  sendFriendRequest,
  type FriendComparisonData,
  type FriendRequestItem,
} from '../services/socialService';
import type { FilmingLocation, PassportFilter } from '../types/location';
import {
  BADGE_DEFINITIONS,
  getExplorerRank,
  type BadgeId,
  type PassportEntry,
} from '../utils/gamification';
import { buildResolvedLocationIndex } from '../utils/resolvePassportLocation';
import { AvatarPicker, CinemaAvatar } from './CinemaAvatar';
import { TiltCard3D } from './Cinema3DDecor';
import { PassportPosterCard } from './PassportPosterCard';

interface PassportDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  allLocations: FilmingLocation[];
  entries: Record<string, PassportEntry>;
  badges: BadgeId[];
  xp: number;
  passportFilter: PassportFilter;
  onChangePassportFilter: (filter: PassportFilter) => void;
  onToggleVisited: (location: FilmingLocation) => void;
  onToggleBucketList: (location: FilmingLocation) => void;
  onSelectLocation: (location: FilmingLocation) => void;
  onCompareFriend: (data: FriendComparisonData) => void;
  onOpenProfile: (username: string) => void;
  onCommunityPinHidden?: (locationId: string) => void;
  onCommunityPinUpdated?: (location: FilmingLocation) => void;
  onFriendRequestsCountChange: (count: number) => void;
  onOpenPrivacy?: (e?: React.MouseEvent<HTMLAnchorElement>) => void;
}

type PassportTab = 'visited' | 'bucketList' | 'friends';

export const PassportDrawer = memo(function PassportDrawer({
  isOpen,
  onClose,
  allLocations,
  entries,
  badges,
  xp,
  passportFilter,
  onChangePassportFilter,
  onToggleVisited,
  onToggleBucketList,
  onSelectLocation,
  onCompareFriend,
  onOpenProfile,
  onCommunityPinHidden,
  onCommunityPinUpdated,
  onFriendRequestsCountChange,
  onOpenPrivacy,
}: PassportDrawerProps) {
  const {
    user,
    profile,
    isSupabaseReady,
    signInWithGoogle,
    signOut,
    updateProfileLocally,
  } = useAuth();
  const [tab, setTab] = useState<PassportTab>('visited');
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [isSavingAvatar, setIsSavingAvatar] = useState(false);

  // Friends state
  const [acceptedFriends, setAcceptedFriends] = useState<FriendRequestItem[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestItem[]>([]);
  const [outgoingPendingIds, setOutgoingPendingIds] = useState<string[]>([]);
  const [friendSearchQuery, setFriendSearchQuery] = useState('');
  const [searchedHandle, setSearchedHandle] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<UserProfile[]>([]);
  const [isSearchingFriends, setIsSearchingFriends] = useState(false);
  const [friendFeedback, setFriendFeedback] = useState<string | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [ownLinkCopied, setOwnLinkCopied] = useState(false);
  const [selectedFriendCard, setSelectedFriendCard] = useState<FriendComparisonData | null>(
    null
  );
  const [isLoadingFriendCard, setIsLoadingFriendCard] = useState(false);

  // Admin Moderation & AI Verification Queue state
  const [openReports, setOpenReports] = useState<LocationReportRow[]>([]);
  const [isLoadingReports, setIsLoadingReports] = useState(false);
  const [modQueueExpanded, setModQueueExpanded] = useState(true);
  const [processingReportId, setProcessingReportId] = useState<string | null>(null);
  const [verificationQueue, setVerificationQueue] = useState<PinVerificationRecord[]>([]);
  const [isLoadingVerifications, setIsLoadingVerifications] = useState(false);
  const [verQueueExpanded, setVerQueueExpanded] = useState(true);
  const [processingVerId, setProcessingVerId] = useState<string | null>(null);
  const [editingVerId, setEditingVerId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    title: string;
    realSpot: string;
    realCity: string;
    realCountry: string;
    lat: string;
    lng: string;
  }>({ title: '', realSpot: '', realCity: '', realCountry: '', lat: '', lng: '' });
  const [verError, setVerError] = useState<string | null>(null);
  const [extraCommunityLocations, setExtraCommunityLocations] = useState<FilmingLocation[]>([]);

  const loadFriends = useCallback(async () => {
    if (!user || !isSupabaseReady) {
      onFriendRequestsCountChange(0);
      return;
    }
    const state = await fetchFriendshipsState(user.id);
    setAcceptedFriends(state.accepted);
    setIncomingRequests(state.incomingPending);
    setOutgoingPendingIds(state.outgoingPendingIds);
    onFriendRequestsCountChange(state.incomingPending.length);
  }, [user, isSupabaseReady, onFriendRequestsCountChange]);

  useEffect(() => {
    void loadFriends();
  }, [loadFriends, isOpen]);

  useEffect(() => {
    if (!isOpen || profile?.is_admin !== true) {
      return;
    }
    let active = true;
    setIsLoadingReports(true);
    fetchOpenLocationReports()
      .then((rows) => {
        if (active) setOpenReports(rows);
      })
      .finally(() => {
        if (active) setIsLoadingReports(false);
      });

    setIsLoadingVerifications(true);
    fetchVerificationQueue()
      .then((rows) => {
        if (active) setVerificationQueue(rows);
      })
      .finally(() => {
        if (active) setIsLoadingVerifications(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, profile?.is_admin]);

  const locationMap = useMemo(
    () => buildResolvedLocationIndex(allLocations, extraCommunityLocations),
    [allLocations, extraCommunityLocations]
  );

  useEffect(() => {
    if (!isOpen) return;
    const baseIndex = buildResolvedLocationIndex(allLocations);
    const missingIds = Object.keys(entries).filter(
      (id) => !baseIndex.has(id) && !baseIndex.has(id.replace(/^community-/, ''))
    );
    if (missingIds.length === 0) return;

    let active = true;
    fetchCommunityLocationsByIds(missingIds).then((fetched) => {
      if (active && fetched.length > 0) {
        setExtraCommunityLocations(fetched);
      }
    });
    return () => {
      active = false;
    };
  }, [isOpen, entries, allLocations]);

  const visitedItems = useMemo(
    () =>
      Object.values(entries)
        .filter((e) => e.isVisited)
        .map((e) => ({ entry: e, location: locationMap.get(e.locationId) }))
        .filter((x): x is { entry: PassportEntry; location: FilmingLocation } =>
          Boolean(x.location)
        ),
    [entries, locationMap]
  );

  const bucketItems = useMemo(
    () =>
      Object.values(entries)
        .filter((e) => e.isBucketList)
        .map((e) => ({ entry: e, location: locationMap.get(e.locationId) }))
        .filter((x): x is { entry: PassportEntry; location: FilmingLocation } =>
          Boolean(x.location)
        ),
    [entries, locationMap]
  );

  const googlePhotoUrl = useMemo(() => {
    if (!user) return null;
    const meta = user.user_metadata ?? {};
    return (
      (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
      (typeof meta.picture === 'string' && meta.picture) ||
      null
    );
  }, [user]);

  const handleSelectAvatar = async (avatarValue: string | null) => {
    if (!user || !supabase) return;
    setIsSavingAvatar(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ avatar_url: avatarValue, updated_at: new Date().toISOString() })
        .eq('id', user.id);

      if (!error) {
        updateProfileLocally({ avatar_url: avatarValue });
      }
    } finally {
      setIsSavingAvatar(false);
    }
  };

  const handleFriendSearch = async () => {
    const cleanQuery = friendSearchQuery.trim().replace(/^@+/, '');
    if (!user || cleanQuery.length < 1) return;
    setIsSearchingFriends(true);
    setFriendFeedback(null);
    setSearchedHandle(cleanQuery);
    try {
      const results = await searchUsersByUsername(cleanQuery, user.id);
      setSearchResults(results);
    } finally {
      setIsSearchingFriends(false);
    }
  };

  const handleCopyInviteLink = async () => {
    const inviteUrl = 'https://cinephileatlas.com';
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 2500);
    } catch {
      setFriendFeedback(`Share this link with your friend: ${inviteUrl}`);
    }
  };

  const handleShareOwnProfile = async () => {
    if (!profile?.username) return;
    const url = `${window.location.origin}/u/${encodeURIComponent(profile.username)}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `@${profile.username} on CinephileAtlas`,
          text: `Explore my Film Passport on CinephileAtlas!`,
          url,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setOwnLinkCopied(true);
      window.setTimeout(() => setOwnLinkCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleSendRequest = async (targetId: string) => {
    if (!user) return;
    const res = await sendFriendRequest(user.id, targetId);
    if (res.error) {
      setFriendFeedback(res.error);
    } else {
      setFriendFeedback('Friend request sent!');
      await loadFriends();
    }
  };

  const handleRespondRequest = async (friendshipId: string, accept: boolean) => {
    await respondToFriendRequest(friendshipId, accept);
    await loadFriends();
  };

  const handleInspectFriend = async (friendProfile: UserProfile) => {
    setIsLoadingFriendCard(true);
    try {
      const data = await fetchFriendComparisonData(friendProfile);
      setSelectedFriendCard(data);
    } finally {
      setIsLoadingFriendCard(false);
    }
  };

  if (!isOpen) return null;

  const displayXp = profile?.xp ?? xp;
  const rank = getExplorerRank(displayXp);
  const earnedSet = new Set(badges);

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end md:items-center md:justify-end pointer-events-auto">
      <div
        style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        className="w-full md:w-[432px] md:h-full bg-zinc-950/95 backdrop-blur-xl text-zinc-100 rounded-t-3xl md:rounded-none shadow-2xl border-t md:border-t-0 md:border-l border-white/15 max-h-[90vh] md:max-h-none flex flex-col overflow-hidden"
      >
        {/* 35mm Perforated Film-Strip Collector Header */}
        <div className="h-3 w-full bg-zinc-900 film-perforated-top border-b border-white/10 shrink-0" />

        <div className="px-5 py-4 border-b border-white/10 bg-gradient-to-b from-zinc-900/90 to-zinc-950/80 space-y-3">
          {/* Interactive 3D Tilt Film Passport ID Header Card */}
          <TiltCard3D className="rounded-2xl">
            <div className="rounded-2xl bg-gradient-to-br from-zinc-900 via-zinc-950 to-rose-950/35 border border-white/15 p-3.5 shadow-xl space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative shrink-0">
                    <CinemaAvatar
                      avatarUrl={profile?.avatar_url}
                      username={profile?.username}
                      size={48}
                      className="border-2 border-amber-400/80 shadow-[0_0_16px_rgba(245,158,11,0.3)]"
                    />
                    {user && (
                      <button
                        type="button"
                        onClick={() => setShowAvatarPicker((p) => !p)}
                        title="Choose Cinema Avatar"
                        aria-label="Choose Cinema Avatar"
                        className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-amber-400 text-zinc-950 flex items-center justify-center shadow-md hover:bg-amber-300 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-amber-400/90">
                      Collector’s Film Passport
                    </div>
                    <h2 className="text-base font-extrabold text-white truncate">
                      {profile?.username
                        ? `@${profile.username}`
                        : user
                          ? 'CinephileAtlas Explorer'
                          : 'Guest Explorer'}
                    </h2>
                    <div className="text-xs text-amber-300 font-semibold flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5 shrink-0" />
                      <span>{rank.title}</span>
                      <span className="text-zinc-500">•</span>
                      <span className="font-mono text-white">{displayXp.toLocaleString()} XP</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {user ? (
                    <button
                      type="button"
                      onClick={() => void signOut()}
                      title="Sign out"
                      aria-label="Sign out"
                      className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-zinc-200 flex items-center justify-center cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  ) : (
                    isSupabaseReady && (
                      <button
                        type="button"
                        onClick={() => void signInWithGoogle()}
                        className="px-3 py-1.5 rounded-full bg-white text-zinc-950 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <LogIn className="w-3.5 h-3.5 text-rose-600" />
                        <span>Sign In</span>
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close passport drawer"
                    className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Animated XP Progress Bar */}
              <div>
                <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 mb-1">
                  <span>{rank.title}</span>
                  <span>
                    {rank.nextTitle && rank.nextMinXp !== null
                      ? `${rank.nextMinXp - displayXp} XP to ${rank.nextTitle}`
                      : 'Max Rank Achieved'}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    style={{ width: `${rank.progressPercent}%` }}
                    className="h-full bg-gradient-to-r from-amber-400 via-amber-500 to-rose-500 rounded-full transition-all duration-500"
                  />
                </div>
              </div>

              {/* View & Share Public Profile Actions */}
              {user && profile?.username && (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(profile.username!)}
                    className="flex-1 min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-amber-300" />
                    <span>View My Public Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShareOwnProfile()}
                    title="Share Profile Link"
                    aria-label="Share My Profile Link"
                    className="min-h-[38px] px-3 rounded-xl bg-rose-600/90 hover:bg-rose-500 border border-rose-400/40 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {ownLinkCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-300" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Share</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </TiltCard3D>

          {/* Collapsible Hero / Villain Avatar Picker */}
          {user && showAvatarPicker && (
            <AvatarPicker
              selectedAvatarUrl={profile?.avatar_url ?? null}
              googlePhotoUrl={googlePhotoUrl}
              onSelect={(val) => void handleSelectAvatar(val)}
              isSaving={isSavingAvatar}
            />
          )}

          {/* Glowing Rank & Ink-Stamp Badges */}
          <div className="grid grid-cols-4 gap-1.5">
            {BADGE_DEFINITIONS.map((b, idx) => {
              const unlocked = earnedSet.has(b.id);
              const tilt = idx % 2 === 0 ? '-rotate-1' : 'rotate-1';
              return (
                <div
                  key={b.id}
                  title={`${b.name}: ${b.description}`}
                  className={`rounded-xl px-2 py-1.5 text-center border-2 border-dashed transition-all ${tilt} ${
                    unlocked
                      ? 'bg-amber-500/15 border-amber-400/70 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.22)]'
                      : 'bg-zinc-900/60 border-white/10 text-zinc-500 opacity-55'
                  }`}
                >
                  <Award className="w-3.5 h-3.5 mx-auto mb-0.5" />
                  <div className="text-[9px] font-bold leading-tight truncate">{b.name}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Admin Moderation Queue (Visible ONLY when profile?.is_admin === true) */}
        {profile?.is_admin === true && (
          <div className="px-5 py-2.5 bg-amber-500/10 border-b border-amber-400/25 space-y-2">
            <button
              type="button"
              onClick={() => setModQueueExpanded((p) => !p)}
              className="w-full flex items-center justify-between text-xs font-bold text-amber-300 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" />
                <span>Moderation Queue ({openReports.length})</span>
              </span>
              <span className="text-[11px] font-mono text-amber-200/80">
                {modQueueExpanded ? 'Hide' : 'Show'}
              </span>
            </button>

            {modQueueExpanded && (
              <div className="max-h-48 overflow-y-auto atlas-scroll space-y-2 pr-0.5">
                {isLoadingReports ? (
                  <div className="py-3 text-center text-xs text-zinc-400">
                    Loading open reports…
                  </div>
                ) : openReports.length === 0 ? (
                  <div className="py-2 text-xs text-zinc-400">
                    No open reports in the queue.
                  </div>
                ) : (
                  openReports.map((rep) => {
                    const matchedLoc =
                      locationMap.get(rep.location_id) ??
                      locationMap.get(`community-${rep.location_id}`);
                    const busy = processingReportId === rep.id;

                    return (
                      <div
                        key={rep.id}
                        className="p-2.5 rounded-xl bg-zinc-950/85 border border-white/15 space-y-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {rep.location_title}
                          </div>
                          <div className="text-[11px] text-amber-300 font-semibold">
                            {rep.reason}
                          </div>
                          {rep.details && (
                            <p className="text-[11px] text-zinc-400 mt-0.5 line-clamp-2">
                              {rep.details}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {matchedLoc && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                onSelectLocation(matchedLoc);
                                onClose();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-zinc-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Compass className="w-3 h-3 text-blue-400" />
                              <span>Inspect Pin</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setProcessingReportId(rep.id);
                              try {
                                await resolveLocationReport(rep.id, 'dismissed');
                                setOpenReports((prev) => prev.filter((r) => r.id !== rep.id));
                              } finally {
                                setProcessingReportId(null);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-semibold cursor-pointer"
                          >
                            Dismiss
                          </button>
                          {(rep.is_community || rep.location_id.startsWith('community-')) && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setProcessingReportId(rep.id);
                                try {
                                  await hideReportedCommunityPin(rep);
                                  onCommunityPinHidden?.(rep.location_id);
                                  setOpenReports((prev) => prev.filter((r) => r.id !== rep.id));
                                } finally {
                                  setProcessingReportId(null);
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <EyeOff className="w-3 h-3" />
                              <span>Hide Pin</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* AI Verification Queue (Visible ONLY when profile?.is_admin === true) */}
        {profile?.is_admin === true && (
          <div className="px-5 py-2.5 bg-sky-500/10 border-b border-sky-400/25 space-y-2">
            <button
              type="button"
              onClick={() => setVerQueueExpanded((p) => !p)}
              className="w-full flex items-center justify-between text-xs font-bold text-sky-300 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Verification Queue</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/35 text-amber-200 font-mono text-[10px]">
                  Needs Review: {verificationQueue.length}
                </span>
              </span>
              <span className="text-[11px] font-mono text-sky-200/80">
                {verQueueExpanded ? 'Hide' : 'Show'}
              </span>
            </button>

            {verQueueExpanded && (
              <div className="max-h-64 overflow-y-auto atlas-scroll space-y-2 pr-0.5">
                {verError && (
                  <div className="p-2 rounded-lg bg-rose-500/15 border border-rose-400/40 text-rose-200 text-[11px]">
                    {verError}
                  </div>
                )}

                {isLoadingVerifications ? (
                  <div className="py-3 text-center text-xs text-zinc-400">
                    Loading AI verification queue…
                  </div>
                ) : verificationQueue.length === 0 ? (
                  <div className="py-2 text-xs text-zinc-400">
                    All audited pins are clean — zero pins need review.
                  </div>
                ) : (
                  verificationQueue.map((item) => {
                    const matchedLoc =
                      locationMap.get(item.location_id) ??
                      locationMap.get(`community-${item.location_id}`);
                    const busy = processingVerId === item.location_id;
                    const isEditing = editingVerId === item.location_id;
                    const isCommunity =
                      item.source_type === 'community' ||
                      item.location_id.startsWith('community-');

                    return (
                      <div
                        key={item.location_id}
                        className="p-2.5 rounded-xl bg-zinc-950/85 border border-white/15 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">
                              {matchedLoc?.movieTitle ?? item.location_id}
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate">
                              {matchedLoc
                                ? `${matchedLoc.realSpot}, ${matchedLoc.realCity}, ${matchedLoc.realCountry}`
                                : item.source_type}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                item.status === 'flagged'
                                  ? 'bg-rose-500/20 text-rose-300 border border-rose-400/35'
                                  : 'bg-amber-500/20 text-amber-300 border border-amber-400/35'
                              }`}
                            >
                              {item.status === 'flagged' ? 'Flagged' : 'Needs Review'}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white/10 text-zinc-200 font-mono text-[10px]">
                              {Math.round((item.confidence ?? 0) * 100)}%
                            </span>
                          </div>
                        </div>

                        <p className="text-[11px] text-zinc-300 leading-relaxed">
                          {item.reasoning}
                        </p>

                        {item.evidence_urls.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {item.evidence_urls.slice(0, 3).map((url, idx) => (
                              <a
                                key={url}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/15 text-sky-300 text-[10px] font-semibold"
                              >
                                <span>
                                  {url.includes('wikidata')
                                    ? 'Wikidata'
                                    : url.includes('themoviedb')
                                      ? 'TMDB'
                                      : url.includes('wikipedia')
                                        ? 'Wikipedia'
                                        : `Evidence ${idx + 1}`}
                                </span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            ))}
                          </div>
                        )}

                        {isEditing && (
                          <div className="p-2 rounded-lg bg-zinc-900 border border-white/15 space-y-1.5">
                            <input
                              type="text"
                              value={editDraft.title}
                              onChange={(e) =>
                                setEditDraft((d) => ({ ...d, title: e.target.value }))
                              }
                              placeholder="Title"
                              className="w-full px-2 py-1 rounded bg-zinc-950 border border-white/15 text-xs text-white"
                            />
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                value={editDraft.realCity}
                                onChange={(e) =>
                                  setEditDraft((d) => ({ ...d, realCity: e.target.value }))
                                }
                                placeholder="City"
                                className="w-full px-2 py-1 rounded bg-zinc-950 border border-white/15 text-xs text-white"
                              />
                              <input
                                type="text"
                                value={editDraft.realCountry}
                                onChange={(e) =>
                                  setEditDraft((d) => ({ ...d, realCountry: e.target.value }))
                                }
                                placeholder="Country"
                                className="w-full px-2 py-1 rounded bg-zinc-950 border border-white/15 text-xs text-white"
                              />
                            </div>
                            {!isCommunity && (
                              <div className="text-[10px] text-amber-300">
                                Seed pin: saving marks verified in Supabase (update static JSON via PR for permanent text changes).
                              </div>
                            )}
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingVerId(null)}
                                className="px-2 py-1 rounded bg-zinc-800 text-zinc-300 text-[11px] font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setProcessingVerId(item.location_id);
                                  setVerError(null);
                                  try {
                                    const updated = await adminEditAndVerifyPin({
                                      locationId: item.location_id,
                                      sourceType: item.source_type,
                                      title: editDraft.title,
                                      realSpot: editDraft.realSpot,
                                      realCity: editDraft.realCity,
                                      realCountry: editDraft.realCountry,
                                      lat: editDraft.lat ? Number(editDraft.lat) : undefined,
                                      lng: editDraft.lng ? Number(editDraft.lng) : undefined,
                                    });
                                    if (updated) onCommunityPinUpdated?.(updated);
                                    setVerificationQueue((prev) =>
                                      prev.filter((q) => q.location_id !== item.location_id)
                                    );
                                    setEditingVerId(null);
                                  } catch (err) {
                                    setVerError(
                                      err instanceof Error ? err.message : 'Save failed.'
                                    );
                                  } finally {
                                    setProcessingVerId(null);
                                  }
                                }}
                                className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
                              >
                                Save &amp; Verify
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5">
                          {matchedLoc && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                onSelectLocation(matchedLoc);
                                onClose();
                              }}
                              className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-zinc-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Compass className="w-3 h-3 text-blue-400" />
                              <span>Inspect</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setProcessingVerId(item.location_id);
                              setVerError(null);
                              try {
                                await adminMarkPinVerified(item.location_id);
                                setVerificationQueue((prev) =>
                                  prev.filter((q) => q.location_id !== item.location_id)
                                );
                              } catch (err) {
                                setVerError(
                                  err instanceof Error ? err.message : 'Action failed.'
                                );
                              } finally {
                                setProcessingVerId(null);
                              }
                            }}
                            className="px-2 py-1 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            <span>Mark Verified</span>
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              const fixes = item.suggested_fixes ?? {};
                              setEditDraft({
                                title: String(fixes.title ?? matchedLoc?.movieTitle ?? ''),
                                realSpot: String(fixes.realSpot ?? matchedLoc?.realSpot ?? ''),
                                realCity: String(fixes.realCity ?? matchedLoc?.realCity ?? ''),
                                realCountry: String(
                                  fixes.realCountry ?? matchedLoc?.realCountry ?? ''
                                ),
                                lat: matchedLoc ? String(matchedLoc.lat) : '',
                                lng: matchedLoc ? String(matchedLoc.lng) : '',
                              });
                              setEditingVerId(isEditing ? null : item.location_id);
                            }}
                            className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setProcessingVerId(item.location_id);
                              setVerError(null);
                              try {
                                await adminHideVerificationPin(
                                  item.location_id,
                                  item.source_type
                                );
                                if (isCommunity) {
                                  onCommunityPinHidden?.(item.location_id);
                                }
                                setVerificationQueue((prev) =>
                                  prev.filter((q) => q.location_id !== item.location_id)
                                );
                              } catch (err) {
                                setVerError(
                                  err instanceof Error ? err.message : 'Hide failed.'
                                );
                              } finally {
                                setProcessingVerId(null);
                              }
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <EyeOff className="w-3 h-3" />
                            <span>Hide</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* Map Filter Quick Toggle */}
        <div className="px-5 py-2.5 bg-zinc-900/60 border-b border-white/10">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onChangePassportFilter('all')}
              className={`min-h-[38px] px-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                passportFilter === 'all'
                  ? 'bg-white text-zinc-950 border-white'
                  : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-zinc-800'
              }`}
            >
              Show All
            </button>
            <button
              type="button"
              onClick={() => onChangePassportFilter('visited')}
              className={`min-h-[38px] px-2 rounded-xl text-xs font-semibold border inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                passportFilter === 'visited'
                  ? 'bg-emerald-600 text-white border-emerald-400'
                  : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-zinc-800'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Visited
            </button>
            <button
              type="button"
              onClick={() => onChangePassportFilter('bucketList')}
              className={`min-h-[38px] px-2 rounded-xl text-xs font-semibold border inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                passportFilter === 'bucketList'
                  ? 'bg-amber-500 text-zinc-950 border-amber-300'
                  : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-zinc-800'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              Bucket List
            </button>
          </div>
        </div>

        {/* Visited / Bucket List / Friends Tabs */}
        <div className="px-5 pt-3">
          <div className="grid grid-cols-3 rounded-xl bg-zinc-900 p-1 border border-white/10">
            <button
              type="button"
              onClick={() => setTab('visited')}
              className={`min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 transition-all cursor-pointer ${
                tab === 'visited' ? 'bg-zinc-800 text-white shadow-xs' : 'text-zinc-400'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Visited ({visitedItems.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('bucketList')}
              className={`min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 transition-all cursor-pointer ${
                tab === 'bucketList' ? 'bg-zinc-800 text-white shadow-xs' : 'text-zinc-400'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5 text-amber-400" />
              <span>Bucket ({bucketItems.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('friends')}
              className={`relative min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 transition-all cursor-pointer ${
                tab === 'friends' ? 'bg-zinc-800 text-white shadow-xs' : 'text-zinc-400'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-blue-400" />
              <span>Friends</span>
              {incomingRequests.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px]">
                  {incomingRequests.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto atlas-scroll p-5 space-y-3">
          {tab === 'friends' ? (
            !user ? (
              <div className="text-center py-8 px-4 space-y-3">
                <div className="w-12 h-12 rounded-full bg-blue-500/15 text-blue-400 border border-blue-400/25 flex items-center justify-center mx-auto">
                  <Users className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-white">Connect with Cinephile Friends</p>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Sign in with Google to add friends by @username, accept requests, and compare
                  your filming maps side-by-side.
                </p>
                {isSupabaseReady && (
                  <div className="flex flex-col items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void signInWithGoogle()}
                      className="px-4 py-2.5 rounded-xl bg-white text-zinc-950 text-xs font-extrabold cursor-pointer"
                    >
                      Sign in with Google
                    </button>
                    <a
                      href="/privacy"
                      onClick={onOpenPrivacy}
                      className="text-[11px] text-zinc-400 hover:text-zinc-200 underline underline-offset-2"
                    >
                      Privacy Policy
                    </a>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {/* Search Users by @username */}
                <div className="flex gap-1.5">
                  <div className="flex-1 flex items-center rounded-xl border border-white/15 px-3 gap-1.5 bg-zinc-900">
                    <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <input
                      type="text"
                      value={friendSearchQuery}
                      onChange={(e) => {
                        setFriendSearchQuery(e.target.value);
                        setSearchedHandle(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleFriendSearch();
                      }}
                      placeholder="Find explorer by @username..."
                      className="flex-1 py-2.5 text-xs bg-transparent text-zinc-100 placeholder:text-zinc-500 focus:outline-none select-text"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleFriendSearch()}
                    disabled={isSearchingFriends}
                    className="min-h-[40px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                  >
                    {isSearchingFriends ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Find'}
                  </button>
                </div>

                {friendFeedback && (
                  <p className="text-xs text-amber-300 font-medium px-1">{friendFeedback}</p>
                )}

                {/* Fixed Empty State with Dynamic @handle + Copy Invite Link */}
                {searchedHandle && !isSearchingFriends && searchResults.length === 0 && (
                  <div className="p-4 rounded-2xl bg-zinc-900/90 border border-white/10 text-center space-y-2.5">
                    <p className="text-xs text-zinc-300 font-medium">
                      No explorers found matching the username{' '}
                      <span className="font-mono font-bold text-amber-300">
                        @{searchedHandle}
                      </span>
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleCopyInviteLink()}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {inviteCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Invite Link Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-amber-300" />
                          <span>Copy Invite Link</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                {searchResults.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Search Results
                    </div>
                    {searchResults.map((res) => {
                      const alreadyFriend = acceptedFriends.some((f) => f.profile.id === res.id);
                      const isPending = outgoingPendingIds.includes(res.id);
                      return (
                        <div
                          key={res.id}
                          className="p-2.5 rounded-xl border border-white/10 bg-zinc-900/80 flex items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() => res.username && onOpenProfile(res.username)}
                            className="flex items-center gap-2.5 min-w-0 text-left flex-1 cursor-pointer group"
                          >
                            <CinemaAvatar
                              avatarUrl={res.avatar_url}
                              username={res.username}
                              size={36}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white group-hover:text-amber-300 truncate">
                                @{res.username}
                              </div>
                              <div className="text-[11px] text-zinc-400 font-mono truncate">
                                {getExplorerRank(res.xp).title} · {res.xp} XP
                              </div>
                            </div>
                          </button>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {res.username && (
                              <button
                                type="button"
                                onClick={() => onOpenProfile(res.username!)}
                                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-zinc-200 text-[11px] font-semibold cursor-pointer"
                              >
                                Profile
                              </button>
                            )}
                            {alreadyFriend ? (
                              <span className="text-[11px] font-semibold text-emerald-400 px-1">
                                Friends
                              </span>
                            ) : isPending ? (
                              <span className="text-[11px] font-semibold text-zinc-400 px-1">
                                Pending
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleSendRequest(res.id)}
                                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <UserPlus className="w-3.5 h-3.5" />
                                Add
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Incoming Pending Requests */}
                {incomingRequests.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-rose-400">
                      Friend Requests ({incomingRequests.length})
                    </div>
                    {incomingRequests.map((req) => (
                      <div
                        key={req.friendshipId}
                        className="p-3 rounded-xl border border-amber-400/30 bg-amber-500/10 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => req.profile.username && onOpenProfile(req.profile.username)}
                          className="flex items-center gap-2.5 min-w-0 text-left flex-1 cursor-pointer group"
                        >
                          <CinemaAvatar
                            avatarUrl={req.profile.avatar_url}
                            username={req.profile.username}
                            size={34}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white group-hover:text-amber-300 truncate">
                              @{req.profile.username}
                            </div>
                            <div className="text-[11px] font-mono text-amber-300">
                              {req.profile.xp} XP
                            </div>
                          </div>
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleRespondRequest(req.friendshipId, true)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRespondRequest(req.friendshipId, false)}
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-800 border border-white/10 text-zinc-300 text-[11px] font-semibold cursor-pointer"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Selected Friend Profile Summary & Compare CTA */}
                {isLoadingFriendCard ? (
                  <div className="p-4 text-center text-xs text-zinc-400">
                    Loading friend passport…
                  </div>
                ) : (
                  selectedFriendCard && (
                    <div className="p-4 rounded-2xl bg-zinc-900 border border-blue-400/35 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <CinemaAvatar
                            avatarUrl={selectedFriendCard.profile.avatar_url}
                            username={selectedFriendCard.profile.username}
                            size={40}
                          />
                          <div>
                            <div className="text-sm font-bold text-white">
                              @{selectedFriendCard.profile.username}
                            </div>
                            <div className="text-xs text-amber-300 font-semibold font-mono">
                              {getExplorerRank(selectedFriendCard.profile.xp).title} ·{' '}
                              {selectedFriendCard.profile.xp} XP
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedFriendCard(null)}
                          className="p-1.5 rounded-lg bg-white/10 text-white cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="text-xs text-zinc-300">
                        {selectedFriendCard.visitedIds.length} visited spots ·{' '}
                        {selectedFriendCard.badges.length} badges earned
                      </div>
                      <div className="flex items-center gap-2">
                        {selectedFriendCard.profile.username && (
                          <button
                            type="button"
                            onClick={() => onOpenProfile(selectedFriendCard.profile.username!)}
                            className="flex-1 min-h-[42px] rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <ExternalLink className="w-4 h-4 text-amber-300" />
                            <span>View Profile</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onCompareFriend(selectedFriendCard);
                            onClose();
                          }}
                          className="flex-1 min-h-[42px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Compass className="w-4 h-4" />
                          <span>Compare on Map</span>
                        </button>
                      </div>
                    </div>
                  )
                )}

                {/* Accepted Friends */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Your Friends ({acceptedFriends.length})
                  </div>
                  {acceptedFriends.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      No friends yet. Search by @username above to send an invite.
                    </p>
                  ) : (
                    acceptedFriends.map((f) => (
                      <div
                        key={f.friendshipId}
                        className="w-full p-3 rounded-xl border border-white/10 bg-zinc-900/70 hover:border-blue-400/40 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            f.profile.username
                              ? onOpenProfile(f.profile.username)
                              : void handleInspectFriend(f.profile)
                          }
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                        >
                          <CinemaAvatar
                            avatarUrl={f.profile.avatar_url}
                            username={f.profile.username}
                            size={36}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white group-hover:text-amber-300 truncate">
                              @{f.profile.username}
                            </div>
                            <div className="text-[11px] font-mono text-zinc-400 truncate">
                              {getExplorerRank(f.profile.xp).title} · {f.profile.xp} XP
                            </div>
                          </div>
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {f.profile.username && (
                            <button
                              type="button"
                              onClick={() => onOpenProfile(f.profile.username!)}
                              className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-zinc-200 text-[11px] font-semibold cursor-pointer"
                            >
                              View Profile
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleInspectFriend(f.profile)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/35 text-blue-300 border border-blue-400/30 text-[11px] font-bold cursor-pointer"
                          >
                            Compare
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )
          ) : (tab === 'visited' ? visitedItems : bucketItems).length === 0 ? (
            <div className="text-center py-10 px-4">
              <div className="w-12 h-12 rounded-full bg-zinc-900 text-zinc-500 border border-white/10 flex items-center justify-center mx-auto mb-3">
                {tab === 'visited' ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : (
                  <Bookmark className="w-6 h-6" />
                )}
              </div>
              <p className="text-sm font-semibold text-zinc-200">
                {tab === 'visited' ? 'No passport stamps yet' : 'Your bucket list is empty'}
              </p>
              <p className="text-xs text-zinc-400 mt-1">
                Open any pin on the map and tap{' '}
                {tab === 'visited' ? '“Visited” or “Verify Here (GPS)”' : '“Bucket List”'} to log
                your travels.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {(tab === 'visited' ? visitedItems : bucketItems).map(({ entry, location }) => (
                <PassportPosterCard
                  key={location.id}
                  location={location}
                  gpsVerified={entry.gpsVerified}
                  recreatedPhotoUrl={entry.recreatedPhotoUrl}
                  onClick={() => {
                    onSelectLocation(location);
                    onClose();
                  }}
                  onRemove={() =>
                    tab === 'visited' ? onToggleVisited(location) : onToggleBucketList(location)
                  }
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
