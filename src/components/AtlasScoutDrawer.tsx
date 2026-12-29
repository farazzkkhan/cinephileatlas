import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bus,
  Check,
  CheckCircle2,
  ExternalLink,
  Footprints,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  RotateCcw,
  Route,
  Send,
  Sparkles,
  TrainFront,
  X,
} from 'lucide-react';
import {
  clearPersistedAtlasScoutState,
  loadPersistedAtlasScoutState,
  requestScoutRoutePlan,
  resolveOriginCandidate,
  savePersistedAtlasScoutState,
  sendScoutChat,
  type PersistedAtlasScoutState,
  type ScoutChatMessage,
  type ScoutOrigin,
  type ScoutRoutePlan,
  type ScoutSelectableLocation,
} from '../services/scoutChatService';
import type { FilmingLocation } from '../types/location';
import type { PassportEntry } from '../utils/gamification';
import { getMediaPinStyle } from '../utils/mediaPinStyle';
import { AtlasScoutLogo } from './AtlasScoutLogo';
import { MediaPoster } from './MediaPoster';

interface AtlasScoutDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  allLocations: FilmingLocation[];
  entries: Record<string, PassportEntry>;
  userLocation: { lat: number; lng: number } | null;
  onUpdateUserLocation: (coords: { lat: number; lng: number }) => void;
  onSelectSpotById: (locationId: string) => void;
  activeRouteStopIds: string[] | null;
  onShowRouteOnMap: (plan: ScoutRoutePlan | null) => void;
  onHasSavedTripChange?: (hasSavedTrip: boolean) => void;
}

const OPENING_PROMPTS = [
  "I'm in Paris today — show movies shot here",
  'Tokyo anime & film spots I can walk',
  'London spy & sci-fi filming route',
];

const MAX_STOPS = 8;

const WELCOME_MESSAGE: ScoutChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content:
    "Hi! I'm Atlas Scout — ask for any city, title, or vibe to browse verified Shot Here locations, then pick up to 8 stops to build an optimized walking & transit itinerary.",
};

function buildPoolFromMessages(
  msgs: ScoutChatMessage[]
): Record<string, ScoutSelectableLocation> {
  const pool: Record<string, ScoutSelectableLocation> = {};
  for (const m of msgs) {
    if (m.selectableLocations) {
      for (const loc of m.selectableLocations) {
        pool[loc.location_id] = loc;
      }
    }
    if (m.routePlan?.orderedStops) {
      for (const stop of m.routePlan.orderedStops) {
        pool[stop.location_id] = stop;
      }
    }
  }
  return pool;
}

export const AtlasScoutDrawer = memo(function AtlasScoutDrawer({
  isOpen,
  onClose,
  allLocations,
  entries,
  userLocation,
  onUpdateUserLocation,
  onSelectSpotById,
  activeRouteStopIds,
  onShowRouteOnMap,
  onHasSavedTripChange,
}: AtlasScoutDrawerProps) {
  const initialPersisted = useMemo(() => loadPersistedAtlasScoutState(), []);

  const [messages, setMessages] = useState<ScoutChatMessage[]>(() =>
    initialPersisted && initialPersisted.messages.length > 0
      ? initialPersisted.messages
      : [WELCOME_MESSAGE]
  );
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>(
    () => initialPersisted?.selectedLocationIds ?? []
  );
  const [selectablePool, setSelectablePool] = useState<
    Record<string, ScoutSelectableLocation>
  >(() =>
    initialPersisted ? buildPoolFromMessages(initialPersisted.messages) : {}
  );

  const [originInput, setOriginInput] = useState(
    () => initialPersisted?.originInput ?? initialPersisted?.origin?.label ?? ''
  );
  const [gpsOrigin, setGpsOrigin] = useState<ScoutOrigin | null>(
    () => initialPersisted?.origin ?? null
  );
  const [activeRoute, setActiveRoute] = useState<ScoutRoutePlan | null>(
    () => initialPersisted?.activeRoute ?? null
  );
  const [completedStopIds, setCompletedStopIds] = useState<string[]>(
    () => initialPersisted?.completedStopIds ?? []
  );

  const [isLocatingOrigin, setIsLocatingOrigin] = useState(false);
  const [originNote, setOriginNote] = useState<string | null>(null);
  const [isPlanningRoute, setIsPlanningRoute] = useState(false);
  const [limitNotice, setLimitNotice] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const locationMap = useMemo(
    () => new Map(allLocations.map((l) => [l.id, l])),
    [allLocations]
  );

  const snapshotRef = useRef<PersistedAtlasScoutState>({
    version: 1,
    messages,
    selectedLocationIds: selectedIds,
    origin: gpsOrigin,
    originInput,
    activeRoute,
    completedStopIds,
    drawerWasOpen: isOpen,
    lastActiveAt: initialPersisted?.lastActiveAt ?? Date.now(),
  });

  const flushPersist = useCallback(
    (overrides?: Partial<PersistedAtlasScoutState>) => {
      const next: PersistedAtlasScoutState = {
        ...snapshotRef.current,
        ...overrides,
        version: 1,
        lastActiveAt: Date.now(),
      };
      snapshotRef.current = next;

      const hasTrip =
        Boolean(next.activeRoute) ||
        next.messages.length > 1 ||
        next.selectedLocationIds.length > 0;
      onHasSavedTripChange?.(hasTrip);

      if (hasTrip) {
        savePersistedAtlasScoutState(next);
      } else {
        clearPersistedAtlasScoutState();
      }
    },
    [onHasSavedTripChange]
  );

  // Keep snapshot synced & persist synchronously on state updates
  useEffect(() => {
    const hasTrip =
      Boolean(activeRoute) || messages.length > 1 || selectedIds.length > 0;

    const prevLastActive = snapshotRef.current.lastActiveAt;
    const nextState: PersistedAtlasScoutState = {
      version: 1,
      messages,
      selectedLocationIds: selectedIds,
      origin: gpsOrigin,
      originInput,
      activeRoute,
      completedStopIds,
      drawerWasOpen: isOpen,
      // Only bump activity timestamp when user actually has or interacts with a trip
      lastActiveAt: isOpen ? Date.now() : prevLastActive,
    };
    snapshotRef.current = nextState;
    onHasSavedTripChange?.(hasTrip);

    if (hasTrip) {
      savePersistedAtlasScoutState(nextState);
    }
  }, [
    messages,
    selectedIds,
    gpsOrigin,
    originInput,
    activeRoute,
    completedStopIds,
    isOpen,
    onHasSavedTripChange,
  ]);

  // Flush synchronously before mobile Safari/Chrome tab suspension or external navigation
  useEffect(() => {
    const handleVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden') {
        const s = snapshotRef.current;
        if (s.activeRoute || s.messages.length > 1 || s.selectedLocationIds.length > 0) {
          savePersistedAtlasScoutState({ ...s, lastActiveAt: Date.now() });
        }
      }
    };
    const handlePageHide = () => {
      const s = snapshotRef.current;
      if (s.activeRoute || s.messages.length > 1 || s.selectedLocationIds.length > 0) {
        savePersistedAtlasScoutState({ ...s, lastActiveAt: Date.now() });
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrHide);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrHide);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, []);

  // Scroll smoothly to latest message / route card when opened or updated
  useEffect(() => {
    if (!isOpen || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [isOpen, messages.length, isSending, isPlanningRoute]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleToggleSelect = (loc: ScoutSelectableLocation) => {
    setLimitNotice(null);
    setSelectablePool((prev) => ({ ...prev, [loc.location_id]: loc }));
    setSelectedIds((prev) => {
      const next = prev.includes(loc.location_id)
        ? prev.filter((id) => id !== loc.location_id)
        : prev.length >= MAX_STOPS
          ? prev
          : [...prev, loc.location_id];
      if (!prev.includes(loc.location_id) && prev.length >= MAX_STOPS) {
        setLimitNotice(`Up to ${MAX_STOPS} stops per Atlas Scout route.`);
      } else {
        flushPersist({ selectedLocationIds: next, drawerWasOpen: true });
      }
      return next;
    });
  };

  const handleUseCurrentLocation = () => {
    setOriginNote(null);
    if (userLocation) {
      const origin: ScoutOrigin = {
        label: 'My Current Location',
        lat: userLocation.lat,
        lng: userLocation.lng,
      };
      setGpsOrigin(origin);
      setOriginInput('My Current Location');
      flushPersist({
        origin,
        originInput: 'My Current Location',
        drawerWasOpen: true,
      });
      return;
    }

    if (!navigator.geolocation) {
      setOriginNote('GPS unavailable here — type a landmark or leave blank for city center.');
      return;
    }

    setIsLocatingOrigin(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        onUpdateUserLocation(coords);
        const origin: ScoutOrigin = {
          label: 'My Current Location',
          lat: coords.lat,
          lng: coords.lng,
        };
        setGpsOrigin(origin);
        setOriginInput('My Current Location');
        flushPersist({
          origin,
          originInput: 'My Current Location',
          drawerWasOpen: true,
        });
        setIsLocatingOrigin(false);
      },
      () => {
        setIsLocatingOrigin(false);
        setOriginNote('Location permission denied — type a starting landmark or leave blank.');
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  };

  const handleSendPrompt = async (promptText?: string) => {
    const raw = (promptText ?? inputText).trim();
    if (!raw || isSending) return;

    const userMsg: ScoutChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: raw,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    flushPersist({ messages: nextHistory, drawerWasOpen: true });
    if (!promptText) setInputText('');
    setIsSending(true);
    setLimitNotice(null);

    try {
      const apiMessages = nextHistory
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await sendScoutChat(apiMessages, allLocations, userLocation);

      if (res.selectableLocations.length > 0) {
        setSelectablePool((prev) => {
          const next = { ...prev };
          for (const item of res.selectableLocations) {
            next[item.location_id] = item;
          }
          return next;
        });
      }

      const contentText = res.rateLimitedMessage
        ? `${res.rateLimitedMessage}\n\n${res.reply}`
        : res.reply;

      const assistantMsg: ScoutChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: contentText,
        selectableLocations: res.selectableLocations,
        isOfflineFallback: res.isOfflineFallback,
      };
      setMessages((prev) => {
        const updated = [...prev, assistantMsg];
        flushPersist({ messages: updated, drawerWasOpen: true });
        return updated;
      });
    } finally {
      setIsSending(false);
    }
  };

  const handlePlanRoute = async () => {
    if (selectedIds.length === 0 || isPlanningRoute) return;

    const resolvedStops: FilmingLocation[] = [];
    for (const id of selectedIds) {
      const found = locationMap.get(id);
      if (found) {
        resolvedStops.push(found);
      } else if (selectablePool[id]) {
        const s = selectablePool[id];
        resolvedStops.push({
          id: s.location_id,
          movieTitle: s.title,
          releaseYear: s.releaseYear,
          mediaType: s.mediaType,
          genres: [],
          realSpot: s.realSpot,
          realCity: s.city,
          realCountry: s.country,
          continent: '',
          movieSetting: s.movieSetting,
          shotDiffersFromSet: s.shotDiffersFromSet,
          lat: s.lat,
          lng: s.lng,
          sceneNote: s.sceneNote,
          posterAccent: getMediaPinStyle(s.mediaType).fill,
          tmdbPosterUrl: s.posterUrl ?? null,
        });
      }
    }

    if (resolvedStops.length === 0) return;

    setIsPlanningRoute(true);
    try {
      const origin = resolveOriginCandidate(originInput, gpsOrigin, resolvedStops);
      const plan = await requestScoutRoutePlan(origin, resolvedStops);

      const routeMsg: ScoutChatMessage = {
        id: `route-${Date.now()}`,
        role: 'assistant',
        content: plan.openingTip,
        routePlan: plan,
        isOfflineFallback: plan.isOfflineEstimate,
      };
      setActiveRoute(plan);
      setCompletedStopIds([]);
      setMessages((prev) => {
        const updated = [...prev, routeMsg];
        flushPersist({
          messages: updated,
          origin,
          activeRoute: plan,
          completedStopIds: [],
          drawerWasOpen: true,
        });
        return updated;
      });
    } finally {
      setIsPlanningRoute(false);
    }
  };

  const handleMarkStopStartedAndFlush = (stopId: string, plan: ScoutRoutePlan) => {
    const nextCompleted = completedStopIds.includes(stopId)
      ? completedStopIds
      : [...completedStopIds, stopId];
    setCompletedStopIds(nextCompleted);
    setActiveRoute(plan);
    flushPersist({
      activeRoute: plan,
      completedStopIds: nextCompleted,
      drawerWasOpen: true,
    });
  };

  const handleFlushBeforeExternalMaps = (plan: ScoutRoutePlan) => {
    setActiveRoute(plan);
    flushPersist({
      activeRoute: plan,
      drawerWasOpen: true,
    });
  };

  const handleToggleCompletedManual = (stopId: string) => {
    const nextCompleted = completedStopIds.includes(stopId)
      ? completedStopIds.filter((id) => id !== stopId)
      : [...completedStopIds, stopId];
    setCompletedStopIds(nextCompleted);
    flushPersist({
      completedStopIds: nextCompleted,
      drawerWasOpen: true,
    });
  };

  const handleResetChat = () => {
    setMessages([WELCOME_MESSAGE]);
    setSelectedIds([]);
    setOriginInput('');
    setGpsOrigin(null);
    setActiveRoute(null);
    setCompletedStopIds([]);
    setLimitNotice(null);
    setOriginNote(null);
    onShowRouteOnMap(null);
    onHasSavedTripChange?.(false);
    clearPersistedAtlasScoutState();
    snapshotRef.current = {
      version: 1,
      messages: [WELCOME_MESSAGE],
      selectedLocationIds: [],
      origin: null,
      originInput: '',
      activeRoute: null,
      completedStopIds: [],
      drawerWasOpen: true,
      lastActiveAt: Date.now(),
    };
  };

  const isPlanDisplayedOnMap = (plan: ScoutRoutePlan) => {
    if (!activeRouteStopIds || activeRouteStopIds.length !== plan.orderedStops.length) {
      return false;
    }
    return plan.orderedStops.every((s, idx) => s.location_id === activeRouteStopIds[idx]);
  };

  return (
    <aside
      aria-label="Atlas Scout Concierge"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      className="fixed inset-0 md:inset-auto md:top-4 md:right-4 md:bottom-4 md:w-[440px] h-[100dvh] md:h-auto z-50 bg-zinc-950/94 backdrop-blur-2xl text-zinc-100 md:rounded-3xl border-0 md:border md:border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden pointer-events-auto"
    >
      {/* Header */}
      <header className="shrink-0 h-14 px-4 border-b border-white/10 flex items-center justify-between gap-2 bg-zinc-950/80">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-500/25 to-rose-600/30 border border-amber-400/35 flex items-center justify-center shrink-0">
            <AtlasScoutLogo size={20} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-bold text-white truncate">Atlas Scout</h2>
              <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/30 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                Bot
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 truncate">
              Verified filming spots &amp; route planner
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleResetChat}
            title="Start a fresh trip chat"
            aria-label="New Chat"
            className="h-8 px-2.5 rounded-full bg-white/8 hover:bg-white/15 border border-white/12 text-zinc-200 hover:text-white inline-flex items-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>New Chat</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Atlas Scout"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-zinc-200 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Scrollable Chat Thread */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain atlas-scroll px-3.5 py-3 space-y-3.5"
      >
        {/* Opening Prompt Chips */}
        {messages.length === 1 && (
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 px-1">
              Quick Starters
            </div>
            <div className="flex flex-wrap gap-1.5">
              {OPENING_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void handleSendPrompt(prompt)}
                  className="text-left px-3 py-2 rounded-2xl bg-zinc-900/80 hover:bg-zinc-800 border border-white/12 hover:border-amber-400/40 text-xs font-medium text-zinc-200 transition-colors cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => {
          const firstUnstartedIdx = msg.routePlan
            ? msg.routePlan.orderedStops.findIndex(
                (s) => !completedStopIds.includes(s.location_id)
              )
            : -1;

          return (
            <div
              key={msg.id}
              className={`flex flex-col gap-2 ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              {/* Message Bubble */}
              <div
                className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed break-words ${
                  msg.role === 'user'
                    ? 'bg-rose-600 text-white rounded-br-md shadow-md'
                    : 'bg-zinc-900/90 border border-white/10 text-zinc-100 rounded-bl-md'
                }`}
              >
                {msg.isOfflineFallback && msg.role === 'assistant' && !msg.routePlan && (
                  <div className="mb-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-[10px] font-semibold text-amber-300">
                    <Sparkles className="w-3 h-3" />
                    <span>Local Atlas Mode</span>
                  </div>
                )}
                <p className="whitespace-pre-line">{msg.content}</p>
              </div>

              {/* Selectable Locations List */}
              {msg.selectableLocations && msg.selectableLocations.length > 0 && (
                <div className="w-full space-y-1.5 pt-0.5">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Shot Here Matches ({msg.selectableLocations.length})
                    </span>
                    <span className="text-[11px] font-mono text-zinc-400">
                      Tap to check stops
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-[320px] overflow-y-auto overflow-x-hidden atlas-scroll pr-0.5">
                    {msg.selectableLocations.map((loc) => {
                      const style = getMediaPinStyle(loc.mediaType);
                      const isChecked = selectedIds.includes(loc.location_id);
                      const isVisited = Boolean(entries[loc.location_id]?.isVisited);

                      return (
                        <div
                          key={loc.location_id}
                          className={`flex items-center gap-2.5 p-2 rounded-2xl border transition-all ${
                            isChecked
                              ? 'bg-amber-500/15 border-amber-400/50'
                              : 'bg-zinc-900/75 border-white/10 hover:border-white/20'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleSelect(loc)}
                            aria-label={
                              isChecked
                                ? `Unselect ${loc.title}`
                                : `Select ${loc.title}`
                            }
                            className={`w-6 h-6 rounded-lg shrink-0 flex items-center justify-center border transition-colors cursor-pointer ${
                              isChecked
                                ? 'bg-amber-500 border-amber-400 text-zinc-950'
                                : 'bg-zinc-950/80 border-white/20 text-transparent hover:border-amber-400/60'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleSelect(loc)}
                            className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <div className="w-10 shrink-0">
                              <MediaPoster
                                title={loc.title}
                                mediaType={loc.mediaType}
                                releaseYear={loc.releaseYear}
                                posterUrl={loc.posterUrl}
                                variant="poster-fluid"
                              />
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: style.fill }}
                                />
                                <span className="text-xs font-bold text-white truncate">
                                  {loc.title}
                                </span>
                                {loc.releaseYear ? (
                                  <span className="text-[11px] font-mono text-zinc-400 shrink-0">
                                    ({loc.releaseYear})
                                  </span>
                                ) : null}
                              </div>

                              <div className="mt-0.5 text-[11px] text-zinc-300 truncate">
                                {loc.realSpot}
                                {loc.city &&
                                loc.realSpot.toLowerCase() !== loc.city.toLowerCase()
                                  ? `, ${loc.city}`
                                  : ''}
                              </div>

                              <div className="mt-0.5 flex items-center gap-1.5 min-w-0">
                                <span className="text-[10px] text-zinc-400 truncate">
                                  {loc.sceneNote}
                                </span>
                                {isVisited && (
                                  <span className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[9px] font-semibold">
                                    <CheckCircle2 className="w-2.5 h-2.5" />
                                    <span>Visited</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => onSelectSpotById(loc.location_id)}
                            title={`Inspect ${loc.title} on map`}
                            aria-label={`Inspect ${loc.title} on map`}
                            className="shrink-0 w-7 h-7 rounded-full bg-white/5 hover:bg-white/15 text-zinc-300 flex items-center justify-center cursor-pointer"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Rich Route Timeline Card */}
              {msg.routePlan && (
                <div className="w-full rounded-2xl bg-zinc-900/95 border border-amber-400/30 p-3 space-y-3 shadow-xl">
                  {/* Summary Header */}
                  <div className="flex items-start justify-between gap-2 pb-2 border-b border-white/10">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                        <Route className="w-3.5 h-3.5 shrink-0" />
                        <span>Atlas Scout Route</span>
                      </div>
                      <div className="mt-0.5 text-xs font-mono text-zinc-300">
                        {msg.routePlan.orderedStops.length} stops ·{' '}
                        {msg.routePlan.totalDistanceKm.toFixed(1)} km · ~
                        {msg.routePlan.totalDurationMinutes} min
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        onShowRouteOnMap(
                          isPlanDisplayedOnMap(msg.routePlan!)
                            ? null
                            : msg.routePlan!
                        )
                      }
                      className={`shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border inline-flex items-center gap-1 transition-colors cursor-pointer ${
                        isPlanDisplayedOnMap(msg.routePlan)
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30'
                          : 'bg-white/10 border-white/15 text-white hover:bg-white/15'
                      }`}
                    >
                      <Navigation className="w-3 h-3" />
                      <span>
                        {isPlanDisplayedOnMap(msg.routePlan)
                          ? 'Clear Route'
                          : 'Show Route on Map'}
                      </span>
                    </button>
                  </div>

                  {/* Origin Node */}
                  <div className="flex items-center gap-2 text-xs">
                    <span className="w-6 h-6 rounded-full bg-zinc-800 border border-white/25 text-zinc-200 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                      S
                    </span>
                    <span className="font-semibold text-zinc-200 truncate">
                      Start: {msg.routePlan.origin.label}
                    </span>
                  </div>

                  {/* Ordered Legs & Stops */}
                  <div className="space-y-2">
                    {msg.routePlan.legs.map((leg, idx) => {
                      const stop = msg.routePlan!.orderedStops[idx];
                      const style = getMediaPinStyle(stop.mediaType);
                      const isVisited = Boolean(entries[stop.location_id]?.isVisited);
                      const isStarted = completedStopIds.includes(stop.location_id);
                      const isNextUp =
                        completedStopIds.length > 0 && idx === firstUnstartedIdx;

                      return (
                        <div key={`${stop.location_id}-${leg.index}`} className="space-y-1.5">
                          {/* Connector Leg */}
                          <div className="ml-3 pl-3.5 py-1.5 border-l-2 border-dashed border-amber-400/35 flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-950 border border-white/12 text-[10px] font-semibold text-zinc-200">
                                  {leg.mode === 'walk' ? (
                                    <Footprints className="w-3 h-3 text-emerald-400" />
                                  ) : leg.mode === 'rail' ? (
                                    <TrainFront className="w-3 h-3 text-blue-400" />
                                  ) : (
                                    <Bus className="w-3 h-3 text-amber-300" />
                                  )}
                                  <span>{leg.modeLabel}</span>
                                  {leg.lineBadge ? (
                                    <span className="px-1 rounded bg-blue-500/25 text-blue-200 font-mono">
                                      {leg.lineBadge}
                                    </span>
                                  ) : null}
                                </span>

                                <span className="text-[11px] font-mono text-zinc-400">
                                  {leg.estimatedKm.toFixed(1)} km · ~{leg.durationMinutes}m
                                </span>

                                {leg.isEstimate && (
                                  <span className="text-[9px] uppercase tracking-wide px-1 py-0.5 rounded bg-white/5 text-zinc-400">
                                    Est.
                                  </span>
                                )}
                              </div>

                              {leg.transitStepsSummary && (
                                <p className="text-[10px] text-zinc-400 truncate">
                                  {leg.transitStepsSummary}
                                </p>
                              )}
                            </div>

                            <a
                              href={leg.googleMapsTransitUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() =>
                                handleMarkStopStartedAndFlush(
                                  stop.location_id,
                                  msg.routePlan!
                                )
                              }
                              className={`shrink-0 px-2.5 py-1.5 rounded-xl text-white text-[10px] font-bold inline-flex items-center gap-1 transition-colors ${
                                isStarted
                                  ? 'bg-emerald-700/90 hover:bg-emerald-600'
                                  : 'bg-blue-600/90 hover:bg-blue-500'
                              }`}
                            >
                              <span>{isStarted ? 'Started ✓' : 'Open in Maps'}</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </div>

                          {/* Numbered Movie Stop */}
                          <div
                            className={`flex items-center gap-2 p-2 rounded-xl border transition-colors ${
                              isNextUp
                                ? 'bg-amber-500/10 border-amber-400/45'
                                : isStarted
                                  ? 'bg-zinc-950/50 border-emerald-500/25 opacity-85'
                                  : 'bg-zinc-950/75 border-white/10 hover:border-white/25'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleCompletedManual(stop.location_id)}
                              title={
                                isStarted
                                  ? 'Mark stop as pending'
                                  : 'Mark stop as started'
                              }
                              aria-label={`Toggle Stop ${idx + 1} started state`}
                              style={{ backgroundColor: isStarted ? '#059669' : style.fill }}
                              className="w-6 h-6 rounded-full text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0 border border-white/30 cursor-pointer"
                            >
                              {isStarted ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : idx + 1}
                            </button>

                            <button
                              type="button"
                              onClick={() => onSelectSpotById(stop.location_id)}
                              className="min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-xs font-bold text-white truncate">
                                  {stop.title}
                                </span>
                                <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                                  ({stop.releaseYear})
                                </span>
                              </div>
                              <div className="text-[11px] text-zinc-400 truncate">
                                {stop.realSpot}
                              </div>
                            </button>

                            {isNextUp && (
                              <span className="shrink-0 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/35 text-amber-200 text-[9px] font-bold">
                                Next Up
                              </span>
                            )}

                            {isVisited && (
                              <span className="shrink-0 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[9px] font-semibold">
                                Visited
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Whole-Trip Walking Maps Link when under 6 km + Optional Transitous Attribution */}
                  {(msg.routePlan.googleMapsWalkingUrl || msg.routePlan.usedTransitous) && (
                    <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                      {msg.routePlan.googleMapsWalkingUrl && (
                        <a
                          href={msg.routePlan.googleMapsWalkingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleFlushBeforeExternalMaps(msg.routePlan!)}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Footprints className="w-3.5 h-3.5" />
                          <span>Walk Full Loop in Maps</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}

                      {msg.routePlan.usedTransitous && (
                        <span className="text-[10px] text-zinc-400">
                          Transit data © OpenStreetMap / Transitous
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {(isSending || isPlanningRoute) && (
          <div className="inline-flex items-center gap-2 px-3 py-2 rounded-2xl bg-zinc-900 border border-white/10 text-xs text-zinc-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
            <span>
              {isPlanningRoute
                ? 'Optimizing stop order & transit legs...'
                : 'Atlas Scout is checking the Atlas...'}
            </span>
          </div>
        )}
      </div>

      {/* Sticky Selected Stops Route Action Bar */}
      {selectedIds.length > 0 && (
        <div className="shrink-0 px-3.5 py-2.5 bg-zinc-900/95 border-t border-amber-400/25 space-y-2">
          {limitNotice && (
            <div className="text-[11px] text-amber-300 font-medium">{limitNotice}</div>
          )}

          {/* Inline Starting Point Input + One-Tap GPS */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={isLocatingOrigin}
              className="shrink-0 h-8 px-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-white/15 text-[11px] font-semibold text-blue-300 inline-flex items-center gap-1 cursor-pointer"
            >
              {isLocatingOrigin ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <LocateFixed className="w-3 h-3" />
              )}
              <span className="whitespace-nowrap">Use Current Location</span>
            </button>

            <input
              type="text"
              value={originInput}
              onChange={(e) => {
                const nextVal = e.target.value;
                setOriginInput(nextVal);
                if (gpsOrigin && nextVal !== gpsOrigin.label) {
                  setGpsOrigin(null);
                  flushPersist({ origin: null, originInput: nextVal, drawerWasOpen: true });
                } else {
                  flushPersist({ originInput: nextVal, drawerWasOpen: true });
                }
              }}
              placeholder="Start landmark (or auto center)"
              aria-label="Starting landmark or hotel"
              className="flex-1 min-w-0 h-8 px-2.5 rounded-xl bg-zinc-950/90 border border-white/15 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/50 select-text"
            />
          </div>

          {originNote && (
            <div className="text-[10px] text-amber-300/90">{originNote}</div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedIds([]);
                flushPersist({ selectedLocationIds: [], drawerWasOpen: true });
              }}
              className="h-9 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-300 cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => void handlePlanRoute()}
              disabled={isPlanningRoute}
              className="flex-1 h-9 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-rose-600 hover:brightness-110 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-lg cursor-pointer"
            >
              <Route className="w-3.5 h-3.5" />
              <span>Plan Route ({selectedIds.length}) →</span>
            </button>
          </div>
        </div>
      )}

      {/* Chat Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSendPrompt();
        }}
        className="shrink-0 p-3 border-t border-white/10 bg-zinc-950/95 flex items-center gap-2"
      >
        <input
          ref={inputRef}
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Ask for Miami GTA 6, Paris, anime spots..."
          aria-label="Ask Atlas Scout"
          className="flex-1 min-w-0 h-10 px-3.5 rounded-full bg-zinc-900 border border-white/15 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/50 select-text"
        />
        <button
          type="submit"
          disabled={isSending || !inputText.trim()}
          aria-label="Send message to Atlas Scout"
          className="shrink-0 w-10 h-10 rounded-full bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white flex items-center justify-center shadow-lg transition-colors cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </aside>
  );
});
