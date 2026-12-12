import { supabase } from '../lib/supabase';
import type { FilmingLocation } from '../types/location';

export const DAILY_MCQ_XP = 35;
export const DAILY_MCQ_COUNT = 3;
export const DAILY_BONUS_MAX_XP = 45;
export const DAILY_MAX_TOTAL_XP = 150;

export type DailyMcqQuestionKind = 'where_filmed' | 'stand_in_city' | 'which_title';

export interface DailyMcqOption {
  id: string;
  primaryLabel: string;
  secondaryLabel: string;
}

export interface DailyMcqQuestion {
  index: number;
  kind: DailyMcqQuestionKind;
  badgeLabel: string;
  prompt: string;
  target: FilmingLocation;
  clueTitle: string;
  clueSubtitle: string;
  clueNote: string;
  imageUrl: string | null;
  correctOptionId: string;
  options: DailyMcqOption[];
  triviaFact: string;
}

export interface DailyChallengeSession {
  todayUtc: string;
  questions: DailyMcqQuestion[];
  bonusTarget: FilmingLocation;
}

export interface DailyChallengeAttempt {
  challengeDate: string;
  locationId: string;
  distanceKm: number;
  xpEarned: number;
  guessLat?: number;
  guessLng?: number;
  mcqCorrect?: number;
  mcqTotal?: number;
  playedBonus?: boolean;
  bonusXp?: number;
}

export function getTodayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getMsUntilNextUtcMidnight(): number {
  const now = new Date();
  const nextUtcMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  return Math.max(0, nextUtcMidnight - now.getTime());
}

export function formatUtcCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const seconds = String(totalSec % 60).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

export function getGuestDailyStorageKey(todayUtc: string): string {
  return `cinephileatlas_daily_attempt_${todayUtc}`;
}

function getDailyMetaStorageKey(todayUtc: string, userId?: string): string {
  return `cinephileatlas_daily_meta_${todayUtc}_${userId ?? 'guest'}`;
}

function createSeededRng(seedStr: string): () => number {
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deterministicShuffle<T>(items: T[], rand: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function redactLocationNames(text: string, loc: FilmingLocation): string {
  let out = text;
  const terms = [loc.realCity, loc.realCountry, loc.realSpot].filter(
    (t) => t && t.trim().length >= 3
  );
  for (const term of terms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(escaped, 'gi'), '██████');
  }
  return out;
}

function redactTitleInNote(text: string, loc: FilmingLocation): string {
  let out = text;
  const titleTerms = [loc.movieTitle].filter((t) => t && t.trim().length >= 3);
  for (const term of titleTerms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(escaped, 'gi'), '[This Title]');
  }
  return out;
}

function formatMediaLabel(loc: FilmingLocation): string {
  if (loc.mediaType === 'tv') return 'TV Show';
  if (loc.mediaType === 'anime') return 'Anime';
  if (loc.mediaType === 'game') return 'Video Game';
  return 'Movie';
}

export function pickDailyChallengeLocation(
  allLocations: FilmingLocation[],
  todayUtc: string
): FilmingLocation | null {
  const session = buildDailyChallengeSession(allLocations, todayUtc);
  return session?.bonusTarget ?? null;
}

export function buildDailyChallengeSession(
  allLocations: FilmingLocation[],
  todayUtc: string
): DailyChallengeSession | null {
  if (allLocations.length === 0) return null;

  // Use deterministic base pool (exclude community / dynamic pins so daily set stays identical)
  const curatedPool = allLocations.filter(
    (l) =>
      !l.id.startsWith('wd-') &&
      !l.isCommunityPin &&
      !l.isDynamicLookup &&
      l.sceneNote.length > 35 &&
      Boolean(l.realCity) &&
      Boolean(l.realCountry)
  );
  const fallbackPool = allLocations.filter(
    (l) => !l.isCommunityPin && !l.isDynamicLookup && Boolean(l.realCity) && Boolean(l.realCountry)
  );
  const pool =
    curatedPool.length >= 8
      ? curatedPool
      : fallbackPool.length >= 4
        ? fallbackPool
        : allLocations;

  if (pool.length < 4) return null;

  const rand = createSeededRng(`cinephileatlas-daily-v2-${todayUtc}`);
  const shuffledPool = deterministicShuffle(pool, rand);

  // Pick 4 distinct targets (prefer distinct movie titles and scene stills)
  const chosen: FilmingLocation[] = [];
  const usedTitles = new Set<string>();

  // First try to guarantee one strong Shot != Set candidate for Q2
  const standInCandidate = shuffledPool.find(
    (l) => l.shotDiffersFromSet && l.movieSetting && l.movieSetting.trim().length > 2
  );

  for (const item of shuffledPool) {
    if (chosen.length >= 4) break;
    if (standInCandidate && item.id === standInCandidate.id) continue;
    const titleKey = item.movieTitle.toLowerCase();
    if (!usedTitles.has(titleKey)) {
      usedTitles.add(titleKey);
      chosen.push(item);
    }
  }

  // Insert standInCandidate as Q2 (index 1) if found and distinct
  if (standInCandidate && !chosen.some((c) => c.id === standInCandidate.id)) {
    chosen.splice(1, 0, standInCandidate);
    chosen.length = 4;
  }

  while (chosen.length < 4) {
    const next = shuffledPool.find((l) => !chosen.some((c) => c.id === l.id));
    if (!next) break;
    chosen.push(next);
  }

  if (chosen.length < 4) return null;

  const [q1Target, q2Target, q3Target, bonusTarget] = chosen;

  const buildCityOptions = (target: FilmingLocation): DailyMcqOption[] => {
    const distractors: FilmingLocation[] = [];
    const seenCities = new Set<string>([target.realCity.toLowerCase()]);

    for (const cand of deterministicShuffle(pool, rand)) {
      if (distractors.length >= 3) break;
      const cityKey = cand.realCity.toLowerCase();
      if (!seenCities.has(cityKey)) {
        seenCities.add(cityKey);
        distractors.push(cand);
      }
    }

    const opts = [target, ...distractors].map((loc) => ({
      id: loc.id,
      primaryLabel: `${loc.realCity}, ${loc.realCountry}`,
      secondaryLabel: loc.realSpot,
    }));
    return deterministicShuffle(opts, rand);
  };

  const buildTitleOptions = (target: FilmingLocation): DailyMcqOption[] => {
    const distractors: FilmingLocation[] = [];
    const seenTitles = new Set<string>([target.movieTitle.toLowerCase()]);

    for (const cand of deterministicShuffle(pool, rand)) {
      if (distractors.length >= 3) break;
      const titleKey = cand.movieTitle.toLowerCase();
      if (!seenTitles.has(titleKey)) {
        seenTitles.add(titleKey);
        distractors.push(cand);
      }
    }

    const opts = [target, ...distractors].map((loc) => ({
      id: loc.id,
      primaryLabel: loc.movieTitle,
      secondaryLabel: `${loc.releaseYear} · ${formatMediaLabel(loc)} · ${loc.genres[0] ?? 'Cinema'}`,
    }));
    return deterministicShuffle(opts, rand);
  };

  // Q1: Where was this scene ACTUALLY filmed?
  const q1: DailyMcqQuestion = {
    index: 0,
    kind: 'where_filmed',
    badgeLabel: 'Question 1 of 3 · Real Location',
    prompt: `Where was this scene from "${q1Target.movieTitle}" ACTUALLY filmed?`,
    target: q1Target,
    clueTitle: q1Target.movieTitle,
    clueSubtitle: `${q1Target.releaseYear} · ${formatMediaLabel(q1Target)}${
      q1Target.shotDiffersFromSet ? ` · Set in: ${q1Target.movieSetting}` : ''
    }`,
    clueNote: redactLocationNames(q1Target.sceneNote, q1Target),
    imageUrl: q1Target.sceneStillUrl || q1Target.tmdbBackdropUrl || null,
    correctOptionId: q1Target.id,
    options: buildCityOptions(q1Target),
    triviaFact: `Filmed at ${q1Target.realSpot} in ${q1Target.realCity}, ${q1Target.realCountry}. ${q1Target.sceneNote}`,
  };

  // Q2: Stand-in ("Shot ≠ Set") if available, else second real location trivia
  const isStandInQ2 = Boolean(q2Target.shotDiffersFromSet && q2Target.movieSetting);
  const q2: DailyMcqQuestion = {
    index: 1,
    kind: isStandInQ2 ? 'stand_in_city' : 'where_filmed',
    badgeLabel: isStandInQ2 ? 'Question 2 of 3 · Shot ≠ Set' : 'Question 2 of 3 · Filming Spot',
    prompt: isStandInQ2
      ? `Which real-world city stood in for "${q2Target.movieSetting}" in ${q2Target.movieTitle}?`
      : `Where was "${q2Target.movieTitle}" (${q2Target.releaseYear}) filmed for this scene?`,
    target: q2Target,
    clueTitle: q2Target.movieTitle,
    clueSubtitle: `${q2Target.releaseYear} · ${formatMediaLabel(q2Target)} · ${q2Target.genres[0] ?? 'Cinema'}`,
    clueNote: redactLocationNames(q2Target.sceneNote, q2Target),
    imageUrl: q2Target.sceneStillUrl || q2Target.tmdbBackdropUrl || null,
    correctOptionId: q2Target.id,
    options: buildCityOptions(q2Target),
    triviaFact: isStandInQ2
      ? `${q2Target.realCity}, ${q2Target.realCountry} (${q2Target.realSpot}) doubled on screen as ${q2Target.movieSetting}.`
      : `Shot at ${q2Target.realSpot} in ${q2Target.realCity}, ${q2Target.realCountry}.`,
  };

  // Q3: Which movie/TV show/anime was filmed at this spot?
  const q3: DailyMcqQuestion = {
    index: 2,
    kind: 'which_title',
    badgeLabel: 'Question 3 of 3 · Spot Match',
    prompt: `Which title was filmed at ${q3Target.realSpot} in ${q3Target.realCity}?`,
    target: q3Target,
    clueTitle: `${q3Target.realSpot}`,
    clueSubtitle: `${q3Target.realCity}, ${q3Target.realCountry}${
      q3Target.shotDiffersFromSet ? ` · Doubled for ${q3Target.movieSetting}` : ''
    }`,
    clueNote: redactTitleInNote(q3Target.sceneNote, q3Target),
    imageUrl: q3Target.realLifePhotoUrl || null,
    correctOptionId: q3Target.id,
    options: buildTitleOptions(q3Target),
    triviaFact: `${q3Target.movieTitle} (${q3Target.releaseYear}) filmed here: ${q3Target.sceneNote}`,
  };

  return {
    todayUtc,
    questions: [q1, q2, q3],
    bonusTarget,
  };
}

/** Forgiving radius scoring capped at 45 XP so 3*35 + 45 <= 150 XP */
export function calculateBonusMapXp(distanceKm: number): number {
  if (distanceKm < 250) return 45;
  if (distanceKm < 800) return 35;
  if (distanceKm < 2000) return 25;
  if (distanceKm < 4500) return 15;
  return 10;
}

export function calculateDailyChallengeXp(distanceKm: number): number {
  if (distanceKm < 50) return 150;
  if (distanceKm < 250) return 100;
  if (distanceKm < 1000) return 60;
  if (distanceKm < 3000) return 30;
  return 15;
}

interface DbAttemptRow {
  challenge_date: string;
  location_id: string;
  distance_km: number;
  xp_earned: number;
}

interface LocalBreakdownMeta {
  mcqCorrect?: number;
  mcqTotal?: number;
  playedBonus?: boolean;
  bonusXp?: number;
  guessLat?: number;
  guessLng?: number;
}

function readLocalMeta(todayUtc: string, userId?: string): LocalBreakdownMeta {
  try {
    const raw = localStorage.getItem(getDailyMetaStorageKey(todayUtc, userId));
    if (!raw) return {};
    return JSON.parse(raw) as LocalBreakdownMeta;
  } catch {
    return {};
  }
}

function saveLocalMeta(todayUtc: string, meta: LocalBreakdownMeta, userId?: string): void {
  try {
    localStorage.setItem(getDailyMetaStorageKey(todayUtc, userId), JSON.stringify(meta));
  } catch {
    // ignore storage errors
  }
}

function readGuestAttempt(todayUtc: string): DailyChallengeAttempt | null {
  try {
    const raw = localStorage.getItem(getGuestDailyStorageKey(todayUtc));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DailyChallengeAttempt>;
    if (!parsed.locationId || typeof parsed.distanceKm !== 'number') return null;
    return {
      challengeDate: parsed.challengeDate ?? todayUtc,
      locationId: parsed.locationId,
      distanceKm: parsed.distanceKm,
      xpEarned: typeof parsed.xpEarned === 'number' ? Math.min(DAILY_MAX_TOTAL_XP, parsed.xpEarned) : 0,
      guessLat: parsed.guessLat,
      guessLng: parsed.guessLng,
      mcqCorrect: parsed.mcqCorrect,
      mcqTotal: parsed.mcqTotal,
      playedBonus: parsed.playedBonus,
      bonusXp: parsed.bonusXp,
    };
  } catch {
    return null;
  }
}

export async function fetchTodayDailyAttempt(
  todayUtc: string,
  userId?: string
): Promise<DailyChallengeAttempt | null> {
  if (userId && supabase) {
    const { data, error } = await supabase
      .from('daily_challenge_attempts')
      .select('challenge_date, location_id, distance_km, xp_earned')
      .eq('user_id', userId)
      .eq('challenge_date', todayUtc)
      .maybeSingle();

    if (!error && data) {
      const row = data as DbAttemptRow;
      const meta = readLocalMeta(todayUtc, userId);
      const distanceKm = Number(row.distance_km);
      return {
        challengeDate: row.challenge_date,
        locationId: row.location_id,
        distanceKm,
        xpEarned: Number(row.xp_earned),
        guessLat: meta.guessLat,
        guessLng: meta.guessLng,
        mcqCorrect: meta.mcqCorrect,
        mcqTotal: meta.mcqTotal,
        playedBonus: meta.playedBonus ?? distanceKm < 19999,
        bonusXp: meta.bonusXp,
      };
    }
    return null;
  }

  return readGuestAttempt(todayUtc);
}

export async function submitDailyAttempt(params: {
  todayUtc: string;
  userId?: string;
  locationId: string;
  distanceKm: number;
  xpEarned: number;
  guessLat?: number;
  guessLng?: number;
  mcqCorrect: number;
  mcqTotal: number;
  playedBonus: boolean;
  bonusXp: number;
}): Promise<{
  attempt: DailyChallengeAttempt;
  alreadyCompleted: boolean;
  error?: string;
}> {
  const {
    todayUtc,
    userId,
    locationId,
    distanceKm,
    xpEarned,
    guessLat,
    guessLng,
    mcqCorrect,
    mcqTotal,
    playedBonus,
    bonusXp,
  } = params;

  const roundedDistance = Number(distanceKm.toFixed(1));
  const cappedXp = Math.max(0, Math.min(DAILY_MAX_TOTAL_XP, Math.round(xpEarned)));

  const meta: LocalBreakdownMeta = {
    mcqCorrect,
    mcqTotal,
    playedBonus,
    bonusXp,
    guessLat,
    guessLng,
  };

  if (userId && supabase) {
    const { data, error } = await supabase
      .from('daily_challenge_attempts')
      .insert({
        user_id: userId,
        challenge_date: todayUtc,
        location_id: locationId,
        distance_km: roundedDistance,
        xp_earned: cappedXp,
      })
      .select('challenge_date, location_id, distance_km, xp_earned')
      .single();

    if (error) {
      // Unique constraint (already completed today) — fetch saved attempt, zero double XP
      if (error.code === '23505') {
        const existing = await fetchTodayDailyAttempt(todayUtc, userId);
        return {
          attempt: existing ?? {
            challengeDate: todayUtc,
            locationId,
            distanceKm: roundedDistance,
            xpEarned: 0,
            ...meta,
          },
          alreadyCompleted: true,
        };
      }

      return {
        attempt: {
          challengeDate: todayUtc,
          locationId,
          distanceKm: roundedDistance,
          xpEarned: 0,
          ...meta,
        },
        alreadyCompleted: false,
        error: error.message,
      };
    }

    saveLocalMeta(todayUtc, meta, userId);
    const row = data as DbAttemptRow;
    return {
      attempt: {
        challengeDate: row.challenge_date,
        locationId: row.location_id,
        distanceKm: Number(row.distance_km),
        xpEarned: Number(row.xp_earned),
        ...meta,
      },
      alreadyCompleted: false,
    };
  }

  // Guest localStorage lock
  const existingGuest = readGuestAttempt(todayUtc);
  if (existingGuest) {
    return { attempt: existingGuest, alreadyCompleted: true };
  }

  const attempt: DailyChallengeAttempt = {
    challengeDate: todayUtc,
    locationId,
    distanceKm: roundedDistance,
    xpEarned: cappedXp,
    ...meta,
  };

  try {
    localStorage.setItem(getGuestDailyStorageKey(todayUtc), JSON.stringify(attempt));
  } catch {
    // ignore storage quota errors
  }

  return { attempt, alreadyCompleted: false };
}
