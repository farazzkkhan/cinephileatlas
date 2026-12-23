import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Columns2,
  Copy,
  Loader2,
  LogIn,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth, type UserProfile } from '../context/AuthContext';
import {
  fetchFriendComparisonData,
  fetchFriendshipsState,
  respondToFriendRequest,
  searchUsersByUsername,
  sendFriendRequest,
  type FriendComparisonData,
  type FriendRequestItem,
} from '../services/socialService';
import { getExplorerRank } from '../utils/gamification';
import { CinemaAvatar } from './CinemaAvatar';

interface FriendsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenProfile: (username: string) => void;
  onCompareFriend: (data: FriendComparisonData) => void;
  onFriendRequestsCountChange: (count: number) => void;
  onOpenPrivacy?: (e?: React.MouseEvent<HTMLAnchorElement>) => void;
}

export const FriendsDrawer = memo(function FriendsDrawer({
  isOpen,
  onClose,
  onOpenProfile,
  onCompareFriend,
  onFriendRequestsCountChange,
  onOpenPrivacy,
}: FriendsDrawerProps) {
  const { user, isSupabaseReady, signInWithGoogle } = useAuth();

  const [acceptedFriends, setAcceptedFriends] = useState<FriendRequestItem[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestItem[]>([]);
  const [outgoingPendingIds, setOutgoingPendingIds] = useState<string[]>([]);
  const [isLoadingFriends, setIsLoadingFriends] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchedHandle, setSearchedHandle] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<UserProfile[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [comparingUserId, setComparingUserId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadFriends = useCallback(async () => {
    if (!user || !isSupabaseReady) {
      onFriendRequestsCountChange(0);
      return;
    }
    setIsLoadingFriends(true);
    try {
      const state = await fetchFriendshipsState(user.id);
      setAcceptedFriends(state.accepted);
      setIncomingRequests(state.incomingPending);
      setOutgoingPendingIds(state.outgoingPendingIds);
      onFriendRequestsCountChange(state.incomingPending.length);
    } finally {
      setIsLoadingFriends(false);
    }
  }, [user, isSupabaseReady, onFriendRequestsCountChange]);

  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    void loadFriends();
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [isOpen, loadFriends]);

  if (!isOpen) return null;

  const handleSearch = async () => {
    const cleanQuery = searchQuery.trim().replace(/^@+/, '');
    if (!user || cleanQuery.length < 1) return;
    setIsSearching(true);
    setFeedback(null);
    setSearchedHandle(cleanQuery);
    try {
      const results = await searchUsersByUsername(cleanQuery, user.id);
      setSearchResults(results);
    } finally {
      setIsSearching(false);
    }
  };

  const handleCopyInviteLink = async () => {
    const inviteUrl = 'https://cinephileatlas.com';
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 2500);
    } catch {
      setFeedback(`Share this link with your friend: ${inviteUrl}`);
    }
  };

  const handleSendRequest = async (targetId: string) => {
    if (!user) return;
    const res = await sendFriendRequest(user.id, targetId);
    if (res.error) {
      setFeedback(res.error);
    } else {
      setFeedback('Friend request sent!');
      await loadFriends();
    }
  };

  const handleRespond = async (friendshipId: string, accept: boolean) => {
    await respondToFriendRequest(friendshipId, accept);
    await loadFriends();
  };

  const handleCompareDirect = async (friendProfile: UserProfile) => {
    setComparingUserId(friendProfile.id);
    try {
      const data = await fetchFriendComparisonData(friendProfile);
      onCompareFriend(data);
      onClose();
    } finally {
      setComparingUserId(null);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end md:items-center md:justify-end pointer-events-auto"
    >
      <div
        style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        className="w-full md:w-[432px] md:h-full bg-zinc-950/95 backdrop-blur-xl text-zinc-100 rounded-t-3xl md:rounded-none shadow-2xl border-t md:border-t-0 md:border-l border-white/15 max-h-[88vh] md:max-h-none flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-xl bg-blue-500/20 text-blue-400 border border-blue-400/30 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <span>Cinephile Friends</span>
                {incomingRequests.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-mono">
                    {incomingRequests.length} new
                  </span>
                )}
              </h2>
              <p className="text-xs text-zinc-400">
                Inspect Passports &amp; compare filming maps
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close friends drawer"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto atlas-scroll p-5 space-y-5">
          {!user ? (
            <div className="text-center py-10 px-4 space-y-3.5">
              <div className="w-14 h-14 rounded-2xl bg-blue-500/15 text-blue-400 border border-blue-400/25 flex items-center justify-center mx-auto">
                <Users className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-white">Connect with Friends</h3>
                <p className="text-xs text-zinc-400 leading-relaxed max-w-xs mx-auto">
                  Sign in with Google to add friends by @username, view their Film Passports,
                  and compare your visited filming spots side-by-side on the globe.
                </p>
              </div>
              {isSupabaseReady && (
                <div className="flex flex-col items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void signInWithGoogle()}
                    className="min-h-[44px] px-5 rounded-xl bg-white hover:bg-zinc-100 text-zinc-950 text-xs font-extrabold inline-flex items-center gap-2 shadow-lg cursor-pointer"
                  >
                    <LogIn className="w-4 h-4 text-rose-600" />
                    <span>Sign in with Google</span>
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
            <>
              {/* Instant @username Search Bar */}
              <div className="flex gap-2">
                <div className="flex-1 flex items-center rounded-xl border border-white/15 px-3 gap-2 bg-zinc-900 focus-within:border-amber-400/60">
                  <Search className="w-4 h-4 text-zinc-400 shrink-0" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setSearchedHandle(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleSearch();
                    }}
                    placeholder="Find explorer by @username..."
                    className="flex-1 py-2.5 text-xs sm:text-sm bg-transparent text-zinc-100 placeholder:text-zinc-500 focus:outline-none select-text"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleSearch()}
                  disabled={isSearching}
                  className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Find'}
                </button>
              </div>

              {feedback && (
                <p className="text-xs text-amber-300 font-medium px-1">{feedback}</p>
              )}

              {/* Search Empty State */}
              {searchedHandle && !isSearching && searchResults.length === 0 && (
                <div className="p-4 rounded-2xl bg-zinc-900/90 border border-white/10 text-center space-y-2.5">
                  <p className="text-xs text-zinc-300 font-medium">
                    No explorers found matching the username{' '}
                    <span className="font-mono font-bold text-amber-300">@{searchedHandle}</span>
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

              {/* Search Results */}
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
                        className="p-3 rounded-2xl border border-white/10 bg-zinc-900/80 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (res.username) {
                              onOpenProfile(res.username);
                              onClose();
                            }
                          }}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                        >
                          <CinemaAvatar
                            avatarUrl={res.avatar_url}
                            username={res.username}
                            size={38}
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
                              onClick={() => {
                                onOpenProfile(res.username!);
                                onClose();
                              }}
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

              {/* Incoming Friend Requests (Pinned at Top when non-empty) */}
              {incomingRequests.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-rose-400">
                    Incoming Requests ({incomingRequests.length})
                  </div>
                  {incomingRequests.map((req) => (
                    <div
                      key={req.friendshipId}
                      className="p-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (req.profile.username) {
                            onOpenProfile(req.profile.username);
                            onClose();
                          }
                        }}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        <CinemaAvatar
                          avatarUrl={req.profile.avatar_url}
                          username={req.profile.username}
                          size={36}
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
                          onClick={() => void handleRespond(req.friendshipId, true)}
                          className="min-h-[36px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRespond(req.friendshipId, false)}
                          className="min-h-[36px] px-2.5 rounded-lg bg-zinc-800 border border-white/10 text-zinc-300 text-[11px] font-semibold cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Friends List */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Your Friends ({acceptedFriends.length})
                </div>

                {isLoadingFriends && acceptedFriends.length === 0 ? (
                  <div className="py-6 flex items-center justify-center gap-2 text-xs text-zinc-400">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                    <span>Loading friends…</span>
                  </div>
                ) : acceptedFriends.length === 0 ? (
                  <div className="p-5 rounded-2xl bg-zinc-900/60 border border-white/10 text-center space-y-1">
                    <p className="text-xs font-semibold text-zinc-300">No friends added yet</p>
                    <p className="text-[11px] text-zinc-500">
                      Search any @username above to send a friend invite.
                    </p>
                  </div>
                ) : (
                  acceptedFriends.map((f) => {
                    const isComparingThis = comparingUserId === f.profile.id;
                    return (
                      <div
                        key={f.friendshipId}
                        className="p-3 rounded-2xl border border-white/10 bg-zinc-900/75 hover:border-white/20 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (f.profile.username) {
                              onOpenProfile(f.profile.username);
                              onClose();
                            }
                          }}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                        >
                          <CinemaAvatar
                            avatarUrl={f.profile.avatar_url}
                            username={f.profile.username}
                            size={38}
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
                              onClick={() => {
                                onOpenProfile(f.profile.username!);
                                onClose();
                              }}
                              className="min-h-[36px] px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-zinc-100 text-[11px] font-semibold cursor-pointer"
                            >
                              Profile
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isComparingThis}
                            onClick={() => void handleCompareDirect(f.profile)}
                            className="min-h-[36px] px-2.5 rounded-lg bg-blue-600/25 hover:bg-blue-600/40 text-blue-200 border border-blue-400/35 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            {isComparingThis ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Columns2 className="w-3 h-3" />
                            )}
                            <span>Compare</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
});
