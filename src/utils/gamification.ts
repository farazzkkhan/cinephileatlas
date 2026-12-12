import type { FilmingLocation } from '../types/location';

export const XP_VALUES = {
  STANDARD_VISIT: 10,
  GPS_VERIFIED_VISIT: 50,
  RECREATED_SHOT_BONUS: 100,
} as const;

export type BadgeId =
  | 'master_of_illusion'
  | 'time_traveler'
  | 'globe_trotter'
  | 'gps_pioneer'
  | 'open_world_explorer';

export interface BadgeDefinition {
  id: BadgeId;
  name: string;
  description: string;
  accent: string;
}

export const BADGE_DEFINITIONS: BadgeDefinition[] = [
  {
    id: 'master_of_illusion',
    name: 'Master of Illusion',
    description: 'Visited 3+ "Shot ≠ Set" stand-in locations',
    accent: 'amber',
  },
  {
    id: 'time_traveler',
    name: 'Time Traveler',
    description: 'Visited filming spots from 3+ different decades',
    accent: 'purple',
  },
  {
    id: 'globe_trotter',
    name: 'Globe Trotter',
    description: 'Visited filming locations in 3+ different cities',
    accent: 'blue',
  },
  {
    id: 'gps_pioneer',
    name: 'GPS Pioneer',
    description: 'Earned at least 1 GPS-Verified stamp on location',
    accent: 'emerald',
  },
  {
    id: 'open_world_explorer',
    name: 'Open-World Explorer',
    description: 'Visited 3+ real-world Video Game inspirations',
    accent: 'emerald',
  },
];

export interface ExplorerRankInfo {
  title: string;
  minXp: number;
  nextTitle: string | null;
  nextMinXp: number | null;
  progressPercent: number;
}

const RANKS = [
  { title: 'Background Extra', minXp: 0 },
  { title: 'Location Scout', minXp: 100 },
  { title: 'Assistant Director', minXp: 300 },
  { title: 'Director', minXp: 700 },
  { title: 'Cinephile Legend', minXp: 1500 },
] as const;

export function getExplorerRank(xp: number): ExplorerRankInfo {
  const safeXp = Math.max(0, xp);
  let currentIndex = 0;

  for (let i = 0; i < RANKS.length; i++) {
    if (safeXp >= RANKS[i].minXp) {
      currentIndex = i;
    }
  }

  const current = RANKS[currentIndex];
  const next = RANKS[currentIndex + 1] ?? null;

  if (!next) {
    return {
      title: current.title,
      minXp: current.minXp,
      nextTitle: null,
      nextMinXp: null,
      progressPercent: 100,
    };
  }

  const span = next.minXp - current.minXp;
  const gained = safeXp - current.minXp;
  const progressPercent = Math.min(100, Math.max(0, Math.round((gained / span) * 100)));

  return {
    title: current.title,
    minXp: current.minXp,
    nextTitle: next.title,
    nextMinXp: next.minXp,
    progressPercent,
  };
}

export interface PassportEntry {
  locationId: string;
  isVisited: boolean;
  isBucketList: boolean;
  gpsVerified: boolean;
  recreatedPhotoUrl?: string | null;
  city: string;
  visitedAt?: string;
}

export function calculateEntryXp(entry: PassportEntry): number {
  let xp = 0;
  if (entry.isVisited) {
    xp += entry.gpsVerified
      ? XP_VALUES.GPS_VERIFIED_VISIT
      : XP_VALUES.STANDARD_VISIT;
  }
  if (entry.recreatedPhotoUrl) {
    xp += XP_VALUES.RECREATED_SHOT_BONUS;
  }
  return xp;
}

export function calculateTotalXp(entries: Record<string, PassportEntry>): number {
  let total = 0;
  for (const entry of Object.values(entries)) {
    total += calculateEntryXp(entry);
  }
  return total;
}

export function evaluateEarnedBadges(
  entries: Record<string, PassportEntry>,
  locationMap: Map<string, FilmingLocation>
): BadgeId[] {
  const visitedEntries = Object.values(entries).filter((e) => e.isVisited);

  let standInCount = 0;
  let gameCount = 0;
  const decades = new Set<number>();
  const cities = new Set<string>();
  let hasGpsVerified = false;

  for (const entry of visitedEntries) {
    if (entry.gpsVerified) {
      hasGpsVerified = true;
    }

    const loc = locationMap.get(entry.locationId);
    const cityName = (loc?.realCity ?? entry.city ?? '').trim().toLowerCase();
    if (cityName) {
      cities.add(cityName);
    }

    if (loc) {
      if (loc.shotDiffersFromSet || loc.isStandIn) {
        standInCount += 1;
      }
      if ((loc.mediaType ?? 'movie') === 'game') {
        gameCount += 1;
      }
      if (loc.releaseYear) {
        decades.add(Math.floor(loc.releaseYear / 10) * 10);
      }
    }
  }

  const earned: BadgeId[] = [];
  if (standInCount >= 3) earned.push('master_of_illusion');
  if (decades.size >= 3) earned.push('time_traveler');
  if (cities.size >= 3) earned.push('globe_trotter');
  if (hasGpsVerified) earned.push('gps_pioneer');
  if (gameCount >= 3) earned.push('open_world_explorer');

  return earned;
}
