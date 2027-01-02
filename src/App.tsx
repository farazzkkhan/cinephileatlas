import {
  Component,
  type ErrorInfo,
  type ReactNode,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { Loader2, RefreshCw, X } from 'lucide-react';
import { AddLocationModal } from './components/AddLocationModal';
import { AtlasScoutDrawer } from './components/AtlasScoutDrawer';
import { CelebrationToast, type CelebrationNotice } from './components/CelebrationToast';
import { CoLocatedSheet } from './components/CoLocatedSheet';
import { CollectionsDrawer } from './components/CollectionsDrawer';
import { DetailDrawer, type MobileSheetState } from './components/DetailDrawer';
import { FilterSheet } from './components/FilterSheet';
import { FriendsDrawer } from './components/FriendsDrawer';
import { GameModal } from './components/GameModal';
import { GlobeMap } from './components/GlobeMap';
import { LeaderboardModal } from './components/LeaderboardModal';
import { MapHUD } from './components/MapHUD';
import { NearMeSheet, type NearbySpotItem } from './components/NearMeSheet';
import { PassportDrawer } from './components/PassportDrawer';
import { PrivacyPage } from './components/PrivacyPage';
import { SetupBanner } from './components/SetupBanner';
import { UsernameOnboardingModal } from './components/UsernameOnboardingModal';
import { UserProfilePage } from './components/UserProfilePage';
import { WelcomeToast } from './components/WelcomeToast';
import { useAuth } from './context/AuthContext';
import { CURATED_COLLECTIONS, type CuratedCollection } from './data/collections';
import { useLocations } from './hooks/useLocations';
import {
  deleteCommunityLocation,
  hideCommunityLocation,
} from './services/communityLocationsService';
import {
  fetchTodayDailyAttempt,
  getTodayUtcDate,
  type DailyChallengeAttempt,
} from './services/dailyChallengeService';
import { fetchFriendshipsState, type FriendComparisonData } from './services/socialService';
import {
  ATLAS_SCOUT_AUTO_REOPEN_MS,
  loadPersistedAtlasScoutState,
  type PersistedAtlasScoutState,
  type ScoutRoutePlan,
} from './services/scoutChatService';
import {
  loadGuestPassport,
  saveGuestPassport,
  userProgressService,
  type PassportState,
} from './services/userProgressService';
import { searchGlobalMovieLocations } from './services/wikidataService';
import type {
  ActiveTour,
  AddLocationPrefill,
  CollectionId,
  EraFilter,
  FilmingLocation,
  FilterChip,
  MapStyleMode,
  MediaFilter,
  PassportFilter,
} from './types/location';
import { buildOptimalTourRoute, haversineDistanceKm } from './utils/geoUtils';
import {
  calculateTotalXp,
  evaluateEarnedBadges,
  type PassportEntry,
} from './utils/gamification';

const ADMIN_CHUNK_RELOAD_KEY = 'cinephileatlas_admin_chunk_reload';

const AdminConsolePage = lazy(async () => {
  try {
    const mod = await import('./components/AdminConsolePage');
    try {
      sessionStorage.removeItem(ADMIN_CHUNK_RELOAD_KEY);
    } catch {
      // ignore storage errors
    }
    return { default: mod.AdminConsolePage };
  } catch (err) {
    // Handle stale Vite chunk hashes right after a new Vercel deployment
    if (typeof window !== 'undefined') {
      try {
        if (!sessionStorage.getItem(ADMIN_CHUNK_RELOAD_KEY)) {
          sessionStorage.setItem(ADMIN_CHUNK_RELOAD_KEY, '1');
          window.location.reload();
          return new Promise<never>(() => {});
        }
      } catch {
        // fall through to ErrorBoundary
      }
    }
    throw err;
  }
});

class AdminErrorBoundary extends Component<
  { children: ReactNode; onBackToMap: () => void },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { children: ReactNode; onBackToMap: () => void }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Failed to load the Admin Console.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Handled via visible recovery UI
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 h-dvh w-full bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-3xl bg-zinc-900/90 border border-white/12 p-6 text-center space-y-4 shadow-2xl">
            <h1 className="text-lg font-extrabold text-white">
              Could Not Load Admin Console
            </h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              A new deployment may have updated app assets. Reload the page to fetch the latest
              version.
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full min-h-[42px] px-4 rounded-xl bg-white hover:bg-zinc-100 text-zinc-950 text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Reload Page</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, errorMessage: '' });
                  this.props.onBackToMap();
                }}
                className="w-full min-h-[40px] px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/12 text-xs font-bold text-zinc-200 cursor-pointer"
              >
                Back to Map
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const GUEST_DAILY_XP_KEY = 'cinephileatlas_guest_daily_xp_v1';
const WELCOME_SEEN_KEY = 'cinephileatlas_welcome_seen';
const DEFAULT_DOCUMENT_TITLE =
  'CinephileAtlas — Explore Movie, TV & Anime Filming Locations';
const DEFAULT_DOCUMENT_DESCRIPTION =
  'CinephileAtlas — Explore real-world movie, TV show, and anime filming locations on an interactive Google Maps globe.';

function isAdminPath(pathname: string): boolean {
  return /^\/admin(?:\/.*)?$/i.test(pathname);
}

function isPrivacyPath(pathname: string): boolean {
  return /^\/privacy\/?$/i.test(pathname);
}

function parseProfileUsernameFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/u\/([^/?#]+)\/?$/i);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]).replace(/^@+/, '').trim() || null;
  } catch {
    return match[1].replace(/^@+/, '').trim() || null;
  }
}

function parseSpotIdFromLocation(pathname: string, search: string): string | null {
  const match = pathname.match(/^\/spot\/([^/?#]+)\/?$/i);
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]).trim() || null;
    } catch {
      return match[1].trim() || null;
    }
  }
  const pinParam = new URLSearchParams(search).get('pin');
  return pinParam ? pinParam.trim() || null : null;
}

export function App() {
  const googleMapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ?? '';
  const hasApiKey = googleMapsApiKey.length > 0;

  const {
    user,
    profile,
    isLoading: isAuthLoading,
    authError,
    signInWithGoogle,
    updateProfileLocally,
    clearAuthError,
  } = useAuth();

  // Discovery Filters & Collections
  const [activeFilter, setActiveFilter] = useState<FilterChip>('All');
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('All');
  const [eraFilter, setEraFilter] = useState<EraFilter>('All Eras');
  const [passportFilter, setPassportFilter] = useState<PassportFilter>('all');
  const [activeCollectionId, setActiveCollectionId] = useState<CollectionId | null>(null);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [isCollectionsOpen, setIsCollectionsOpen] = useState(false);

  // User Passport State + Game Bonus XP
  const [passport, setPassport] = useState<PassportState>({
    entries: {},
    badges: [],
    xp: 0,
  });
  const [guestDailyXp, setGuestDailyXp] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(GUEST_DAILY_XP_KEY) || 0) || 0;
    } catch {
      return 0;
    }
  });
  const [dailyAttempt, setDailyAttempt] = useState<DailyChallengeAttempt | null>(null);
  const [isPassportOpen, setIsPassportOpen] = useState(false);
  const [isFriendsOpen, setIsFriendsOpen] = useState(false);
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [isGameOpen, setIsGameOpen] = useState(false);
  const [pendingFriendRequestsCount, setPendingFriendRequestsCount] = useState(0);
  const [compareFriend, setCompareFriend] = useState<FriendComparisonData | null>(null);
  const [profileRouteUsername, setProfileRouteUsername] = useState<string | null>(() =>
    typeof window !== 'undefined' ? parseProfileUsernameFromPath(window.location.pathname) : null
  );
  const [pendingSpotId, setPendingSpotId] = useState<string | null>(() =>
    typeof window !== 'undefined'
      ? parseSpotIdFromLocation(window.location.pathname, window.location.search)
      : null
  );
  const [isPrivacyOpen, setIsPrivacyOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? isPrivacyPath(window.location.pathname) : false
  );
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() =>
    typeof window !== 'undefined' ? isAdminPath(window.location.pathname) : false
  );
  const [landedOnDeepLink] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(
      isAdminPath(window.location.pathname) ||
        isPrivacyPath(window.location.pathname) ||
        parseProfileUsernameFromPath(window.location.pathname) ||
        parseSpotIdFromLocation(window.location.pathname, window.location.search)
    );
  });
  const [welcomeDismissed, setWelcomeDismissed] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(WELCOME_SEEN_KEY));
    } catch {
      return false;
    }
  });

  // Celebratory Toast
  const [celebration, setCelebration] = useState<CelebrationNotice | null>(null);
  const celebrationTimerRef = useRef<number | null>(null);

  const triggerCelebration = useCallback(
    (title: string, subtitle: string, xpLabel?: string) => {
      if (celebrationTimerRef.current) {
        window.clearTimeout(celebrationTimerRef.current);
      }
      setCelebration({ id: Date.now(), title, subtitle, xpLabel });
      celebrationTimerRef.current = window.setTimeout(() => {
        setCelebration(null);
      }, 3200);
    },
    []
  );

  const initialScoutPersisted = useMemo<PersistedAtlasScoutState | null>(
    () => loadPersistedAtlasScoutState(),
    []
  );
  const shouldAutoReopenScout = Boolean(
    initialScoutPersisted &&
      initialScoutPersisted.drawerWasOpen &&
      Date.now() - initialScoutPersisted.lastActiveAt <= ATLAS_SCOUT_AUTO_REOPEN_MS
  );

  // Search, Map Theme & Selection
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLocation, setSelectedLocation] = useState<FilmingLocation | null>(null);
  const [coLocatedGroup, setCoLocatedGroup] = useState<FilmingLocation[] | null>(null);
  const [returnToClusterGroup, setReturnToClusterGroup] = useState<FilmingLocation[] | null>(null);
  const [mobileSheetState, setMobileSheetState] = useState<MobileSheetState>('half');
  const [isCallsheetOpen, setIsCallsheetOpen] = useState<boolean>(shouldAutoReopenScout);
  const [scoutRoute, setScoutRoute] = useState<ScoutRoutePlan | null>(() =>
    shouldAutoReopenScout ? (initialScoutPersisted?.activeRoute ?? null) : null
  );
  const [hasSavedScoutTrip, setHasSavedScoutTrip] = useState<boolean>(() =>
    Boolean(
      initialScoutPersisted &&
        (initialScoutPersisted.activeRoute ||
          initialScoutPersisted.messages.length > 1 ||
          initialScoutPersisted.selectedLocationIds.length > 0)
    )
  );
  const [mapStyle, setMapStyle] = useState<MapStyleMode>('cinema-dark');
  const [flyToRequest, setFlyToRequest] = useState<{
    location: FilmingLocation;
    nonce: number;
  } | null>(null);
  const [panToCoordsRequest, setPanToCoordsRequest] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    nonce: number;
  } | null>(null);
  const [resetNonce, setResetNonce] = useState(0);
  const [zoomDeltaRequest, setZoomDeltaRequest] = useState<{
    delta: number;
    nonce: number;
  } | null>(null);

  // Near Me GPS State
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [isNearMeOpen, setIsNearMeOpen] = useState(false);
  const [isLocatingUser, setIsLocatingUser] = useState(false);
  const [nearMeError, setNearMeError] = useState<string | null>(null);

  // Active Walking Tour
  const [activeTour, setActiveTour] = useState<ActiveTour | null>(null);

  // Add Location Flow
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addModalPrefill, setAddModalPrefill] = useState<AddLocationPrefill | null>(null);
  const [isPickingOnMap, setIsPickingOnMap] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number } | null>(null);

  const visitedIds = useMemo(
    () =>
      Object.values(passport.entries)
        .filter((e) => e.isVisited)
        .map((e) => e.locationId),
    [passport.entries]
  );

  const gpsVerifiedIds = useMemo(
    () =>
      Object.values(passport.entries)
        .filter((e) => e.gpsVerified)
        .map((e) => e.locationId),
    [passport.entries]
  );

  const bucketListIds = useMemo(
    () =>
      Object.values(passport.entries)
        .filter((e) => e.isBucketList)
        .map((e) => e.locationId),
    [passport.entries]
  );

  const {
    allLocations,
    filteredLocations,
    searchSuggestions,
    getSiblingLocations,
    getCityLocations,
    getTitleLocations,
    topTourCities,
    addLocations,
    addCommunityLocation,
    removeCommunityLocation,
    isLoading: isLocationsLoading,
  } = useLocations({
    activeFilter,
    mediaFilter,
    eraFilter,
    passportFilter,
    activeCollectionId,
    visitedIds,
    bucketListIds,
    searchQuery,
  });

  const locationMap = useMemo(() => {
    const map = new Map<string, FilmingLocation>();
    for (const loc of allLocations) map.set(loc.id, loc);
    return map;
  }, [allLocations]);

  const markWelcomeSeen = useCallback(() => {
    setWelcomeDismissed(true);
    try {
      localStorage.setItem(WELCOME_SEEN_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setIsAdminRoute(isAdminPath(window.location.pathname));
      setIsPrivacyOpen(isPrivacyPath(window.location.pathname));
      setProfileRouteUsername(parseProfileUsernameFromPath(window.location.pathname));
      const spotId = parseSpotIdFromLocation(window.location.pathname, window.location.search);
      if (spotId) {
        setPendingSpotId(spotId);
      } else {
        setSelectedLocation(null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const metaDesc = document.querySelector('meta[name="description"]');
    const isSpotPath =
      typeof window !== 'undefined' && window.location.pathname.startsWith('/spot/');

    let nextTitle = DEFAULT_DOCUMENT_TITLE;
    let nextDescription = DEFAULT_DOCUMENT_DESCRIPTION;

    if (isAdminRoute) {
      nextTitle = 'Admin Console | CinephileAtlas';
      nextDescription =
        'CinephileAtlas administrator moderation and AI pin verification console.';
    } else if (isPrivacyOpen) {
      nextTitle = 'Privacy Policy — CinephileAtlas';
      nextDescription =
        'Read how CinephileAtlas handles Google Sign-In data, Explorer Passports, optional GPS checks, and account deletion.';
    } else if (profileRouteUsername) {
      nextTitle = `@${profileRouteUsername} — Explorer Profile | CinephileAtlas`;
      nextDescription = `Explore @${profileRouteUsername}'s Film Passport, visited filming spots, and badges on CinephileAtlas.`;
    } else if (selectedLocation && isSpotPath) {
      nextTitle = `${selectedLocation.movieTitle} at ${selectedLocation.realSpot} | CinephileAtlas`;
      const rawDesc = `${selectedLocation.movieTitle} (${selectedLocation.releaseYear}) — ${selectedLocation.realSpot} in ${selectedLocation.realCity}, ${selectedLocation.realCountry}. ${selectedLocation.sceneNote}`;
      nextDescription = rawDesc.length > 160 ? `${rawDesc.slice(0, 157).trimEnd()}...` : rawDesc;
    }

    document.title = nextTitle;
    if (metaDesc) {
      metaDesc.setAttribute('content', nextDescription);
    }

    const existingRobots = document.querySelector('meta[name="robots"][data-cinephile-admin="true"]');
    if (isAdminRoute) {
      if (!existingRobots) {
        const robotsMeta = document.createElement('meta');
        robotsMeta.setAttribute('name', 'robots');
        robotsMeta.setAttribute('content', 'noindex, nofollow');
        robotsMeta.setAttribute('data-cinephile-admin', 'true');
        document.head.appendChild(robotsMeta);
      } else {
        existingRobots.setAttribute('content', 'noindex, nofollow');
      }
    } else if (existingRobots) {
      existingRobots.remove();
    }
  }, [isAdminRoute, isPrivacyOpen, profileRouteUsername, selectedLocation]);

  // Resolve /spot/:id or /?pin=:id deep-link once static + community pins finish loading
  useEffect(() => {
    if (isLocationsLoading || !pendingSpotId) return;

    const bareId = pendingSpotId.replace(/^community-/, '');
    const found = allLocations.find(
      (l) => l.id === pendingSpotId || l.communityRowId === bareId || l.id === `community-${bareId}`
    );

    if (found) {
      setActiveFilter('All');
      setMediaFilter('All');
      setEraFilter('All Eras');
      setPassportFilter('all');
      setActiveCollectionId(null);
      setSelectedLocation(found);
      setMobileSheetState('half');
      setFlyToRequest({ location: found, nonce: Date.now() });
    } else {
      window.history.replaceState({}, '', '/');
      triggerCelebration('Spot Not Found', 'That filming spot could not be found.');
    }
    setPendingSpotId(null);
  }, [isLocationsLoading, pendingSpotId, allLocations, triggerCelebration]);

  const handleOpenProfile = useCallback((username: string) => {
    const clean = username.trim().replace(/^@+/, '');
    if (!clean) return;
    const nextPath = `/u/${encodeURIComponent(clean)}`;
    if (window.location.pathname !== nextPath) {
      window.history.pushState({ profileUsername: clean }, '', nextPath);
    }
    setProfileRouteUsername(clean);
    setIsPassportOpen(false);
    setIsLeaderboardOpen(false);
  }, []);

  const handleCloseProfile = useCallback(() => {
    if (window.location.pathname.toLowerCase().startsWith('/u/')) {
      window.history.pushState({}, '', '/');
    }
    setProfileRouteUsername(null);
  }, []);

  const handleOpenPrivacy = useCallback((e?: React.MouseEvent<HTMLAnchorElement>) => {
    if (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
    }
    if (typeof window !== 'undefined' && !isPrivacyPath(window.location.pathname)) {
      window.history.pushState({ privacy: true }, '', '/privacy');
    }
    setIsPrivacyOpen(true);
    setProfileRouteUsername(null);
    setIsPassportOpen(false);
    setIsFriendsOpen(false);
    setIsLeaderboardOpen(false);
    setIsAddModalOpen(false);
  }, []);

  const handleOpenAdminConsole = useCallback(() => {
    if (typeof window !== 'undefined' && !isAdminPath(window.location.pathname)) {
      window.history.pushState({ admin: true }, '', '/admin');
    }
    setIsAdminRoute(true);
    setIsPrivacyOpen(false);
    setProfileRouteUsername(null);
    setIsPassportOpen(false);
    setIsFriendsOpen(false);
    setIsLeaderboardOpen(false);
    setIsAddModalOpen(false);
  }, []);

  const handleCloseAdminConsole = useCallback(() => {
    if (typeof window !== 'undefined' && isAdminPath(window.location.pathname)) {
      window.history.pushState({}, '', '/');
    }
    setIsAdminRoute(false);
  }, []);

  const handleClosePrivacy = useCallback(() => {
    if (typeof window !== 'undefined' && isPrivacyPath(window.location.pathname)) {
      window.history.pushState({}, '', '/');
    }
    setIsPrivacyOpen(false);
  }, []);

  const refreshPendingFriendRequests = useCallback(async () => {
    if (!user) return;
    const friends = await fetchFriendshipsState(user.id);
    setPendingFriendRequestsCount(friends.incomingPending.length);
  }, [user]);

  // Hydrate Passport & Today's Daily Challenge Lock
  useEffect(() => {
    let active = true;
    fetchTodayDailyAttempt(getTodayUtcDate(), user?.id).then((attempt) => {
      if (active) setDailyAttempt(attempt);
    });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (isLocationsLoading) return;
    let active = true;

    const hydrate = async () => {
      if (user) {
        const cloud = await userProgressService.loadCloudPassport(user.id, locationMap);
        if (active) {
          setPassport(cloud);
        }
        const friends = await fetchFriendshipsState(user.id);
        if (active) {
          setPendingFriendRequestsCount(friends.incomingPending.length);
        }
      } else {
        const guest = loadGuestPassport(locationMap);
        if (active) {
          setPassport(guest);
          setPendingFriendRequestsCount(0);
          setCompareFriend(null);
        }
      }
    };

    void hydrate();
    return () => {
      active = false;
    };
  }, [user, isLocationsLoading, locationMap]);

  const handleOnboardingCompleted = useCallback(async () => {
    if (!user) return;
    try {
      const merged = await userProgressService.syncGuestDataToCloud(user.id, locationMap);
      setPassport(merged);
      updateProfileLocally({ xp: merged.xp });
    } catch (err) {
      console.warn('Guest Passport sync skipped/deferred after username claim:', err);
    }
  }, [user, locationMap, updateProfileLocally]);

  const mutatePassportEntry = useCallback(
    async (
      location: FilmingLocation,
      updater: (prev: PassportEntry | undefined) => PassportEntry
    ) => {
      const nextEntry = updater(passport.entries[location.id]);
      const nextEntries = { ...passport.entries };
      if (!nextEntry.isVisited && !nextEntry.isBucketList && !nextEntry.recreatedPhotoUrl) {
        delete nextEntries[location.id];
      } else {
        nextEntries[location.id] = nextEntry;
      }

      const nextBadges = evaluateEarnedBadges(nextEntries, locationMap);
      const nextXp = calculateTotalXp(nextEntries);
      const optimisticState: PassportState = {
        entries: nextEntries,
        badges: nextBadges,
        xp: nextXp,
      };

      setPassport(optimisticState);
      if (user) {
        updateProfileLocally({ xp: Math.max(nextXp, profile?.xp ?? nextXp) });
        await userProgressService.persistCloudEntryAndRewards(
          user.id,
          nextEntry,
          nextEntries,
          locationMap
        );
      } else {
        saveGuestPassport(optimisticState);
      }
    },
    [passport.entries, locationMap, user, updateProfileLocally, profile?.xp]
  );

  const handleToggleVisited = useCallback(
    (location: FilmingLocation) => {
      const wasVisited = Boolean(passport.entries[location.id]?.isVisited);
      void mutatePassportEntry(location, (prev) => {
        const nextVisited = !prev?.isVisited;
        return {
          locationId: location.id,
          isVisited: nextVisited,
          isBucketList: prev?.isBucketList ?? false,
          gpsVerified: nextVisited ? (prev?.gpsVerified ?? false) : false,
          recreatedPhotoUrl: prev?.recreatedPhotoUrl ?? null,
          city: location.realCity,
          visitedAt: nextVisited
            ? prev?.visitedAt ?? new Date().toISOString()
            : undefined,
        };
      });
      if (!wasVisited) {
        triggerCelebration('Passport Stamped!', `${location.realSpot}, ${location.realCity}`, '+10 XP');
      }
    },
    [mutatePassportEntry, passport.entries, triggerCelebration]
  );

  const handleToggleBucketList = useCallback(
    (location: FilmingLocation) => {
      void mutatePassportEntry(location, (prev) => ({
        locationId: location.id,
        isVisited: prev?.isVisited ?? false,
        isBucketList: !prev?.isBucketList,
        gpsVerified: prev?.gpsVerified ?? false,
        recreatedPhotoUrl: prev?.recreatedPhotoUrl ?? null,
        city: location.realCity,
        visitedAt: prev?.visitedAt,
      }));
    },
    [mutatePassportEntry]
  );

  const handleGpsVerifyLocation = useCallback(
    (location: FilmingLocation) => {
      void mutatePassportEntry(location, (prev) => ({
        locationId: location.id,
        isVisited: true,
        isBucketList: prev?.isBucketList ?? false,
        gpsVerified: true,
        recreatedPhotoUrl: prev?.recreatedPhotoUrl ?? null,
        city: location.realCity,
        visitedAt: prev?.visitedAt ?? new Date().toISOString(),
      }));
      triggerCelebration(
        'Gold GPS Stamp Earned!',
        `${location.movieTitle} · ${location.realSpot}`,
        '+50 XP'
      );
    },
    [mutatePassportEntry, triggerCelebration]
  );

  const handleSaveRecreatedShot = useCallback(
    async (location: FilmingLocation, thumbnailDataUrl: string) => {
      await mutatePassportEntry(location, (prev) => ({
        locationId: location.id,
        isVisited: true,
        isBucketList: prev?.isBucketList ?? false,
        gpsVerified: prev?.gpsVerified ?? false,
        recreatedPhotoUrl: thumbnailDataUrl,
        city: location.realCity,
        visitedAt: prev?.visitedAt ?? new Date().toISOString(),
      }));
      triggerCelebration(
        'Recreated Shot Logged!',
        `${location.movieTitle} added to Passport`,
        '+100 XP'
      );
    },
    [mutatePassportEntry, triggerCelebration]
  );

  const handleDailyAttemptCompleted = useCallback(
    (attempt: DailyChallengeAttempt, isFresh: boolean) => {
      setDailyAttempt(attempt);
      if (!isFresh) return;

      const targetLoc = locationMap.get(attempt.locationId);
      triggerCelebration(
        'Daily Challenge Complete!',
        targetLoc ? `${targetLoc.movieTitle} · ${attempt.distanceKm.toFixed(1)} km off` : 'Daily Spot Logged',
        `+${attempt.xpEarned} XP`
      );

      if (!user) {
        setGuestDailyXp((prev) => {
          const next = prev + attempt.xpEarned;
          try {
            localStorage.setItem(GUEST_DAILY_XP_KEY, String(next));
          } catch {
            // ignore
          }
          return next;
        });
      }
    },
    [locationMap, triggerCelebration, user]
  );

  const clearSpotUrlIfPresent = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (
      window.location.pathname.startsWith('/spot/') ||
      new URLSearchParams(window.location.search).has('pin')
    ) {
      window.history.replaceState({}, '', '/');
    }
  }, []);

  const handleSelectLocation = useCallback(
    (location: FilmingLocation) => {
      markWelcomeSeen();
      setCoLocatedGroup(null);
      setReturnToClusterGroup(null);
      setSelectedLocation(location);
      setMobileSheetState('half');
      setFlyToRequest({ location, nonce: Date.now() });
    },
    [markWelcomeSeen]
  );

  const handleSelectCoLocated = useCallback(
    (locationsAtSpot: FilmingLocation[]) => {
      const visible = locationsAtSpot.filter((loc) => !loc.isHidden);
      if (visible.length === 0) return;
      if (visible.length === 1) {
        handleSelectLocation(visible[0]);
        return;
      }
      markWelcomeSeen();
      clearSpotUrlIfPresent();
      setSelectedLocation(null);
      setReturnToClusterGroup(null);
      setCoLocatedGroup(visible);
      setMobileSheetState('half');
    },
    [clearSpotUrlIfPresent, handleSelectLocation, markWelcomeSeen]
  );

  const handleSelectFromCoLocated = useCallback(
    (location: FilmingLocation) => {
      const groupToKeep = coLocatedGroup;
      markWelcomeSeen();
      const nextPath = `/spot/${encodeURIComponent(location.id)}`;
      if (typeof window !== 'undefined' && window.location.pathname !== nextPath) {
        window.history.pushState({ spotId: location.id }, '', nextPath);
      }
      setProfileRouteUsername(null);
      setIsPassportOpen(false);
      setCoLocatedGroup(null);
      setReturnToClusterGroup(groupToKeep);
      setSelectedLocation(location);
      setMobileSheetState('half');
      setFlyToRequest({ location, nonce: Date.now() });
    },
    [coLocatedGroup, markWelcomeSeen]
  );

  const handleBackToCoLocated = useCallback(() => {
    if (!returnToClusterGroup || returnToClusterGroup.length < 2) return;
    setSelectedLocation(null);
    clearSpotUrlIfPresent();
    setCoLocatedGroup(returnToClusterGroup);
    setReturnToClusterGroup(null);
    setMobileSheetState('half');
  }, [clearSpotUrlIfPresent, returnToClusterGroup]);

  const handleCloseCoLocated = useCallback(() => {
    setCoLocatedGroup(null);
    setReturnToClusterGroup(null);
  }, []);

  const handleOpenSpotFromCard = useCallback(
    (location: FilmingLocation) => {
      const nextPath = `/spot/${encodeURIComponent(location.id)}`;
      if (typeof window !== 'undefined' && window.location.pathname !== nextPath) {
        window.history.pushState({ spotId: location.id }, '', nextPath);
      }
      setIsAdminRoute(false);
      setProfileRouteUsername(null);
      setIsPassportOpen(false);
      handleSelectLocation(location);
    },
    [handleSelectLocation]
  );

  const handleSearchQueryChange = useCallback(
    (val: string) => {
      if (val.trim().length > 0) {
        markWelcomeSeen();
      }
      setSearchQuery(val);
    },
    [markWelcomeSeen]
  );

  const handleMapTouchCollapse = useCallback(() => {
    setMobileSheetState((prev) => (prev !== 'peek' ? 'peek' : prev));
  }, []);

  const handleSearchGlobalDatabase = useCallback(
    async (query: string): Promise<{ foundCount: number; error?: string }> => {
      try {
        const fetched = await searchGlobalMovieLocations(query);
        if (fetched.length === 0) {
          return { foundCount: 0 };
        }

        addLocations(fetched);
        setActiveFilter('All');
        setMediaFilter('All');
        setEraFilter('All Eras');
        setPassportFilter('all');
        setActiveCollectionId(null);

        const primary = fetched[0];
        setCoLocatedGroup(null);
        setReturnToClusterGroup(null);
        setSelectedLocation(primary);
        setMobileSheetState('half');
        setSearchQuery(primary.movieTitle);
        setFlyToRequest({ location: primary, nonce: Date.now() });
        return { foundCount: fetched.length };
      } catch {
        return {
          foundCount: 0,
          error: 'Could not reach Wikidata right now. Please try again in a moment.',
        };
      }
    },
    [addLocations]
  );

  const handleResetAllFilters = useCallback(() => {
    setActiveFilter('All');
    setMediaFilter('All');
    setEraFilter('All Eras');
    setPassportFilter('all');
    setActiveCollectionId(null);
  }, []);

  const handleSelectCollection = useCallback((collection: CuratedCollection | null) => {
    if (!collection) {
      setActiveCollectionId(null);
      return;
    }
    setActiveFilter('All');
    setMediaFilter('All');
    setEraFilter('All Eras');
    setPassportFilter('all');
    setActiveCollectionId(collection.id);
    setSelectedLocation(null);
    setCoLocatedGroup(null);
    setReturnToClusterGroup(null);
    setPanToCoordsRequest({
      lat: collection.focusCenter.lat,
      lng: collection.focusCenter.lng,
      zoom: collection.focusCenter.zoom,
      nonce: Date.now(),
    });
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setSelectedLocation(null);
    setReturnToClusterGroup(null);
    clearSpotUrlIfPresent();
  }, [clearSpotUrlIfPresent]);

  const handleResetGlobe = useCallback(() => {
    setSelectedLocation(null);
    setCoLocatedGroup(null);
    setReturnToClusterGroup(null);
    setActiveTour(null);
    setScoutRoute(null);
    setActiveCollectionId(null);
    setSearchQuery('');
    setCompareFriend(null);
    clearSpotUrlIfPresent();
    setResetNonce((prev) => prev + 1);
  }, [clearSpotUrlIfPresent]);

  const handleSelectSpotFromCallsheet = useCallback(
    (locationId: string) => {
      const target = locationMap.get(locationId);
      if (!target) return;
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setIsCallsheetOpen(false);
      }
      handleOpenSpotFromCard(target);
    },
    [locationMap, handleOpenSpotFromCard]
  );

  const handleOpenAddWithPrefill = useCallback(
    (prefill: AddLocationPrefill) => {
      markWelcomeSeen();
      setAddModalPrefill(prefill);
      setIsAddModalOpen(true);
      setIsPickingOnMap(false);
    },
    [markWelcomeSeen]
  );

  const handleToggleMapStyle = useCallback(() => {
    setMapStyle((prev) => (prev === 'cinema-dark' ? 'classic-atlas' : 'cinema-dark'));
  }, []);

  const handleZoomIn = useCallback(() => {
    setZoomDeltaRequest({ delta: 1, nonce: Date.now() });
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoomDeltaRequest({ delta: -1, nonce: Date.now() });
  }, []);

  const handleSurpriseMe = useCallback(() => {
    const pool = filteredLocations.length > 0 ? filteredLocations : allLocations;
    if (pool.length === 0) return;

    const candidates =
      pool.length > 1 && selectedLocation
        ? pool.filter((l) => l.id !== selectedLocation.id)
        : pool;
    const randomLoc = candidates[Math.floor(Math.random() * candidates.length)];
    if (randomLoc) {
      handleSelectLocation(randomLoc);
    }
  }, [filteredLocations, allLocations, selectedLocation, handleSelectLocation]);

  const handleNearMe = useCallback(() => {
    setIsNearMeOpen(true);
    setSelectedLocation(null);
    setNearMeError(null);

    if (!navigator.geolocation) {
      setNearMeError('Geolocation is not supported by your browser.');
      return;
    }

    setIsLocatingUser(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(coords);
        setPanToCoordsRequest({ ...coords, zoom: 11, nonce: Date.now() });
        setIsLocatingUser(false);
      },
      (err) => {
        setIsLocatingUser(false);
        if (err.code === err.PERMISSION_DENIED) {
          setNearMeError(
            'Location permission was denied. Allow location access in your browser settings to discover filming spots near you.'
          );
        } else {
          setNearMeError('Unable to determine your GPS position right now. Please try again.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }, []);

  const nearbySpots = useMemo<NearbySpotItem[]>(() => {
    if (!userLocation) return [];
    const pool = filteredLocations.length > 0 ? filteredLocations : allLocations;
    return pool
      .map((loc) => ({
        location: loc,
        distanceKm: haversineDistanceKm(userLocation, loc),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 12);
  }, [userLocation, filteredLocations, allLocations]);

  const handleStartCityTour = useCallback(
    (city: string, startStop?: FilmingLocation) => {
      const cityLocs = getCityLocations(city);
      if (cityLocs.length < 2) return;
      const { stops, totalDistanceKm } = buildOptimalTourRoute(cityLocs, startStop, 9);
      if (stops.length === 0) return;

      setActiveTour({
        id: `city-${city}-${Date.now()}`,
        title: `${city} Filming Tour`,
        subtitle: `${stops.length} filming spots`,
        stops,
        totalDistanceKm,
      });
      setSelectedLocation(stops[0]);
      setMobileSheetState('half');
    },
    [getCityLocations]
  );

  const handleStartTitleTour = useCallback(
    (title: string, startStop?: FilmingLocation) => {
      const titleLocs = getTitleLocations(title);
      if (titleLocs.length < 2) return;
      const { stops, totalDistanceKm } = buildOptimalTourRoute(titleLocs, startStop, 9);
      if (stops.length === 0) return;

      setActiveTour({
        id: `title-${title}-${Date.now()}`,
        title: `${title} Tour`,
        subtitle: `${stops.length} filming spots`,
        stops,
        totalDistanceKm,
      });
      setSelectedLocation(stops[0]);
      setMobileSheetState('half');
    },
    [getTitleLocations]
  );

  const handleCoordsPicked = useCallback(
    (coords: { lat: number; lng: number }, panMap = false) => {
      setPickedCoords(coords);
      if (panMap) {
        setPanToCoordsRequest({ ...coords, zoom: 15, nonce: Date.now() });
      }
    },
    []
  );

  const handleLocationSubmitted = useCallback(
    (created: FilmingLocation) => {
      addCommunityLocation(created);
      handleResetAllFilters();
      setIsAddModalOpen(false);
      setAddModalPrefill(null);
      setIsPickingOnMap(false);
      setPickedCoords(null);
      setSelectedLocation(created);
      setMobileSheetState('half');
      setFlyToRequest({ location: created, nonce: Date.now() });
      triggerCelebration('Community Pin Published!', `${created.movieTitle} added to Atlas`);
    },
    [addCommunityLocation, handleResetAllFilters, triggerCelebration]
  );

  const handleDeleteCommunityLocation = useCallback(
    async (location: FilmingLocation) => {
      await deleteCommunityLocation(
        location.communityRowId ?? location.id,
        location.proofImageUrl ?? location.sceneStillUrl
      );
      removeCommunityLocation(location.id);
      setSelectedLocation((prev) => (prev?.id === location.id ? null : prev));
      clearSpotUrlIfPresent();
    },
    [removeCommunityLocation, clearSpotUrlIfPresent]
  );

  const handleHideCommunityLocation = useCallback(
    async (location: FilmingLocation) => {
      await hideCommunityLocation(location.communityRowId ?? location.id);
      removeCommunityLocation(location.id);
      setSelectedLocation((prev) => (prev?.id === location.id ? null : prev));
      clearSpotUrlIfPresent();
      triggerCelebration('Pin Hidden', `${location.movieTitle} removed from public map`);
    },
    [removeCommunityLocation, clearSpotUrlIfPresent, triggerCelebration]
  );

  const handleSceneVerified = useCallback(
    (location: FilmingLocation, proofUrl: string) => {
      const updated: FilmingLocation = {
        ...location,
        sceneVerified: true,
        proofImageUrl: location.proofImageUrl || proofUrl,
      };
      setSelectedLocation((prev) => (prev?.id === location.id ? updated : prev));
      if (location.isCommunity || location.isCommunityPin) {
        addCommunityLocation(updated);
      }
    },
    [addCommunityLocation]
  );

  const siblingLocations = useMemo(
    () => getSiblingLocations(selectedLocation),
    [getSiblingLocations, selectedLocation]
  );

  const cityLocationCount = useMemo(
    () => (selectedLocation ? getCityLocations(selectedLocation.realCity).length : 0),
    [getCityLocations, selectedLocation]
  );

  const compareCounts = useMemo(() => {
    if (!compareFriend) return { both: 0, friendOnly: 0, youOnly: 0 };
    const friendSet = new Set(compareFriend.visitedIds);
    const youSet = new Set(visitedIds);
    let both = 0;
    let friendOnly = 0;
    let youOnly = 0;

    for (const id of friendSet) {
      if (youSet.has(id)) both += 1;
      else friendOnly += 1;
    }
    for (const id of youSet) {
      if (!friendSet.has(id)) youOnly += 1;
    }
    return { both, friendOnly, youOnly };
  }, [compareFriend, visitedIds]);

  const activeFilterCount =
    (activeFilter !== 'All' ? 1 : 0) +
    (mediaFilter !== 'All' ? 1 : 0) +
    (eraFilter !== 'All Eras' ? 1 : 0) +
    (passportFilter !== 'all' ? 1 : 0);

  const displayXp = user ? (profile?.xp ?? passport.xp) : passport.xp + guestDailyXp;

  const appShell = (
    <main className="relative w-screen h-screen overflow-hidden bg-zinc-950">
      {/* Full-Screen Interactive Globe Map */}
      <GlobeMap
        hasApiKey={hasApiKey}
        locations={filteredLocations}
        selectedLocation={selectedLocation}
        onSelectLocation={handleSelectLocation}
        onSelectCoLocated={handleSelectCoLocated}
        onMapInteract={handleMapTouchCollapse}
        mapStyle={mapStyle}
        flyToRequest={flyToRequest}
        panToCoordsRequest={panToCoordsRequest}
        resetNonce={resetNonce}
        zoomDeltaRequest={zoomDeltaRequest}
        isPickingOnMap={isPickingOnMap}
        pickedCoords={pickedCoords}
        onPickCoords={(coords) => handleCoordsPicked(coords, false)}
        visitedIds={visitedIds}
        gpsVerifiedIds={gpsVerifiedIds}
        bucketListIds={bucketListIds}
        compareFriendVisitedIds={compareFriend ? compareFriend.visitedIds : null}
        userLocation={userLocation}
        activeTour={activeTour}
        scoutRoute={scoutRoute}
      />

      {/* Unified 4-Corner Non-Overlapping HUD */}
      <MapHUD
        searchQuery={searchQuery}
        onSearchQueryChange={handleSearchQueryChange}
        searchSuggestions={searchSuggestions}
        allLocations={allLocations}
        onSelectLocation={handleSelectLocation}
        onSelectSpot={handleOpenSpotFromCard}
        onSearchGlobalDatabase={handleSearchGlobalDatabase}
        activeFilterCount={activeFilterCount}
        hasActiveCollection={Boolean(activeCollectionId)}
        onOpenFilters={() => setIsFiltersOpen(true)}
        onOpenCollections={() => setIsCollectionsOpen(true)}
        onOpenCallsheet={() => {
          markWelcomeSeen();
          setIsCallsheetOpen(true);
        }}
        scoutRoute={scoutRoute}
        hasSavedScoutTrip={hasSavedScoutTrip}
        onClearScoutRoute={() => setScoutRoute(null)}
        user={user}
        profile={profile}
        displayXp={displayXp}
        pendingFriendRequestsCount={pendingFriendRequestsCount}
        onSignInWithGoogle={() => void signInWithGoogle()}
        onOpenPassport={() => setIsPassportOpen(true)}
        onOpenFriends={() => setIsFriendsOpen(true)}
        onOpenLeaderboard={() => setIsLeaderboardOpen(true)}
        onOpenGame={() => setIsGameOpen(true)}
        isDailyCompletedToday={Boolean(dailyAttempt)}
        activeTour={activeTour}
        selectedLocationId={selectedLocation?.id ?? null}
        isDrawerOpen={Boolean(selectedLocation) || Boolean(coLocatedGroup)}
        onExitTour={() => setActiveTour(null)}
        compareFriend={compareFriend}
        compareCounts={compareCounts}
        onExitCompare={() => setCompareFriend(null)}
        mapStyle={mapStyle}
        onToggleMapStyle={handleToggleMapStyle}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onResetGlobe={handleResetGlobe}
        topTourCities={topTourCities}
        onStartCityTour={(city) => handleStartCityTour(city)}
        onNearMe={handleNearMe}
        isLocatingUser={isLocatingUser}
        onSurpriseMe={handleSurpriseMe}
        onOpenAddLocation={() => {
          setAddModalPrefill(null);
          setIsAddModalOpen(true);
          setIsPickingOnMap(false);
        }}
        onOpenAddWithPrefill={handleOpenAddWithPrefill}
        onOpenPrivacy={handleOpenPrivacy}
        hideBottomRailOnMobile={
          Boolean(selectedLocation) ||
          Boolean(coLocatedGroup) ||
          isPickingOnMap ||
          isNearMeOpen
        }
      />

      {/* Celebratory Stamp / XP Toast */}
      <CelebrationToast notice={celebration} />

      {/* Auth Error Toast */}
      {authError && (
        <div className="fixed top-20 right-4 z-50 max-w-xs bg-zinc-950/95 backdrop-blur-xl text-white text-xs p-3.5 rounded-2xl shadow-2xl border border-amber-400/40 flex items-start gap-2 pointer-events-auto">
          <span className="flex-1 leading-relaxed">{authError}</span>
          <button
            type="button"
            onClick={clearAuthError}
            className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Discovery Filter Modal/Sheet */}
      <FilterSheet
        isOpen={isFiltersOpen}
        onClose={() => setIsFiltersOpen(false)}
        activeFilter={activeFilter}
        onSelectFilter={setActiveFilter}
        mediaFilter={mediaFilter}
        onSelectMediaFilter={setMediaFilter}
        eraFilter={eraFilter}
        onSelectEraFilter={setEraFilter}
        passportFilter={passportFilter}
        onSelectPassportFilter={setPassportFilter}
        onResetAll={handleResetAllFilters}
        totalCount={filteredLocations.length}
      />

      {/* Curated Collections Drawer */}
      <CollectionsDrawer
        isOpen={isCollectionsOpen}
        onClose={() => setIsCollectionsOpen(false)}
        allLocations={allLocations}
        activeCollectionId={activeCollectionId}
        onSelectCollection={handleSelectCollection}
      />

      {/* Daily Challenge / Location Scout Game */}
      <GameModal
        isOpen={isGameOpen}
        onClose={() => setIsGameOpen(false)}
        allLocations={allLocations}
        dailyAttempt={dailyAttempt}
        onDailyAttemptCompleted={handleDailyAttemptCompleted}
        onFlyToLocation={handleSelectLocation}
      />

      {/* Nearest Filming Spots Sheet */}
      <NearMeSheet
        isOpen={isNearMeOpen}
        isLocating={isLocatingUser}
        error={nearMeError}
        nearbySpots={nearbySpots}
        onClose={() => setIsNearMeOpen(false)}
        onSelectLocation={handleSelectLocation}
      />

      {/* Collector's Film Passport & Friends Drawer */}
      <PassportDrawer
        isOpen={isPassportOpen}
        onClose={() => setIsPassportOpen(false)}
        allLocations={allLocations}
        entries={passport.entries}
        badges={passport.badges}
        xp={displayXp}
        passportFilter={passportFilter}
        onChangePassportFilter={setPassportFilter}
        onToggleVisited={handleToggleVisited}
        onToggleBucketList={handleToggleBucketList}
        onSelectLocation={handleOpenSpotFromCard}
        onCompareFriend={(data) => setCompareFriend(data)}
        onOpenProfile={handleOpenProfile}
        onOpenAdminConsole={handleOpenAdminConsole}
        onCommunityPinHidden={(locId) => removeCommunityLocation(locId)}
        onFriendRequestsCountChange={setPendingFriendRequestsCount}
        onOpenPrivacy={handleOpenPrivacy}
      />

      {/* Dedicated Instant Friends Drawer */}
      <FriendsDrawer
        isOpen={isFriendsOpen}
        onClose={() => setIsFriendsOpen(false)}
        onOpenProfile={handleOpenProfile}
        onCompareFriend={(data) => setCompareFriend(data)}
        onFriendRequestsCountChange={setPendingFriendRequestsCount}
        onOpenPrivacy={handleOpenPrivacy}
      />

      {/* 3-Tab Leaderboard Modal */}
      <LeaderboardModal
        isOpen={isLeaderboardOpen}
        onClose={() => setIsLeaderboardOpen(false)}
        localXp={displayXp}
        onOpenProfile={handleOpenProfile}
        onOpenPrivacy={handleOpenPrivacy}
      />

      {/* Non-dismissible @username + Avatar Onboarding Modal */}
      <UsernameOnboardingModal onCompleted={handleOnboardingCompleted} />

      {/* Co-Located Multi-Location Picker (Overlap / Stacked Pins) */}
      <CoLocatedSheet
        locations={coLocatedGroup}
        mobileSheetState={mobileSheetState}
        onMobileSheetStateChange={setMobileSheetState}
        entries={passport.entries}
        onSelectLocation={handleSelectFromCoLocated}
        onClose={handleCloseCoLocated}
      />

      {/* Atlas Scout Travel Concierge Drawer */}
      <AtlasScoutDrawer
        isOpen={isCallsheetOpen}
        onClose={() => setIsCallsheetOpen(false)}
        allLocations={allLocations}
        entries={passport.entries}
        userLocation={userLocation}
        onUpdateUserLocation={(coords) => setUserLocation(coords)}
        onSelectSpotById={handleSelectSpotFromCallsheet}
        activeRouteStopIds={
          scoutRoute ? scoutRoute.orderedStops.map((s) => s.location_id) : null
        }
        onShowRouteOnMap={(plan) => setScoutRoute(plan)}
        onHasSavedTripChange={setHasSavedScoutTrip}
      />

      {/* Responsive Pin Detail Drawer */}
      <DetailDrawer
        location={selectedLocation}
        mobileSheetState={mobileSheetState}
        onMobileSheetStateChange={setMobileSheetState}
        siblingLocations={siblingLocations}
        cityLocationCount={cityLocationCount}
        hasApiKey={hasApiKey}
        googleMapsApiKey={googleMapsApiKey}
        passportEntry={selectedLocation ? passport.entries[selectedLocation.id] : undefined}
        onToggleVisited={handleToggleVisited}
        onToggleBucketList={handleToggleBucketList}
        onGpsVerifyLocation={handleGpsVerifyLocation}
        onSaveRecreatedShot={handleSaveRecreatedShot}
        onStartCityTour={(city, stop) => handleStartCityTour(city, stop)}
        onStartTitleTour={(title, stop) => handleStartTitleTour(title, stop)}
        onClose={handleCloseDrawer}
        onSelectLocation={handleSelectLocation}
        coLocatedCount={returnToClusterGroup?.length}
        onBackToCoLocated={
          returnToClusterGroup && returnToClusterGroup.length >= 2
            ? handleBackToCoLocated
            : undefined
        }
        onOpenProfile={handleOpenProfile}
        onHideCommunityLocation={handleHideCommunityLocation}
        onDeleteCommunityLocation={handleDeleteCommunityLocation}
        onSceneVerified={handleSceneVerified}
        onNotify={(title, subtitle) => triggerCelebration(title, subtitle ?? '')}
      />

      {/* First-10-Seconds Guest Welcome Toast */}
      <WelcomeToast
        visible={
          !isAuthLoading &&
          !user &&
          !welcomeDismissed &&
          !landedOnDeepLink &&
          !selectedLocation &&
          !isPrivacyOpen &&
          !profileRouteUsername &&
          !isGameOpen &&
          !isPassportOpen &&
          !isFriendsOpen &&
          !isAddModalOpen &&
          !isFiltersOpen &&
          !isCollectionsOpen &&
          !isLeaderboardOpen &&
          !isNearMeOpen
        }
        onTryDailyChallenge={() => {
          markWelcomeSeen();
          setIsGameOpen(true);
        }}
        onExploreGta6={() => {
          markWelcomeSeen();
          const gta6Col = CURATED_COLLECTIONS.find((c) => c.id === 'gta6-leonida') ?? null;
          handleSelectCollection(gta6Col);
        }}
        onDismiss={markWelcomeSeen}
      />

      {/* Shareable Public Explorer Profile Page (/u/:username) */}
      <UserProfilePage
        username={profileRouteUsername}
        allLocations={allLocations}
        googleMapsApiKey={googleMapsApiKey}
        onClose={handleCloseProfile}
        onSelectLocation={handleOpenSpotFromCard}
        onCompareFriend={(data) => setCompareFriend(data)}
        onFriendshipsChanged={() => void refreshPendingFriendRequests()}
      />

      {/* Public "+ Add Filming Location" Modal */}
      <AddLocationModal
        isOpen={isAddModalOpen}
        initialPrefill={addModalPrefill}
        isPickingOnMap={isPickingOnMap}
        pickedCoords={pickedCoords}
        hasGoogleMapsKey={hasApiKey}
        onTogglePickOnMap={setIsPickingOnMap}
        onCoordsPicked={handleCoordsPicked}
        onClose={() => {
          setIsAddModalOpen(false);
          setAddModalPrefill(null);
          setIsPickingOnMap(false);
        }}
        onLocationSubmitted={handleLocationSubmitted}
        onOpenPrivacy={handleOpenPrivacy}
      />

      {/* Public Privacy Policy Page (/privacy) */}
      <PrivacyPage isOpen={isPrivacyOpen} onClose={handleClosePrivacy} />

      {!hasApiKey &&
        !isPrivacyOpen &&
        !profileRouteUsername &&
        !isAddModalOpen &&
        !isPassportOpen &&
        !isFriendsOpen &&
        !isNearMeOpen &&
        !isLeaderboardOpen &&
        !isGameOpen &&
        !isCollectionsOpen && <SetupBanner />}
    </main>
  );

  if (isAdminRoute) {
    return (
      <AdminErrorBoundary onBackToMap={handleCloseAdminConsole}>
        <Suspense
          fallback={
            <div className="fixed inset-0 h-dvh w-full bg-zinc-950 text-zinc-100 flex flex-col items-center justify-center p-6">
              <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-white/10 flex items-center justify-center shadow-xl">
                <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
              </div>
              <p className="mt-4 text-sm font-semibold text-zinc-300">
                Loading Admin Console...
              </p>
            </div>
          }
        >
          <AdminConsolePage
            allLocations={allLocations}
            onBackToMap={handleCloseAdminConsole}
            onInspectPin={handleOpenSpotFromCard}
            onCommunityPinHidden={(locId) => removeCommunityLocation(locId)}
            onCommunityPinRestored={(loc) => addCommunityLocation(loc)}
          />
        </Suspense>
      </AdminErrorBoundary>
    );
  }

  if (!hasApiKey) {
    return appShell;
  }

  return <APIProvider apiKey={googleMapsApiKey}>{appShell}</APIProvider>;
}

export default App;
