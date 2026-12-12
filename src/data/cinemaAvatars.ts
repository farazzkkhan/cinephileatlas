export type AvatarAlignment = 'hero' | 'villain';

export interface CinemaAvatarSpec {
  id: string;
  name: string;
  alignment: AvatarAlignment;
  bgGradient: [string, string];
  ringColor: string;
}

export const CINEMA_AVATAR_PREFIX = 'cinema-avatar:';

export const CINEMA_AVATARS: CinemaAvatarSpec[] = [
  // Heroes (8)
  {
    id: 'web-slinger',
    name: 'The Web-Slinger',
    alignment: 'hero',
    bgGradient: ['#DC2626', '#7F1D1D'],
    ringColor: '#EF4444',
  },
  {
    id: 'dark-knight',
    name: 'The Dark Knight',
    alignment: 'hero',
    bgGradient: ['#27272A', '#09090B'],
    ringColor: '#A1A1AA',
  },
  {
    id: 'chosen-wizard',
    name: 'The Chosen Wizard',
    alignment: 'hero',
    bgGradient: ['#991B1B', '#450A0A'],
    ringColor: '#F59E0B',
  },
  {
    id: 'space-smuggler',
    name: 'The Space Smuggler',
    alignment: 'hero',
    bgGradient: ['#1E3A8A', '#0F172A'],
    ringColor: '#60A5FA',
  },
  {
    id: 'time-traveler',
    name: 'The Time Traveler',
    alignment: 'hero',
    bgGradient: ['#EA580C', '#0284C7'],
    ringColor: '#38BDF8',
  },
  {
    id: 'mecha-pilot',
    name: 'The Mecha Pilot',
    alignment: 'hero',
    bgGradient: ['#7C3AED', '#1E1B4B'],
    ringColor: '#22D3EE',
  },
  {
    id: 'relic-hunter',
    name: 'The Relic Hunter',
    alignment: 'hero',
    bgGradient: ['#92400E', '#292524'],
    ringColor: '#FBBF24',
  },
  {
    id: 'cyber-awakened',
    name: 'The Cyber Awakened',
    alignment: 'hero',
    bgGradient: ['#064E3B', '#09090B'],
    ringColor: '#22C55E',
  },

  // Villains (8)
  {
    id: 'sith-lord',
    name: 'The Sith Lord',
    alignment: 'villain',
    bgGradient: ['#18181B', '#450A0A'],
    ringColor: '#EF4444',
  },
  {
    id: 'chaos-clown',
    name: 'The Chaos Clown',
    alignment: 'villain',
    bgGradient: ['#4C1D95', '#064E3B'],
    ringColor: '#A855F7',
  },
  {
    id: 'infinity-titan',
    name: 'The Infinity Titan',
    alignment: 'villain',
    bgGradient: ['#6D28D9', '#3B0764'],
    ringColor: '#F59E0B',
  },
  {
    id: 'synth-hunter',
    name: 'The Synth Hunter',
    alignment: 'villain',
    bgGradient: ['#3F3F46', '#09090B'],
    ringColor: '#F43F5E',
  },
  {
    id: 'noir-mastermind',
    name: 'The Noir Mastermind',
    alignment: 'villain',
    bgGradient: ['#1E293B', '#020617'],
    ringColor: '#E2E8F0',
  },
  {
    id: 'crimson-vampire',
    name: 'The Crimson Vampire',
    alignment: 'villain',
    bgGradient: ['#881337', '#09090B'],
    ringColor: '#FB7185',
  },
  {
    id: 'bio-xenomorph',
    name: 'The Bio-Xenomorph',
    alignment: 'villain',
    bgGradient: ['#18181B', '#052E16'],
    ringColor: '#84CC16',
  },
  {
    id: 'mad-alchemist',
    name: 'The Mad Alchemist',
    alignment: 'villain',
    bgGradient: ['#115E59', '#18181B'],
    ringColor: '#2DD4BF',
  },
];

export function parseCinemaAvatarId(avatarUrl?: string | null): string | null {
  if (!avatarUrl || !avatarUrl.startsWith(CINEMA_AVATAR_PREFIX)) return null;
  const id = avatarUrl.slice(CINEMA_AVATAR_PREFIX.length).trim();
  return CINEMA_AVATARS.some((a) => a.id === id) ? id : null;
}

export function toCinemaAvatarValue(id: string): string {
  return `${CINEMA_AVATAR_PREFIX}${id}`;
}
