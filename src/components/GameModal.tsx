import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Crosshair,
  Flame,
  Gamepad2,
  Loader2,
  Lock,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  buildDailyChallengeSession,
  calculateBonusMapXp,
  DAILY_BONUS_MAX_XP,
  DAILY_MAX_TOTAL_XP,
  DAILY_MCQ_COUNT,
  DAILY_MCQ_XP,
  fetchTodayDailyAttempt,
  formatUtcCountdown,
  getMsUntilNextUtcMidnight,
  getTodayUtcDate,
  redactLocationNames,
  submitDailyAttempt,
  type DailyChallengeAttempt,
} from '../services/dailyChallengeService';
import type { FilmingLocation } from '../types/location';
import { formatDistance, haversineDistanceKm } from '../utils/geoUtils';
import { normalizeImageUrl } from '../services/posterService';
import { Cinema3DModalProps, CoinBurst3D, TiltCard3D } from './Cinema3DDecor';
import { MediaPoster } from './MediaPoster';

interface GameModalProps {
  isOpen: boolean;
  onClose: () => void;
  allLocations: FilmingLocation[];
  dailyAttempt: DailyChallengeAttempt | null;
  onDailyAttemptCompleted: (attempt: DailyChallengeAttempt, isFresh: boolean) => void;
  onFlyToLocation: (location: FilmingLocation) => void;
}

type DailyStage = 'mcq' | 'bonus_choice' | 'bonus_map' | 'completed';

/** Simplified equirectangular continent paths in 1000x500 viewBox */
const WORLD_CONTINENT_PATHS = [
  // North America + Central America
  'M 65 78 L 155 58 L 245 72 L 290 105 L 315 135 L 285 168 L 258 182 L 238 205 L 222 225 L 235 245 L 220 250 L 195 225 L 165 190 L 148 165 L 118 145 L 72 115 Z',
  // Greenland
  'M 325 32 L 405 28 L 420 62 L 375 88 L 332 72 Z',
  // South America
  'M 238 258 L 288 262 L 336 292 L 352 332 L 328 385 L 292 438 L 275 458 L 265 445 L 262 390 L 245 335 L 232 292 Z',
  // Europe
  'M 455 82 L 525 65 L 595 72 L 610 112 L 575 135 L 542 152 L 505 156 L 478 148 L 456 135 L 448 110 Z',
  // UK & Ireland
  'M 442 95 L 456 92 L 458 112 L 440 114 Z',
  // Africa
  'M 455 168 L 535 162 L 585 186 L 612 228 L 595 275 L 575 335 L 542 385 L 515 390 L 495 340 L 485 285 L 452 248 L 438 212 Z',
  // Madagascar
  'M 605 338 L 618 334 L 614 372 L 600 370 Z',
  // Asia + Middle East + India + SE Asia
  'M 588 70 L 745 58 L 875 78 L 915 112 L 875 155 L 845 182 L 822 222 L 775 245 L 742 272 L 720 245 L 692 270 L 668 232 L 635 225 L 595 190 L 578 158 L 595 125 Z',
  // Japan
  'M 862 142 L 882 135 L 886 165 L 866 178 Z',
  // Indonesia / Maritime SE Asia
  'M 758 282 L 825 282 L 842 302 L 765 304 Z',
  // Australia
  'M 792 336 L 868 326 L 908 358 L 902 406 L 855 422 L 802 402 L 782 372 Z',
  // New Zealand
  'M 935 405 L 952 396 L 954 428 L 932 438 Z',
];

function buildPracticeQuestion(allLocations: FilmingLocation[], seedNum: number) {
  const richPool = allLocations.filter(
    (l) => l.sceneNote.length > 35 && l.realCity && l.realCountry
  );
  const pool = richPool.length >= 12 ? richPool : allLocations;
  if (pool.length < 4) return null;

  let s = seedNum % 2147483647;
  if (s <= 0) s += 2147483646;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  const curated = pool.filter((l) => !l.id.startsWith('wd-'));
  const sourcePool = curated.length >= 8 ? curated : pool;
  const target = sourcePool[Math.floor(rand() * sourcePool.length)];
  const distractors: FilmingLocation[] = [];
  const usedCities = new Set<string>([target.realCity.toLowerCase()]);

  const shuffled = [...pool].sort(() => rand() - 0.5);
  for (const cand of shuffled) {
    if (distractors.length >= 3) break;
    if (!usedCities.has(cand.realCity.toLowerCase())) {
      usedCities.add(cand.realCity.toLowerCase());
      distractors.push(cand);
    }
  }

  return {
    target,
    options: [target, ...distractors].sort(() => rand() - 0.5),
    redactedClue: redactLocationNames(target.sceneNote, target),
  };
}

export const GameModal = memo(function GameModal({
  isOpen,
  onClose,
  allLocations,
  dailyAttempt,
  onDailyAttemptCompleted,
  onFlyToLocation,
}: GameModalProps) {
  const { user, refreshProfile } = useAuth();
  const [tab, setTab] = useState<'daily' | 'practice'>('daily');

  const todayUtc = getTodayUtcDate();
  const [loadedAttempt, setLoadedAttempt] = useState<DailyChallengeAttempt | null>(dailyAttempt);
  const [isCheckingLock, setIsCheckingLock] = useState(false);

  // Daily Quiz State (3 MCQ + Optional Bonus Map)
  const [stage, setStage] = useState<DailyStage>('mcq');
  const [questionIdx, setQuestionIdx] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, string>>({});
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Bonus Map Zoom/Pan & Guess State
  const [guessCoords, setGuessCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [mapZoom, setMapZoom] = useState(1);
  const [mapPan, setMapPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [justCompleted, setJustCompleted] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [countdownText, setCountdownText] = useState(() =>
    formatUtcCountdown(getMsUntilNextUtcMidnight())
  );

  // Practice (0 XP) State
  const [practiceSeed, setPracticeSeed] = useState(() => Date.now());
  const [practicePickedId, setPracticePickedId] = useState<string | null>(null);

  // Gesture refs for zoomable/pinchable bonus SVG map
  const mapSvgRef = useRef<SVGSVGElement>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    panX: number;
    panY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    setLoadedAttempt(dailyAttempt);
    if (dailyAttempt) {
      setStage('completed');
    }
  }, [dailyAttempt]);

  // Verify daily lock on modal open against Supabase / localStorage
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setSubmitError(null);
    setJustCompleted(false);
    setIsCheckingLock(true);

    fetchTodayDailyAttempt(getTodayUtcDate(), user?.id)
      .then((found) => {
        if (!active) return;
        setLoadedAttempt(found);
        if (found) {
          setStage('completed');
          onDailyAttemptCompleted(found, false);
        } else {
          setStage('mcq');
          setQuestionIdx(0);
          setSelectedAnswers({});
          setGuessCoords(null);
          setMapZoom(1);
          setMapPan({ x: 0, y: 0 });
        }
      })
      .finally(() => {
        if (active) setIsCheckingLock(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, user?.id, onDailyAttemptCompleted]);

  // Live ticking UTC countdown timer when completed
  useEffect(() => {
    if (!isOpen || !loadedAttempt) return;
    setCountdownText(formatUtcCountdown(getMsUntilNextUtcMidnight()));
    const interval = window.setInterval(() => {
      setCountdownText(formatUtcCountdown(getMsUntilNextUtcMidnight()));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isOpen, loadedAttempt]);

  const dailySession = useMemo(
    () => buildDailyChallengeSession(allLocations, todayUtc),
    [allLocations, todayUtc]
  );

  const featuredCompletedLocation = useMemo(() => {
    if (!dailySession) return null;
    if (loadedAttempt) {
      const fromId = allLocations.find((l) => l.id === loadedAttempt.locationId);
      if (fromId) return fromId;
    }
    return dailySession.bonusTarget;
  }, [allLocations, dailySession, loadedAttempt]);

  const practiceQuestion = useMemo(
    () => buildPracticeQuestion(allLocations, practiceSeed),
    [allLocations, practiceSeed]
  );

  if (!isOpen || !dailySession || !featuredCompletedLocation) return null;

  const isLocked = Boolean(loadedAttempt);
  const currentQuestion = dailySession.questions[questionIdx] ?? dailySession.questions[0];

  const mcqCorrectCount = dailySession.questions.reduce((acc, q, idx) => {
    return acc + (selectedAnswers[idx] === q.correctOptionId ? 1 : 0);
  }, 0);
  const mcqBankedXp = mcqCorrectCount * DAILY_MCQ_XP;

  // Map viewBox bounds given current zoom & pan
  const vbWidth = 1000 / mapZoom;
  const vbHeight = 500 / mapZoom;
  const clampedPanX = Math.max(0, Math.min(1000 - vbWidth, mapPan.x));
  const clampedPanY = Math.max(0, Math.min(500 - vbHeight, mapPan.y));

  const adjustZoom = (nextZoomRaw: number) => {
    const nextZoom = Math.max(1, Math.min(6, Number(nextZoomRaw.toFixed(2))));
    const centerX = clampedPanX + vbWidth / 2;
    const centerY = clampedPanY + vbHeight / 2;
    const nextW = 1000 / nextZoom;
    const nextH = 500 / nextZoom;
    setMapZoom(nextZoom);
    setMapPan({
      x: Math.max(0, Math.min(1000 - nextW, centerX - nextW / 2)),
      y: Math.max(0, Math.min(500 - nextH, centerY - nextH / 2)),
    });
  };

  const dropPinFromClientPoint = (clientX: number, clientY: number) => {
    if (isLocked || isSubmitting || !mapSvgRef.current) return;
    const rect = mapSvgRef.current.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const xRatio = (clientX - rect.left) / rect.width;
    const yRatio = (clientY - rect.top) / rect.height;

    const svgX = clampedPanX + xRatio * vbWidth;
    const svgY = clampedPanY + yRatio * vbHeight;

    const lng = Number(Math.max(-180, Math.min(180, (svgX / 1000) * 360 - 180)).toFixed(3));
    const lat = Number(Math.max(-85, Math.min(85, 90 - (svgY / 500) * 180)).toFixed(3));
    setGuessCoords({ lat, lng });
    setSubmitError(null);
  };

  const handleMapPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isLocked || isSubmitting) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchStartRef.current = { dist, zoom: mapZoom };
      dragStartRef.current = null;
    } else if (activePointersRef.current.size === 1) {
      dragStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        panX: clampedPanX,
        panY: clampedPanY,
        moved: false,
      };
    }
  };

  const handleMapPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isLocked || !activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Pinch-to-zoom with 2 fingers
    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchStartRef.current.dist > 10) {
        const scale = dist / pinchStartRef.current.dist;
        adjustZoom(pinchStartRef.current.zoom * scale);
      }
      return;
    }

    // Pan when zoomed > 1x
    if (activePointersRef.current.size === 1 && dragStartRef.current && mapSvgRef.current) {
      const dxPx = e.clientX - dragStartRef.current.clientX;
      const dyPx = e.clientY - dragStartRef.current.clientY;
      if (Math.hypot(dxPx, dyPx) >= 8) {
        dragStartRef.current.moved = true;
      }

      if (dragStartRef.current.moved && mapZoom > 1) {
        const rect = mapSvgRef.current.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const dxSvg = (dxPx / rect.width) * vbWidth;
          const dySvg = (dyPx / rect.height) * vbHeight;
          setMapPan({
            x: Math.max(0, Math.min(1000 - vbWidth, dragStartRef.current.panX - dxSvg)),
            y: Math.max(0, Math.min(500 - vbHeight, dragStartRef.current.panY - dySvg)),
          });
        }
      }
    }
  };

  const handleMapPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const wasTap =
      activePointersRef.current.size === 1 &&
      dragStartRef.current &&
      !dragStartRef.current.moved &&
      !pinchStartRef.current;

    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      dragStartRef.current = null;
    }

    if (wasTap) {
      dropPinFromClientPoint(e.clientX, e.clientY);
    }
  };

  const handleFinalizeAttempt = async (playedBonus: boolean) => {
    if (isLocked || isSubmitting) return;
    if (playedBonus && !guessCoords) return;

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const bonusTarget = dailySession.bonusTarget;
      const distanceKm =
        playedBonus && guessCoords
          ? haversineDistanceKm(guessCoords, { lat: bonusTarget.lat, lng: bonusTarget.lng })
          : 20000;
      const bonusXp = playedBonus ? calculateBonusMapXp(distanceKm) : 0;
      const totalXp = Math.min(DAILY_MAX_TOTAL_XP, mcqBankedXp + bonusXp);

      const res = await submitDailyAttempt({
        todayUtc,
        userId: user?.id,
        locationId: playedBonus ? bonusTarget.id : dailySession.questions[0].target.id,
        distanceKm,
        xpEarned: totalXp,
        guessLat: playedBonus ? guessCoords?.lat : undefined,
        guessLng: playedBonus ? guessCoords?.lng : undefined,
        mcqCorrect: mcqCorrectCount,
        mcqTotal: DAILY_MCQ_COUNT,
        playedBonus,
        bonusXp,
      });

      if (res.error) {
        setSubmitError(res.error);
        return;
      }

      setLoadedAttempt(res.attempt);
      setStage('completed');

      if (!res.alreadyCompleted) {
        setJustCompleted(true);
        if (user) {
          await refreshProfile();
        }
      }
      onDailyAttemptCompleted(res.attempt, !res.alreadyCompleted);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleShareResult = async () => {
    if (!loadedAttempt) return;
    const mcqSummary =
      typeof loadedAttempt.mcqCorrect === 'number'
        ? `${loadedAttempt.mcqCorrect}/${loadedAttempt.mcqTotal ?? DAILY_MCQ_COUNT} MCQ${
            loadedAttempt.playedBonus ? ' + Map Bonus' : ''
          }`
        : `Daily Challenge`;

    const distanceLine =
      loadedAttempt.playedBonus && loadedAttempt.distanceKm < 19999
        ? `\nBonus Map Pin: ${loadedAttempt.distanceKm.toFixed(1)} km off`
        : '';

    const text = `CinephileAtlas Daily Challenge (${loadedAttempt.challengeDate}) 🎬\n${mcqSummary} · +${loadedAttempt.xpEarned} XP${distanceLine}\nFeatured: ${featuredCompletedLocation.movieTitle}\nhttps://cinephileatlas.com`;

    try {
      if (navigator.share) {
        await navigator.share({ title: 'CinephileAtlas Daily Challenge', text });
        return;
      }
    } catch {
      // fallback to clipboard
    }

    try {
      await navigator.clipboard.writeText(text);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  const currentAnsweredId = selectedAnswers[questionIdx];
  const isCurrentAnswered = Boolean(currentAnsweredId);
  const showBonusOnCompleted =
    Boolean(loadedAttempt) &&
    (loadedAttempt?.playedBonus ?? (loadedAttempt ? loadedAttempt.distanceKm < 19999 : false));

  const scoreBreakdownText =
    loadedAttempt && typeof loadedAttempt.mcqCorrect === 'number'
      ? `${loadedAttempt.mcqCorrect}/${loadedAttempt.mcqTotal ?? DAILY_MCQ_COUNT} MCQ${
          showBonusOnCompleted ? ' + Map Bonus' : ' (Bonus skipped)'
        }`
      : 'Completed Today';

  const bonusRedactedClue = redactLocationNames(
    dailySession.bonusTarget.sceneNote,
    dailySession.bonusTarget
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center md:p-6 pointer-events-auto">
      {/* Lightweight CSS 3D Floating Cinema Props around Modal */}
      <Cinema3DModalProps />

      <div
        style={{ paddingBottom: 'max(0.85rem, env(safe-area-inset-bottom))' }}
        className="relative z-10 w-full md:max-w-xl bg-zinc-950/95 backdrop-blur-xl text-zinc-100 rounded-t-3xl md:rounded-3xl shadow-2xl border border-amber-400/25 max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-amber-500/30 to-rose-600/30 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
              <Gamepad2 className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-1.5 truncate">
                <span>Daily Filming Challenge</span>
                <Flame className="w-4 h-4 text-amber-400 shrink-0" />
              </h2>
              <p className="text-[11px] font-mono text-zinc-400 truncate">
                UTC {todayUtc} · 3 Trivia + Optional Map Bonus
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close game"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-zinc-200 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Daily (Ranked) vs Practice (0 XP) Tabs */}
        <div className="px-4 sm:px-5 pt-3 flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-zinc-900 p-1 border border-white/10">
            <button
              type="button"
              onClick={() => setTab('daily')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'daily' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
              }`}
            >
              {isLocked && <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>Daily Quiz</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('practice')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                tab === 'practice' ? 'bg-rose-600 text-white' : 'text-zinc-400'
              }`}
            >
              Practice (0 XP)
            </button>
          </div>

          {isLocked ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-emerald-400">
              <Lock className="w-3.5 h-3.5" />
              Locked · +{loadedAttempt?.xpEarned} XP
            </span>
          ) : (
            <span className="text-[11px] font-mono font-bold text-amber-300">
              Banked: {mcqBankedXp} / {DAILY_MAX_TOTAL_XP} XP
            </span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto atlas-scroll p-4 sm:p-5 space-y-4">
          {tab === 'daily' ? (
            isCheckingLock ? (
              <div className="py-12 flex flex-col items-center gap-2 text-zinc-400">
                <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
                <span className="text-xs">Checking today’s Daily Challenge status…</span>
              </div>
            ) : stage === 'completed' && loadedAttempt ? (
              /* ==================== COMPLETED RESULT STATE ==================== */
              <div className="space-y-4">
                <TiltCard3D>
                  <div className="p-4 rounded-2xl bg-gradient-to-br from-zinc-900 via-zinc-900 to-amber-950/35 border border-amber-400/45 shadow-2xl space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-400/50 text-amber-300 flex items-center justify-center shrink-0">
                          <Trophy className="w-5 h-5" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                            Daily Challenge Complete
                          </div>
                          <div className="text-sm font-extrabold text-white truncate">
                            {scoreBreakdownText}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate">
                            {featuredCompletedLocation.movieTitle} ·{' '}
                            {featuredCompletedLocation.realCity},{' '}
                            {featuredCompletedLocation.realCountry}
                          </div>
                        </div>
                      </div>

                      {justCompleted ? (
                        <CoinBurst3D xpEarned={loadedAttempt.xpEarned} />
                      ) : (
                        <span className="px-3 py-1 rounded-full bg-amber-400 text-zinc-950 font-mono text-xs font-extrabold shrink-0">
                          +{loadedAttempt.xpEarned} XP
                        </span>
                      )}
                    </div>

                    {showBonusOnCompleted && (
                      <div className="rounded-xl overflow-hidden border border-white/15 bg-[#05080f]">
                        <svg viewBox="0 0 1000 500" className="w-full h-36 object-cover block">
                          {WORLD_CONTINENT_PATHS.map((d, i) => (
                            <path
                              key={`res-cont-${i}`}
                              d={d}
                              fill="#1e293b"
                              stroke="rgba(255,255,255,0.22)"
                              strokeWidth="1.4"
                            />
                          ))}
                          {loadedAttempt.guessLat !== undefined &&
                            loadedAttempt.guessLng !== undefined && (
                              <>
                                <line
                                  x1={((loadedAttempt.guessLng + 180) / 360) * 1000}
                                  y1={((90 - loadedAttempt.guessLat) / 180) * 500}
                                  x2={((featuredCompletedLocation.lng + 180) / 360) * 1000}
                                  y2={((90 - featuredCompletedLocation.lat) / 180) * 500}
                                  stroke="#F59E0B"
                                  strokeWidth="2.5"
                                  strokeDasharray="6 6"
                                />
                                <g
                                  transform={`translate(${
                                    ((loadedAttempt.guessLng + 180) / 360) * 1000
                                  }, ${((90 - loadedAttempt.guessLat) / 180) * 500})`}
                                >
                                  <circle
                                    r="9"
                                    fill="#E11D48"
                                    stroke="#FFFFFF"
                                    strokeWidth="2.5"
                                  />
                                </g>
                              </>
                            )}
                          <g
                            transform={`translate(${
                              ((featuredCompletedLocation.lng + 180) / 360) * 1000
                            }, ${((90 - featuredCompletedLocation.lat) / 180) * 500})`}
                          >
                            <circle r="11" fill="#10B981" stroke="#FFFFFF" strokeWidth="2.5" />
                            <text
                              y="4"
                              textAnchor="middle"
                              fill="#FFFFFF"
                              fontSize="10"
                              fontWeight="800"
                            >
                              ★
                            </text>
                          </g>
                        </svg>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-black/35 px-3 py-2 rounded-xl border border-white/10">
                      {showBonusOnCompleted && loadedAttempt.distanceKm < 19999 ? (
                        <span className="text-zinc-300">
                          Bonus Pin:{' '}
                          <strong className="font-mono text-white">
                            {formatDistance(loadedAttempt.distanceKm)}
                          </strong>
                        </span>
                      ) : (
                        <span className="text-zinc-300">
                          Today’s Rank XP:{' '}
                          <strong className="font-mono text-amber-300">
                            +{loadedAttempt.xpEarned} XP
                          </strong>
                        </span>
                      )}

                      <span className="font-mono text-amber-300 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        Next Daily Challenge in {countdownText}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          onFlyToLocation(featuredCompletedLocation);
                          onClose();
                        }}
                        className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <MapPin className="w-4 h-4" />
                        <span>Fly to Location</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleShareResult()}
                        className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {shareCopied ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-400" />
                            <span>Result Copied!</span>
                          </>
                        ) : (
                          <>
                            <Share2 className="w-4 h-4 text-amber-300" />
                            <span>Share Result</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </TiltCard3D>
              </div>
            ) : stage === 'mcq' ? (
              /* ==================== 3-QUESTION MCQ STAGE ==================== */
              <div className="space-y-3.5">
                {/* Step Progress Pills */}
                <div className="flex items-center gap-1.5">
                  {dailySession.questions.map((q, idx) => {
                    const ans = selectedAnswers[idx];
                    const isCorrect = ans === q.correctOptionId;
                    const isCurrent = idx === questionIdx;
                    return (
                      <div
                        key={q.index}
                        className={`h-2 flex-1 rounded-full transition-colors ${
                          ans
                            ? isCorrect
                              ? 'bg-emerald-400'
                              : 'bg-rose-500'
                            : isCurrent
                              ? 'bg-amber-400'
                              : 'bg-zinc-800'
                        }`}
                      />
                    );
                  })}
                  <div className="h-2 w-10 rounded-full bg-zinc-800/80 border border-amber-400/30" />
                </div>

                {/* Question Clue Card */}
                <div className="p-3.5 sm:p-4 rounded-2xl bg-zinc-900/90 border border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold">
                      {currentQuestion.badgeLabel}
                    </span>
                    <span className="font-mono text-amber-300 font-bold">
                      +{DAILY_MCQ_XP} XP
                    </span>
                  </div>

                  {currentQuestion.kind === 'which_title' ? (
                    currentQuestion.imageUrl && !failedImages[currentQuestion.target.id] && (
                      <img
                        src={normalizeImageUrl(currentQuestion.imageUrl) ?? currentQuestion.imageUrl}
                        alt="Daily trivia visual clue"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({
                            ...prev,
                            [currentQuestion.target.id]: true,
                          }))
                        }
                        className="w-full h-36 sm:h-40 rounded-xl object-cover border border-white/10"
                      />
                    )
                  ) : (
                    <MediaPoster
                      title={currentQuestion.clueTitle}
                      mediaType={currentQuestion.target.mediaType}
                      releaseYear={currentQuestion.target.releaseYear}
                      genre={currentQuestion.target.genres[0]}
                      proofImageUrl={currentQuestion.target.proofImageUrl}
                      posterUrl={currentQuestion.target.tmdbPosterUrl}
                      imageUrl={currentQuestion.imageUrl}
                      variant="banner"
                      alt="Daily trivia visual clue"
                    />
                  )}

                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-white leading-snug">
                      {currentQuestion.prompt}
                    </h3>
                    <div className="text-[11px] text-amber-300/90 font-medium mt-1">
                      {currentQuestion.clueSubtitle}
                    </div>
                  </div>

                  <p className="text-xs text-zinc-300 leading-relaxed bg-zinc-950/75 p-2.5 sm:p-3 rounded-xl border border-white/5">
                    {currentQuestion.clueNote}
                  </p>
                </div>

                {/* 4 Options */}
                <div className="space-y-2">
                  {currentQuestion.options.map((opt) => {
                    const picked = currentAnsweredId === opt.id;
                    const isCorrect = opt.id === currentQuestion.correctOptionId;

                    let btnClass =
                      'bg-zinc-900/85 border-white/12 hover:border-amber-400/50 text-zinc-100';
                    if (isCurrentAnswered) {
                      if (isCorrect) {
                        btnClass = 'bg-emerald-500/20 border-emerald-400 text-white';
                      } else if (picked) {
                        btnClass = 'bg-rose-500/20 border-rose-500 text-rose-200';
                      } else {
                        btnClass = 'bg-zinc-900/40 border-white/5 text-zinc-500';
                      }
                    }

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isCurrentAnswered}
                        onClick={() =>
                          setSelectedAnswers((prev) => ({
                            ...prev,
                            [questionIdx]: opt.id,
                          }))
                        }
                        className={`w-full min-h-[48px] text-left px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2 transition-colors cursor-pointer ${btnClass}`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold truncate">
                            {opt.primaryLabel}
                          </div>
                          <div className="text-[11px] opacity-75 truncate">
                            {opt.secondaryLabel}
                          </div>
                        </div>
                        {isCurrentAnswered && isCorrect && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        )}
                        {isCurrentAnswered && picked && !isCorrect && (
                          <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Instant Feedback + Next Action */}
                {isCurrentAnswered && (
                  <div className="p-3.5 rounded-2xl bg-zinc-900 border border-white/15 space-y-3">
                    <div className="flex items-start gap-2 text-xs">
                      {currentAnsweredId === currentQuestion.correctOptionId ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="font-bold text-white">
                          {currentAnsweredId === currentQuestion.correctOptionId
                            ? `Spot on! +${DAILY_MCQ_XP} XP banked`
                            : 'Not quite — here is the behind-the-scenes fact:'}
                        </div>
                        <p className="text-zinc-300 mt-0.5 leading-relaxed">
                          {currentQuestion.triviaFact}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (questionIdx < DAILY_MCQ_COUNT - 1) {
                          setQuestionIdx((i) => i + 1);
                        } else {
                          setStage('bonus_choice');
                        }
                      }}
                      className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-amber-500 to-rose-600 hover:brightness-110 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>
                        {questionIdx < DAILY_MCQ_COUNT - 1
                          ? `Next Question (${questionIdx + 2}/${DAILY_MCQ_COUNT})`
                          : 'Continue to Final Bonus Choice'}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            ) : stage === 'bonus_choice' ? (
              /* ==================== OPTIONAL BONUS CHOICE ==================== */
              <div className="space-y-4 py-2">
                <div className="p-5 rounded-2xl bg-gradient-to-br from-zinc-900 via-zinc-900 to-amber-950/30 border border-amber-400/35 text-center space-y-2.5">
                  <div className="w-12 h-12 rounded-2xl bg-amber-400/20 border border-amber-400/40 text-amber-300 flex items-center justify-center mx-auto">
                    <Sparkles className="w-6 h-6" />
                  </div>
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    3-Question Trivia Complete!
                  </div>
                  <div className="text-2xl font-extrabold text-white">
                    {mcqCorrectCount} / {DAILY_MCQ_COUNT} Correct
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/30 font-mono text-xs font-bold">
                    {mcqBankedXp} XP Banked
                  </div>
                  <p className="text-xs text-zinc-300 max-w-sm mx-auto leading-relaxed pt-1">
                    Want to boost today’s score up to{' '}
                    <strong className="text-white">
                      {Math.min(DAILY_MAX_TOTAL_XP, mcqBankedXp + DAILY_BONUS_MAX_XP)} XP
                    </strong>
                    ? Play the optional Map Pin Bonus Round or claim your banked XP right now.
                  </p>
                </div>

                {submitError && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>{submitError}</span>
                  </div>
                )}

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setStage('bonus_map')}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-600 hover:brightness-110 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                  >
                    <Crosshair className="w-4 h-4" />
                    <span>Play Bonus Map Pin Round (+{DAILY_BONUS_MAX_XP} XP)</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void handleFinalizeAttempt(false)}
                    className="w-full min-h-[46px] px-4 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-zinc-100 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving Daily Score…</span>
                      </>
                    ) : (
                      <span>Finish & Claim {mcqBankedXp} XP</span>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              /* ==================== BONUS MAP PIN ROUND ==================== */
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-zinc-900/90 border border-white/10 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 font-bold">
                      Bonus Map Pin Round · Up to +{DAILY_BONUS_MAX_XP} XP
                    </span>
                    <span className="font-mono text-zinc-400">
                      {dailySession.bonusTarget.releaseYear} · {dailySession.bonusTarget.genres[0]}
                    </span>
                  </div>

                  <div className="text-sm sm:text-base font-extrabold text-white">
                    {dailySession.bonusTarget.movieTitle}
                  </div>
                  <div className="text-[11px] text-amber-300/90 font-medium">
                    In-Story Setting: {dailySession.bonusTarget.movieSetting}
                  </div>
                  <p className="text-xs text-zinc-300 leading-relaxed bg-zinc-950/75 p-2.5 rounded-xl border border-white/5">
                    {bonusRedactedClue}
                  </p>
                </div>

                {/* Zoomable / Pinch-friendly Mini-Map */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-zinc-300">
                      Tap to drop pin · Pinch or use +/- to zoom ({mapZoom.toFixed(1)}x)
                    </span>
                    {guessCoords && (
                      <span className="font-mono text-amber-300">
                        {guessCoords.lat.toFixed(1)}, {guessCoords.lng.toFixed(1)}
                      </span>
                    )}
                  </div>

                  <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-[#05080f] min-h-[260px] h-[265px] sm:h-[300px]">
                    <svg
                      ref={mapSvgRef}
                      viewBox={`${clampedPanX} ${clampedPanY} ${vbWidth} ${vbHeight}`}
                      preserveAspectRatio="xMidYMid slice"
                      onPointerDown={handleMapPointerDown}
                      onPointerMove={handleMapPointerMove}
                      onPointerUp={handleMapPointerUp}
                      onPointerCancel={handleMapPointerUp}
                      className="w-full h-full block select-none touch-none cursor-crosshair"
                    >
                      {/* Graticule grid */}
                      {[100, 200, 250, 300, 400].map((y) => (
                        <line
                          key={`glat-${y}`}
                          x1="0"
                          y1={y}
                          x2="1000"
                          y2={y}
                          stroke="rgba(255,255,255,0.08)"
                          strokeWidth={(y === 250 ? 1.2 : 0.6) / mapZoom}
                        />
                      ))}
                      {[125, 250, 375, 500, 625, 750, 875].map((x) => (
                        <line
                          key={`glng-${x}`}
                          x1={x}
                          y1="0"
                          x2={x}
                          y2="500"
                          stroke="rgba(255,255,255,0.08)"
                          strokeWidth={(x === 500 ? 1.2 : 0.6) / mapZoom}
                        />
                      ))}

                      {/* Continents */}
                      {WORLD_CONTINENT_PATHS.map((d, i) => (
                        <path
                          key={`cont-${i}`}
                          d={d}
                          fill="#1e293b"
                          stroke="rgba(255,255,255,0.24)"
                          strokeWidth={1.4 / mapZoom}
                        />
                      ))}

                      {/* Forgiving target feedback halo + Player's Guess Pin */}
                      {guessCoords && (
                        <g
                          transform={`translate(${((guessCoords.lng + 180) / 360) * 1000}, ${
                            ((90 - guessCoords.lat) / 180) * 500
                          })`}
                        >
                          <circle
                            r={26 / mapZoom}
                            fill="rgba(225,29,72,0.18)"
                            stroke="rgba(244,63,94,0.5)"
                            strokeWidth={1.2 / mapZoom}
                          />
                          <circle
                            r={10 / mapZoom}
                            fill="#E11D48"
                            stroke="#FFFFFF"
                            strokeWidth={2.5 / mapZoom}
                          />
                          <circle r={3.5 / mapZoom} fill="#FFFFFF" />
                        </g>
                      )}
                    </svg>

                    {/* Map Zoom +/- Controls */}
                    <div className="absolute right-2.5 bottom-2.5 flex flex-col gap-1 z-10">
                      <button
                        type="button"
                        onClick={() => adjustZoom(mapZoom + 0.75)}
                        aria-label="Zoom in bonus map"
                        className="w-9 h-9 rounded-xl bg-zinc-950/90 border border-white/20 text-white flex items-center justify-center shadow-lg cursor-pointer active:scale-95"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustZoom(mapZoom - 0.75)}
                        aria-label="Zoom out bonus map"
                        className="w-9 h-9 rounded-xl bg-zinc-950/90 border border-white/20 text-white flex items-center justify-center shadow-lg cursor-pointer active:scale-95"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      {mapZoom > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setMapZoom(1);
                            setMapPan({ x: 0, y: 0 });
                          }}
                          aria-label="Reset zoom"
                          className="w-9 h-8 rounded-xl bg-zinc-950/90 border border-white/20 text-[10px] font-mono font-bold text-amber-300 flex items-center justify-center shadow-lg cursor-pointer"
                        >
                          1x
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {submitError && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>{submitError}</span>
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setStage('bonus_choice')}
                    className="min-h-[46px] px-3.5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-zinc-300 text-xs font-bold cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={!guessCoords || isSubmitting}
                    onClick={() => void handleFinalizeAttempt(true)}
                    className="flex-1 min-h-[46px] rounded-2xl bg-gradient-to-r from-amber-500 to-rose-600 hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Submitting Result…</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>
                          {guessCoords ? 'Submit Bonus Pin & Claim XP' : 'Tap Map to Drop Pin'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )
          ) : (
            /* ==================== UNRANKED PRACTICE MODE (0 XP) ==================== */
            practiceQuestion && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-zinc-900/90 border border-white/10 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-zinc-300 font-bold">
                      Practice Mode · 0 XP
                    </span>
                    <span className="font-mono text-zinc-400">
                      {practiceQuestion.target.releaseYear}
                    </span>
                  </div>
                  <div className="text-base font-extrabold text-white">
                    {practiceQuestion.target.movieTitle}
                  </div>
                  <p className="text-xs text-zinc-300 leading-relaxed bg-zinc-950/70 p-3 rounded-xl border border-white/5">
                    {practiceQuestion.redactedClue}
                  </p>
                </div>

                <div className="space-y-2">
                  {practiceQuestion.options.map((opt) => {
                    const picked = practicePickedId === opt.id;
                    const isCorrect = opt.id === practiceQuestion.target.id;
                    const answered = Boolean(practicePickedId);

                    let cls =
                      'bg-zinc-900/80 border-white/10 hover:border-white/25 text-zinc-100';
                    if (answered) {
                      if (isCorrect) cls = 'bg-emerald-500/20 border-emerald-400 text-white';
                      else if (picked) cls = 'bg-rose-500/20 border-rose-500 text-rose-200';
                      else cls = 'bg-zinc-900/40 border-white/5 text-zinc-500';
                    }

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={answered}
                        onClick={() => setPracticePickedId(opt.id)}
                        className={`w-full min-h-[46px] text-left px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer ${cls}`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">
                            {opt.realCity}, {opt.realCountry}
                          </div>
                          <div className="text-[11px] opacity-75 truncate">{opt.realSpot}</div>
                        </div>
                        {answered && isCorrect && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        )}
                        {answered && picked && !isCorrect && (
                          <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {practicePickedId && (
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onFlyToLocation(practiceQuestion.target);
                        onClose();
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-rose-400" />
                      <span>Inspect Pin</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPracticePickedId(null);
                        setPracticeSeed((s) => s + 7919);
                      }}
                      className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Next Practice Round</span>
                    </button>
                  </div>
                )}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
});
