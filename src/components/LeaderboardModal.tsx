import { memo, useEffect, useState } from 'react';
import { Globe2, Loader2, MapPin, Medal, Trophy, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchCityLeaderboard,
  fetchFriendsLeaderboard,
  fetchGlobalLeaderboard,
  fetchVisitedCities,
  type LeaderboardRow,
} from '../services/socialService';
import { getExplorerRank } from '../utils/gamification';
import { CinemaAvatar } from './CinemaAvatar';

interface LeaderboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  localXp: number;
  onOpenProfile: (username: string) => void;
  onOpenPrivacy?: (e?: React.MouseEvent<HTMLAnchorElement>) => void;
}

type LeaderboardTab = 'global' | 'friends' | 'city';

export const LeaderboardModal = memo(function LeaderboardModal({
  isOpen,
  onClose,
  localXp,
  onOpenProfile,
  onOpenPrivacy,
}: LeaderboardModalProps) {
  const { user, profile, isSupabaseReady, signInWithGoogle } = useAuth();
  const [tab, setTab] = useState<LeaderboardTab>('global');
  const [isLoading, setIsLoading] = useState(false);

  const [globalRows, setGlobalRows] = useState<LeaderboardRow[]>([]);
  const [myGlobalRank, setMyGlobalRank] = useState<number | null>(null);
  const [myGlobalRow, setMyGlobalRow] = useState<LeaderboardRow | null>(null);

  const [friendsRows, setFriendsRows] = useState<LeaderboardRow[]>([]);
  const [cityOptions, setCityOptions] = useState<string[]>([]);
  const [selectedCity, setSelectedCity] = useState<string>('');
  const [cityRows, setCityRows] = useState<LeaderboardRow[]>([]);

  useEffect(() => {
    if (!isOpen || !isSupabaseReady) return;
    let active = true;

    const loadTab = async () => {
      setIsLoading(true);
      try {
        if (tab === 'global') {
          const res = await fetchGlobalLeaderboard(user?.id);
          if (active) {
            setGlobalRows(res.top50);
            setMyGlobalRank(res.myRank);
            setMyGlobalRow(res.myRow);
          }
        } else if (tab === 'friends') {
          if (user) {
            const rows = await fetchFriendsLeaderboard(user.id);
            if (active) setFriendsRows(rows);
          } else if (active) {
            setFriendsRows([]);
          }
        } else if (tab === 'city') {
          let cities = cityOptions;
          if (cities.length === 0) {
            cities = await fetchVisitedCities();
            if (active) setCityOptions(cities);
          }
          const targetCity = selectedCity || cities[0] || '';
          if (active && !selectedCity && targetCity) {
            setSelectedCity(targetCity);
          }
          if (targetCity) {
            const rows = await fetchCityLeaderboard(targetCity);
            if (active) setCityRows(rows);
          } else if (active) {
            setCityRows([]);
          }
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void loadTab();
    return () => {
      active = false;
    };
  }, [isOpen, isSupabaseReady, tab, user, selectedCity, cityOptions]);

  if (!isOpen) return null;

  const activeRows = tab === 'global' ? globalRows : tab === 'friends' ? friendsRows : cityRows;
  const localRank = getExplorerRank(profile?.xp ?? localXp);

  const renderMedal = (idx: number) => {
    if (idx === 0) {
      return (
        <span className="w-7 h-7 rounded-full bg-amber-400/20 border border-amber-400/60 text-amber-300 flex items-center justify-center font-bold text-xs shrink-0">
          <Medal className="w-4 h-4" />
        </span>
      );
    }
    if (idx === 1) {
      return (
        <span className="w-7 h-7 rounded-full bg-zinc-400/20 border border-zinc-300/40 text-zinc-200 flex items-center justify-center font-mono font-bold text-xs shrink-0">
          #2
        </span>
      );
    }
    if (idx === 2) {
      return (
        <span className="w-7 h-7 rounded-full bg-orange-500/20 border border-orange-400/40 text-orange-300 flex items-center justify-center font-mono font-bold text-xs shrink-0">
          #3
        </span>
      );
    }
    return (
      <span className="w-7 h-7 rounded-full bg-zinc-800 text-zinc-400 flex items-center justify-center font-mono font-bold text-xs shrink-0">
        #{idx + 1}
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end md:items-center justify-center md:p-6 pointer-events-auto">
      <div
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        className="w-full md:max-w-lg bg-zinc-950/95 backdrop-blur-xl text-zinc-100 rounded-t-3xl md:rounded-3xl shadow-2xl border border-white/15 max-h-[86vh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-400/30 flex items-center justify-center">
              <Trophy className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-white">Explorer Leaderboard</h2>
              <p className="text-xs text-zinc-400">Top CinephileAtlas location scouts</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close leaderboard"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-zinc-200 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-3">
          <div className="grid grid-cols-3 rounded-xl bg-zinc-900 p-1 border border-white/10">
            <button
              type="button"
              onClick={() => setTab('global')}
              className={`min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'global' ? 'bg-zinc-800 text-white shadow-xs' : 'text-zinc-400'
              }`}
            >
              <Globe2 className="w-3.5 h-3.5 text-rose-400" />
              <span>Global</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('friends')}
              className={`min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'friends' ? 'bg-zinc-800 text-white shadow-xs' : 'text-zinc-400'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-blue-400" />
              <span>Friends</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('city')}
              className={`min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'city' ? 'bg-zinc-800 text-white shadow-xs' : 'text-zinc-400'
              }`}
            >
              <MapPin className="w-3.5 h-3.5 text-emerald-400" />
              <span>By City</span>
            </button>
          </div>
        </div>

        {tab === 'city' && isSupabaseReady && (
          <div className="px-5 pt-3">
            <select
              value={selectedCity}
              onChange={(e) => setSelectedCity(e.target.value)}
              aria-label="Select city for leaderboard"
              className="w-full min-h-[42px] px-3 rounded-xl border border-white/15 bg-zinc-900 text-xs font-semibold text-zinc-100 focus:outline-none focus:border-amber-400"
            >
              {cityOptions.length === 0 ? (
                <option value="">No visited cities logged yet</option>
              ) : (
                cityOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))
              )}
            </select>
          </div>
        )}

        <div className="flex-1 overflow-y-auto atlas-scroll p-5 space-y-2">
          {!isSupabaseReady ? (
            <div className="text-center py-8 px-4 space-y-2">
              <p className="text-sm font-bold text-white">Offline Guest Mode</p>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Add <code className="font-mono text-amber-300">VITE_SUPABASE_URL</code> and{' '}
                <code className="font-mono text-amber-300">VITE_SUPABASE_ANON_KEY</code> to{' '}
                <code className="font-mono">.env.local</code> to sync cloud rankings. Your local
                score is <strong className="text-amber-300">{localXp} XP</strong> ({localRank.title}
                ).
              </p>
            </div>
          ) : tab === 'friends' && !user ? (
            <div className="text-center py-8 px-4 space-y-3">
              <p className="text-sm font-bold text-white">Sign in to view Friends rankings</p>
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="px-4 py-2.5 rounded-xl bg-white text-zinc-950 text-xs font-extrabold cursor-pointer"
              >
                Sign in with Google
              </button>
              <div>
                <a
                  href="/privacy"
                  onClick={onOpenPrivacy}
                  className="text-[11px] text-zinc-400 hover:text-zinc-200 underline underline-offset-2"
                >
                  Privacy Policy
                </a>
              </div>
            </div>
          ) : isLoading ? (
            <div className="py-12 flex flex-col items-center gap-2 text-zinc-400">
              <Loader2 className="w-6 h-6 animate-spin text-rose-500" />
              <span className="text-xs font-medium">Loading rankings…</span>
            </div>
          ) : activeRows.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-400">
              No explorers on this leaderboard yet. Check in at a filming spot to claim #1!
            </div>
          ) : (
            activeRows.map((row, idx) => {
              const rankInfo = getExplorerRank(row.xp);
              const isMe = row.id === user?.id;

              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => {
                    if (row.username) {
                      onOpenProfile(row.username);
                    }
                  }}
                  className={`w-full text-left p-3 rounded-2xl border flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    isMe
                      ? 'bg-rose-600/15 hover:bg-rose-600/25 border-rose-400/50'
                      : 'bg-zinc-900/75 hover:bg-zinc-900 hover:border-white/25 border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {renderMedal(idx)}
                    <CinemaAvatar
                      avatarUrl={row.avatar_url}
                      username={row.username}
                      size={36}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        @{row.username}{' '}
                        {isMe && <span className="text-[10px] text-amber-300">(You)</span>}
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {rankInfo.title}
                        {row.home_city ? ` · ${row.home_city}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-right font-mono">
                    {tab === 'city' ? (
                      <>
                        <div className="text-xs font-extrabold text-emerald-400">
                          {row.cityVisitCount ?? 0} spots
                        </div>
                        <div className="text-[10px] text-zinc-400">{row.xp} XP</div>
                      </>
                    ) : (
                      <div className="text-xs font-extrabold text-amber-300">
                        {row.xp.toLocaleString()} XP
                      </div>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {tab === 'global' && isSupabaseReady && user && myGlobalRow && myGlobalRank && (
          <button
            type="button"
            onClick={() => myGlobalRow.username && onOpenProfile(myGlobalRow.username)}
            className="w-full text-left px-5 py-3 bg-zinc-900 hover:bg-zinc-800/90 border-t border-white/10 text-white flex items-center justify-between gap-3 cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="px-2 py-1 rounded-lg bg-white/10 font-mono text-xs font-extrabold">
                #{myGlobalRank}
              </span>
              <CinemaAvatar
                avatarUrl={myGlobalRow.avatar_url}
                username={myGlobalRow.username}
                size={30}
              />
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">@{myGlobalRow.username}</div>
                <div className="text-[10px] text-zinc-400">
                  {getExplorerRank(myGlobalRow.xp).title}
                </div>
              </div>
            </div>
            <div className="text-xs font-mono font-extrabold text-amber-300 shrink-0">
              {myGlobalRow.xp.toLocaleString()} XP
            </div>
          </button>
        )}
      </div>
    </div>
  );
});
