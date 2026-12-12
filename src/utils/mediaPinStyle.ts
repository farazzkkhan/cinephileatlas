import type { MediaType } from '../types/location';

export type MediaGlyphKind = 'clapper' | 'tv' | 'sparkle' | 'gamepad';

export interface MediaPinStyle {
  mediaType: MediaType;
  label: string;
  shortLabel: string;
  fill: string;
  selectedFill: string;
  inner: string;
  glyph: MediaGlyphKind;
}

const MEDIA_PIN_STYLES: Record<MediaType, MediaPinStyle> = {
  movie: {
    mediaType: 'movie',
    label: 'Movie',
    shortLabel: 'Movie',
    fill: '#E11D48',
    selectedFill: '#BE123C',
    inner: '#881337',
    glyph: 'clapper',
  },
  tv: {
    mediaType: 'tv',
    label: 'TV Show',
    shortLabel: 'TV',
    fill: '#2563EB',
    selectedFill: '#1D4ED8',
    inner: '#1E3A8A',
    glyph: 'tv',
  },
  anime: {
    mediaType: 'anime',
    label: 'Anime',
    shortLabel: 'Anime',
    fill: '#9333EA',
    selectedFill: '#7E22CE',
    inner: '#581C87',
    glyph: 'sparkle',
  },
  game: {
    mediaType: 'game',
    label: 'Video Game',
    shortLabel: 'Game',
    fill: '#10B981',
    selectedFill: '#059669',
    inner: '#065F46',
    glyph: 'gamepad',
  },
};

export function normalizeMediaType(mediaType?: string | null): MediaType {
  const normalized = (mediaType ?? '').trim().toLowerCase();
  if (normalized === 'tv' || normalized === 'tv show' || normalized === 'tv_show' || normalized === 'series') {
    return 'tv';
  }
  if (normalized === 'anime') {
    return 'anime';
  }
  if (
    normalized === 'game' ||
    normalized === 'games' ||
    normalized === 'video game' ||
    normalized === 'video_game' ||
    normalized === 'videogame'
  ) {
    return 'game';
  }
  return 'movie';
}

export function getMediaPinStyle(mediaType?: string | null): MediaPinStyle {
  const normalized = normalizeMediaType(mediaType);
  return MEDIA_PIN_STYLES[normalized];
}
