import { memo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Dices,
  Flame,
  Layers,
  Loader2,
  LocateFixed,
  LogIn,
  Minus,
  Moon,
  Plus,
  Route,
  SlidersHorizontal,
  Stamp,
  Sun,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import type { UserProfile } from '../context/AuthContext';
import type { ScoutRoutePlan } from '../services/scoutChatService';
import type { FriendComparisonData } from '../services/socialService';
import type {
  ActiveTour,
  AddLocationPrefill,
  FilmingLocation,
  MapStyleMode,
} from '../types/location';
import { AtlasScoutLogo } from './AtlasScoutLogo';
import { CinemaAvatar } from './CinemaAvatar';
import { CompareLegendBar } from './CompareLegendBar';
import { SearchBox } from './SearchBox';
import { TourBar } from './TourBar';

interface MapHUDProps {
  // Search & Discovery
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  searchSuggestions: FilmingLocation[];
  allLocations: FilmingLocation[];
  onSelectLocation: (loc: FilmingLocation) => void;
  onSelectSpot: (loc: FilmingLocation) => void;
  onSearchGlobalDatabase: (q: string) => Promise<{ foundCount: number; error?: string }>;
  activeFilterCount: number;
  hasActiveCollection: boolean;
  onOpenFilters: () => void;
  onOpenCollections: () => void;
  onOpenCallsheet: () => void;
  scoutRoute: ScoutRoutePlan | null;
  hasSavedScoutTrip?: boolean;
  onClearScoutRoute: () => void;

  // Auth & Profile
  user: User | null;
  profile: UserProfile | null;
  displayXp: number;
  pendingFriendRequestsCount: number;
  onSignInWithGoogle: () => void;
  onOpenPassport: () => void;
  onOpenFriends: () => void;
  onOpenLeaderboard: () => void;
  onOpenGame: () => void;
  isDailyCompletedToday: boolean;

  // Bottom-Left Context
  activeTour: ActiveTour | null;
  selectedLocationId: string | null;
  isDrawerOpen: boolean;
  onExitTour: () => void;
  compareFriend: FriendComparisonData | null;
  compareCounts: { both: number; friendOnly: number; youOnly: number };
  onExitCompare: () => void;

  // Bottom-Right Rail
  mapStyle: MapStyleMode;
  onToggleMapStyle: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetGlobe: () => void;
  topTourCities: Array<{ city: string; country: string; count: number }>;
  onStartCityTour: (city: string) => void;
  onNearMe: () => void;
  isLocatingUser: boolean;
  onSurpriseMe: () => void;
  onOpenAddLocation: () => void;
  onOpenAddWithPrefill: (prefill: AddLocationPrefill) => void;
  onOpenPrivacy: (e?: React.MouseEvent<HTMLAnchorElement>) => void;
  hideBottomRailOnMobile: boolean;
}

export const MapHUD = memo(function MapHUD({
  searchQuery,
  onSearchQueryChange,
  searchSuggestions,
  allLocations,
  onSelectLocation,
  onSelectSpot,
  onSearchGlobalDatabase,
  activeFilterCount,
  hasActiveCollection,
  onOpenFilters,
  onOpenCollections,
  onOpenCallsheet,
  scoutRoute,
  hasSavedScoutTrip = false,
  onClearScoutRoute,
  user,
  profile,
  displayXp,
  pendingFriendRequestsCount,
  onSignInWithGoogle,
  onOpenPassport,
  onOpenFriends,
  onOpenLeaderboard,
  onOpenGame,
  isDailyCompletedToday,
  activeTour,
  selectedLocationId,
  isDrawerOpen,
  onExitTour,
  compareFriend,
  compareCounts,
  onExitCompare,
  mapStyle,
  onToggleMapStyle,
  onZoomIn,
  onZoomOut,
  onResetGlobe,
  topTourCities,
  onStartCityTour,
  onNearMe,
  isLocatingUser,
  onSurpriseMe,
  onOpenAddLocation,
  onOpenAddWithPrefill,
  onOpenPrivacy,
  hideBottomRailOnMobile,
}: MapHUDProps) {
  const [legendExpanded, setLegendExpanded] = useState(true);
  const [showToursMenu, setShowToursMenu] = useState(false);

  const railBtnClass =
    'group relative w-12 min-h-[44px] py-1.5 px-1 rounded-2xl md:w-auto md:h-10 md:py-0 md:px-3.5 md:rounded-full bg-zinc-950/85 backdrop-blur-xl text-zinc-100 hover:bg-zinc-900 border border-white/15 shadow-2xl flex flex-col md:flex-row items-center justify-center gap-1 md:gap-2 transition-all active:scale-95 cursor-pointer';

  return (
    <div
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
      }}
      className="fixed inset-0 pointer-events-none z-20 px-3 sm:px-4 flex flex-col justify-between"
    >
      {/* ==================== TOP BAR ==================== */}
      <header className="flex flex-col md:flex-row md:items-start md:justify-between gap-2 w-full">
        {/* TOP-LEFT ZONE (Mobile Row 1 full-width pill + Desktop Top-Left group) */}
        <div className="flex items-center gap-2 w-full md:w-auto pointer-events-auto">
          <SearchBox
            query={searchQuery}
            onQueryChange={onSearchQueryChange}
            suggestions={searchSuggestions}
            allLocations={allLocations}
            onSelectLocation={onSelectLocation}
            onSelectSpot={onSelectSpot}
            onSearchGlobalDatabase={onSearchGlobalDatabase}
            onLogoClick={onResetGlobe}
            onOpenAddWithPrefill={onOpenAddWithPrefill}
            showLogoInside={true}
            rightSlot={
              user ? (
                <button
                  type="button"
                  onClick={onOpenPassport}
                  aria-label="Open Passport & Profile"
                  className="relative w-9 h-9 rounded-full bg-zinc-900 border border-white/15 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
                >
                  <CinemaAvatar
                    avatarUrl={profile?.avatar_url}
                    username={profile?.username}
                    size={32}
                  />
                  {pendingFriendRequestsCount > 0 && (
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 border-2 border-zinc-950 absolute -top-0.5 -right-0.5" />
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSignInWithGoogle}
                  aria-label="Sign In with Google"
                  title="Sign In"
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-zinc-100 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
                >
                  <LogIn className="w-4 h-4 text-rose-400" />
                </button>
              )
            }
          />

          {/* Desktop Filters & Collections pills */}
          <button
            type="button"
            onClick={onOpenFilters}
            aria-label="Open discovery filters"
            className={`hidden md:flex shrink-0 h-11 min-w-[44px] px-3 rounded-full backdrop-blur-xl border shadow-2xl items-center justify-center gap-1.5 text-xs font-bold transition-all active:scale-95 cursor-pointer ${
              activeFilterCount > 0
                ? 'bg-rose-600/95 text-white border-rose-400/60'
                : 'bg-zinc-950/85 text-zinc-100 border-white/15 hover:bg-zinc-900'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-black/35 text-[10px] font-mono leading-none">
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenCollections}
            aria-label="Open Curated Collections"
            className={`hidden md:flex shrink-0 h-11 min-w-[44px] px-3 rounded-full backdrop-blur-xl border shadow-2xl items-center justify-center gap-1.5 text-xs font-bold transition-all active:scale-95 cursor-pointer ${
              hasActiveCollection
                ? 'bg-amber-500 text-zinc-950 border-amber-300'
                : 'bg-zinc-950/85 text-zinc-100 border-white/15 hover:bg-zinc-900'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Collections</span>
          </button>
        </div>

        {/* Mobile Row 2: Compact Horizontal Action Strip directly below Search Pill */}
        <div className="flex md:hidden items-center gap-2 w-full overflow-x-auto no-scrollbar pointer-events-auto pb-0.5">
          <button
            type="button"
            onClick={onOpenGame}
            aria-label={isDailyCompletedToday ? 'Daily Challenge Completed' : 'Play Daily Challenge'}
            className={`shrink-0 h-9 px-3 rounded-full text-xs font-extrabold flex items-center gap-1.5 border transition-transform active:scale-95 cursor-pointer ${
              isDailyCompletedToday
                ? 'bg-emerald-950/90 backdrop-blur-xl border-emerald-400/50 text-emerald-200 shadow-lg'
                : 'animate-cinema-glow bg-gradient-to-r from-amber-500 to-rose-600 border-amber-300/50 text-white'
            }`}
          >
            {isDailyCompletedToday ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Done</span>
              </>
            ) : (
              <>
                <Flame className="w-3.5 h-3.5 fill-amber-100 text-amber-100" />
                <span>Daily Challenge</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenFriends}
            aria-label="Open Friends"
            className="relative shrink-0 h-9 px-3 rounded-full bg-zinc-950/85 backdrop-blur-xl border border-white/15 text-zinc-100 shadow-lg flex items-center gap-1.5 text-xs font-bold transition-transform active:scale-95 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-blue-400" />
            <span>Friends</span>
            {pendingFriendRequestsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-mono leading-none">
                {pendingFriendRequestsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenFilters}
            aria-label="Open discovery filters"
            className={`shrink-0 h-9 px-3 rounded-full backdrop-blur-xl border shadow-lg flex items-center gap-1.5 text-xs font-bold transition-transform active:scale-95 cursor-pointer ${
              activeFilterCount > 0
                ? 'bg-rose-600/95 text-white border-rose-400/60'
                : 'bg-zinc-950/85 text-zinc-100 border-white/15'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-black/35 text-[10px] font-mono leading-none">
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenCollections}
            aria-label="Open Curated Collections"
            className={`shrink-0 h-9 px-3 rounded-full backdrop-blur-xl border shadow-lg flex items-center gap-1.5 text-xs font-bold transition-transform active:scale-95 cursor-pointer ${
              hasActiveCollection
                ? 'bg-amber-500 text-zinc-950 border-amber-300'
                : 'bg-zinc-950/85 text-zinc-100 border-white/15'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Collections</span>
          </button>

          <button
            type="button"
            onClick={onOpenLeaderboard}
            aria-label="Open Explorer Leaderboard"
            className="shrink-0 h-9 px-3 rounded-full bg-zinc-950/85 backdrop-blur-xl border border-white/15 text-zinc-100 shadow-lg flex items-center gap-1.5 text-xs font-bold transition-transform active:scale-95 cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            <span>Leaderboard</span>
          </button>
        </div>

        {/* TOP-RIGHT ZONE (Desktop): Play Game + Leaderboard + Profile/Sign In */}
        <div className="hidden md:flex items-center gap-2 shrink-0 pointer-events-auto">
          <button
            type="button"
            onClick={onOpenGame}
            className={`h-11 px-4 rounded-full text-xs font-extrabold flex items-center gap-1.5 border transition-transform active:scale-95 cursor-pointer ${
              isDailyCompletedToday
                ? 'bg-emerald-950/90 backdrop-blur-xl hover:bg-emerald-900/90 text-emerald-200 border-emerald-400/45 shadow-xl'
                : 'animate-cinema-glow bg-gradient-to-r from-amber-500 via-amber-500 to-rose-600 hover:brightness-110 text-white border-amber-300/50'
            }`}
          >
            {isDailyCompletedToday ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Daily Done</span>
              </>
            ) : (
              <>
                <Flame className="w-4 h-4 fill-amber-100 text-amber-100" />
                <span>Daily Challenge</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenFriends}
            title="Cinephile Friends"
            aria-label="Open Cinephile Friends"
            className="hidden md:flex relative h-11 px-3 lg:px-3.5 rounded-full bg-zinc-950/85 backdrop-blur-xl hover:bg-zinc-900 border border-white/15 text-zinc-100 shadow-2xl items-center justify-center gap-1.5 text-xs font-bold transition-transform active:scale-95 cursor-pointer"
          >
            <Users className="w-4 h-4 text-blue-400" />
            <span className="hidden lg:inline">Friends</span>
            {pendingFriendRequestsCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono font-extrabold flex items-center justify-center border border-zinc-950 -mr-0.5">
                {pendingFriendRequestsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenLeaderboard}
            title="Explorer Leaderboard"
            aria-label="Open Explorer Leaderboard"
            className="w-11 h-11 rounded-full bg-zinc-950/85 backdrop-blur-xl hover:bg-zinc-900 border border-white/15 text-amber-400 shadow-2xl flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
          >
            <Trophy className="w-4 h-4" />
          </button>

          {user ? (
            <button
              type="button"
              onClick={onOpenPassport}
              className="relative h-11 pl-1.5 pr-3.5 rounded-full bg-zinc-950/85 backdrop-blur-xl hover:bg-zinc-900 border border-white/15 text-zinc-100 shadow-2xl flex items-center gap-2 text-xs font-bold transition-transform active:scale-95 cursor-pointer"
            >
              <CinemaAvatar
                avatarUrl={profile?.avatar_url}
                username={profile?.username}
                size={32}
              />
              <span className="max-w-[110px] truncate">
                {profile?.username ? `@${profile.username}` : 'Passport'}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/30 font-mono text-[10px]">
                {displayXp.toLocaleString()} XP
              </span>
              {pendingFriendRequestsCount > 0 && (
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 border-2 border-zinc-950 absolute -top-0.5 -right-0.5" />
              )}
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenPassport}
                className="h-11 px-3.5 rounded-full bg-zinc-950/85 backdrop-blur-xl hover:bg-zinc-900 border border-white/15 text-zinc-200 shadow-2xl flex items-center gap-1.5 text-xs font-bold cursor-pointer"
              >
                <Stamp className="w-4 h-4 text-amber-400" />
                <span>Passport</span>
              </button>
              <button
                type="button"
                onClick={onSignInWithGoogle}
                className="h-11 px-4 rounded-full bg-white hover:bg-zinc-100 text-zinc-950 shadow-2xl flex items-center gap-1.5 text-xs font-extrabold transition-transform active:scale-95 cursor-pointer"
              >
                <LogIn className="w-4 h-4 text-rose-600" />
                <span>Sign In</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* ==================== BOTTOM BAR ==================== */}
      <footer className="flex items-end justify-between gap-3 w-full">
        {/* BOTTOM-LEFT ZONE: Active Tour, Compare Legend, or Collapsible Map Legend + Discreet Privacy Link */}
        <div
          className={`flex flex-col items-start gap-1.5 transition-all ${
            isDrawerOpen ? 'md:ml-[432px]' : ''
          }`}
        >
          <div
            className={`pointer-events-auto transition-all ${
              hideBottomRailOnMobile && !activeTour && !compareFriend
                ? 'hidden md:block'
                : ''
            }`}
          >
            {activeTour ? (
              <TourBar
                activeTour={activeTour}
                selectedLocationId={selectedLocationId}
                onSelectStop={onSelectLocation}
                onExitTour={onExitTour}
              />
            ) : compareFriend ? (
              <CompareLegendBar
                friendUsername={compareFriend.profile.username ?? 'friend'}
                bothCount={compareCounts.both}
                friendOnlyCount={compareCounts.friendOnly}
                youOnlyCount={compareCounts.youOnly}
                onExitCompare={onExitCompare}
              />
            ) : scoutRoute ? (
              <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-zinc-950/90 backdrop-blur-xl border border-amber-400/40 shadow-2xl text-xs">
                <AtlasScoutLogo size={16} />
                <span className="font-bold text-white whitespace-nowrap">
                  Atlas Scout · {scoutRoute.orderedStops.length} stops ·{' '}
                  {scoutRoute.totalDistanceKm.toFixed(1)} km
                </span>
                <button
                  type="button"
                  onClick={onOpenCallsheet}
                  className="px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-semibold cursor-pointer"
                >
                  Open
                </button>
                <button
                  type="button"
                  onClick={onClearScoutRoute}
                  aria-label="Clear Scout Route from Map"
                  className="p-1 rounded-lg hover:bg-white/10 text-zinc-300 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              /* Collapsible Map Legend (Desktop only so mobile stays completely open) */
              <div className="hidden md:block bg-zinc-950/85 backdrop-blur-xl border border-white/15 rounded-2xl shadow-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setLegendExpanded((p) => !p)}
                  className="w-full px-3.5 py-2 flex items-center justify-between gap-4 text-[11px] font-bold uppercase tracking-wider text-zinc-300 hover:text-white cursor-pointer"
                >
                  <span>Atlas Legend</span>
                  {legendExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronUp className="w-3.5 h-3.5" />
                  )}
                </button>
                {legendExpanded && (
                  <div className="px-3.5 pb-2.5 flex items-center gap-3 text-[11px] font-semibold text-zinc-200 border-t border-white/10 pt-2">
                    <span className="inline-flex items-center gap-1.5">
                      <span style={{ backgroundColor: '#E11D48' }} className="w-2.5 h-2.5 rounded-full" />
                      Movies
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span style={{ backgroundColor: '#2563EB' }} className="w-2.5 h-2.5 rounded-full" />
                      TV
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span style={{ backgroundColor: '#9333EA' }} className="w-2.5 h-2.5 rounded-full" />
                      Anime
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span style={{ backgroundColor: '#10B981' }} className="w-2.5 h-2.5 rounded-full" />
                      Games
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span style={{ backgroundColor: '#F59E0B' }} className="w-2.5 h-2.5 rounded-full" />
                      GPS
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pointer-events-auto mb-5 md:mb-4 px-1 flex items-center gap-2 text-[10px] font-medium text-zinc-400/75">
            <a
              href="/privacy"
              onClick={onOpenPrivacy}
              className="hover:text-zinc-200 underline-offset-2 hover:underline transition-colors"
            >
              Privacy
            </a>
            <span aria-hidden="true" className="text-zinc-600">
              ·
            </span>
            <a
              href="/locations/"
              className="hover:text-zinc-200 underline-offset-2 hover:underline transition-colors"
            >
              Guides
            </a>
          </div>
        </div>

        {/* BOTTOM-RIGHT ZONE: Vertical Action Rail */}
        <div
          className={`pointer-events-auto flex flex-col items-end gap-2 ml-auto transition-opacity ${
            hideBottomRailOnMobile
              ? 'opacity-0 pointer-events-none md:opacity-100 md:pointer-events-auto'
              : ''
          }`}
        >
          {/* Cinema Dark / Classic Atlas Toggle */}
          <button
            type="button"
            onClick={onToggleMapStyle}
            aria-label="Toggle Cinema Dark and Classic Atlas map theme"
            className={railBtnClass}
          >
            {mapStyle === 'cinema-dark' ? (
              <Sun className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Moon className="w-4 h-4 text-blue-300 shrink-0" />
            )}
            <span className="md:hidden text-[9px] font-medium leading-none tracking-tight text-zinc-200">
              Theme
            </span>
            <span className="hidden md:inline text-xs font-bold whitespace-nowrap text-zinc-100">
              {mapStyle === 'cinema-dark' ? 'Light Map' : 'Dark Map'}
            </span>
          </button>

          {/* Zoom +/- */}
          <div className="w-12 md:w-11 bg-zinc-950/85 backdrop-blur-xl border border-white/15 rounded-2xl shadow-2xl overflow-hidden flex flex-col divide-y divide-white/10">
            <button
              type="button"
              onClick={onZoomIn}
              aria-label="Zoom in"
              className="w-full h-10 flex items-center justify-center text-zinc-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onZoomOut}
              aria-label="Zoom out"
              className="w-full h-10 flex items-center justify-center text-zinc-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
          </div>

          {/* Walking Tours Launcher */}
          <div className="relative">
            {showToursMenu && (
              <div className="absolute right-full mr-2.5 bottom-0 w-60 bg-zinc-950/95 backdrop-blur-xl rounded-2xl shadow-2xl border border-white/15 overflow-hidden z-40">
                <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    City Walking Tours
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowToursMenu(false)}
                    className="p-1 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="max-h-56 overflow-y-auto atlas-scroll divide-y divide-white/10">
                  {topTourCities.map((item) => (
                    <button
                      key={item.city}
                      type="button"
                      onClick={() => {
                        onStartCityTour(item.city);
                        setShowToursMenu(false);
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-white/10 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{item.city}</div>
                        <div className="text-[11px] text-zinc-400 truncate">{item.country}</div>
                      </div>
                      <span className="shrink-0 px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-mono text-[10px] font-bold">
                        {item.count}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowToursMenu((p) => !p)}
              aria-label="City Walking Tours"
              className={railBtnClass}
            >
              <Route className="w-4 h-4 text-blue-400 shrink-0" />
              <span className="md:hidden text-[9px] font-medium leading-none tracking-tight text-zinc-200">
                Tours
              </span>
              <span className="hidden md:inline text-xs font-bold whitespace-nowrap text-zinc-100">
                Tours
              </span>
            </button>
          </div>

          {/* Filmed Near Me */}
          <button
            type="button"
            onClick={onNearMe}
            disabled={isLocatingUser}
            aria-label="Filmed Near Me"
            className={railBtnClass}
          >
            {isLocatingUser ? (
              <Loader2 className="w-4 h-4 text-blue-400 animate-spin shrink-0" />
            ) : (
              <LocateFixed className="w-4 h-4 text-blue-400 shrink-0" />
            )}
            <span className="md:hidden text-[9px] font-medium leading-none tracking-tight text-zinc-200">
              Near Me
            </span>
            <span className="hidden md:inline text-xs font-bold whitespace-nowrap text-zinc-100">
              Near Me
            </span>
          </button>

          {/* Surprise Me */}
          <button
            type="button"
            onClick={onSurpriseMe}
            aria-label="Surprise Me"
            className={railBtnClass}
          >
            <Dices className="w-4 h-4 text-purple-400 shrink-0" />
            <span className="md:hidden text-[9px] font-medium leading-none tracking-tight text-zinc-200">
              Random
            </span>
            <span className="hidden md:inline text-xs font-bold whitespace-nowrap text-zinc-100">
              Random
            </span>
          </button>

          {/* Atlas Scout Robot Bot */}
          <button
            type="button"
            onClick={onOpenCallsheet}
            aria-label="Open Atlas Scout Bot"
            className={
              scoutRoute
                ? 'group relative w-12 min-h-[44px] py-1.5 px-1 rounded-2xl md:w-auto md:h-10 md:py-0 md:px-3.5 md:rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 border border-amber-300 shadow-2xl flex flex-col md:flex-row items-center justify-center gap-1 md:gap-2 transition-all active:scale-95 cursor-pointer'
                : `${railBtnClass} hover:border-amber-400/45`
            }
          >
            <AtlasScoutLogo size={18} active={Boolean(scoutRoute)} />
            {hasSavedScoutTrip && !scoutRoute && (
              <span
                title="Saved Atlas Scout trip"
                className="w-2.5 h-2.5 rounded-full bg-amber-400 border-2 border-zinc-950 absolute -top-0.5 -right-0.5"
              />
            )}
            <span
              className={`md:hidden text-[8.5px] font-semibold leading-[1.05] text-center tracking-tight ${
                scoutRoute ? 'text-zinc-950' : 'text-zinc-200'
              }`}
            >
              Atlas
              <br />
              Scout
            </span>
            <span
              className={`hidden md:inline text-xs font-bold whitespace-nowrap ${
                scoutRoute ? 'text-zinc-950' : 'text-zinc-100'
              }`}
            >
              Atlas Scout
            </span>
          </button>

          {/* Bold Crimson + Add Location CTA */}
          <button
            type="button"
            onClick={onOpenAddLocation}
            aria-label="Add Filming Location"
            className="w-12 min-h-[44px] py-1.5 px-1 rounded-2xl md:w-auto md:h-11 md:py-0 md:px-4 md:rounded-full bg-rose-600 hover:bg-rose-500 text-white shadow-[0_4px_20px_rgba(225,29,72,0.5)] border border-rose-400/40 flex flex-col md:flex-row items-center justify-center gap-1 md:gap-1.5 transition-all active:scale-95 cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.75] shrink-0" />
            <span className="md:hidden text-[9px] font-semibold leading-none tracking-tight text-white">
              Add
            </span>
            <span className="hidden md:inline text-xs font-extrabold whitespace-nowrap">
              Add Location
            </span>
          </button>
        </div>
      </footer>
    </div>
  );
});
