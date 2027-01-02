import { supabase } from '../lib/supabase';
import type { AccessStatus, FilmingLocation, MediaType } from '../types/location';
import { deriveContinent } from '../utils/geoUtils';
import { compressProofImage } from '../utils/imageCompression';
import { getMediaPinStyle, normalizeMediaType } from '../utils/mediaPinStyle';

const STORAGE_BUCKET = 'location-proofs';

export interface CommunityLocationRow {
  id: string;
  title?: string;
  movie_title?: string;
  release_year?: number | null;
  media_type?: string;
  genre?: string | null;
  genres?: string[];
  location_name?: string;
  real_spot?: string;
  real_location?: string;
  city?: string | null;
  real_city?: string | null;
  country?: string | null;
  real_country?: string | null;
  continent?: string | null;
  fictional_location?: string | null;
  movie_setting?: string | null;
  shot_differs_from_set?: boolean | null;
  lat: number;
  lng: number;
  scene_description?: string | null;
  scene_note?: string | null;
  access_status?: string;
  visitor_tip?: string | null;
  youtube_url?: string | null;
  youtube_trailer_url?: string | null;
  proof_image_url?: string;
  scene_still_url?: string;
  scene_verified?: boolean;
  submitted_by?: string;
  submitted_by_username?: string | null;
  is_hidden?: boolean;
  created_at?: string;
}

export interface CreateCommunityLocationPayload {
  userId: string;
  username: string | null;
  movieTitle: string;
  releaseYear: number;
  mediaType: MediaType;
  accessStatus: AccessStatus;
  visitorTip: string;
  youtubeTrailerUrl?: string;
  genre: string;
  realLocationName: string;
  movieSetting: string;
  shotDiffersFromSet: boolean;
  sceneNote: string;
  lat: number;
  lng: number;
  proofFile: File;
  sceneVerified?: boolean;
  onStageChange?: (stage: 'uploading' | 'publishing') => void;
}

function parseLocationParts(rawName: string): {
  realSpot: string;
  realCity: string;
  realCountry: string;
} {
  const parts = rawName
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 3) {
    return {
      realSpot: parts[0],
      realCity: parts[1],
      realCountry: parts.slice(2).join(', '),
    };
  }
  if (parts.length === 2) {
    return {
      realSpot: parts[0],
      realCity: parts[1],
      realCountry: parts[1],
    };
  }
  return {
    realSpot: rawName.trim(),
    realCity: rawName.trim(),
    realCountry: 'Community Spot',
  };
}

function extractStoragePathFromPublicUrl(publicUrl?: string): string | null {
  if (!publicUrl) return null;
  const marker = `/storage/v1/object/public/${STORAGE_BUCKET}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return null;
  const rawPath = publicUrl.slice(idx + marker.length).split('?')[0];
  try {
    return decodeURIComponent(rawPath);
  } catch {
    return rawPath;
  }
}

export function mapCommunityRowToLocation(row: CommunityLocationRow): FilmingLocation {
  const rawId = String(row.id ?? '');
  const id = rawId.startsWith('community-') ? rawId : `community-${rawId}`;
  const mediaType = normalizeMediaType(row.media_type);
  const style = getMediaPinStyle(mediaType);
  const proofUrl = row.proof_image_url || row.scene_still_url || '';
  const realSpot = row.location_name || row.real_spot || row.real_location || 'Community Spot';
  const realCity = row.city || row.real_city || realSpot;
  const realCountry = row.country || row.real_country || 'Community';
  const lat = Number(row.lat);
  const lng = Number(row.lng);
  const fictionalSetting = row.fictional_location || row.movie_setting || '';
  const movieSetting = fictionalSetting || realSpot;
  const genres =
    Array.isArray(row.genres) && row.genres.length > 0
      ? row.genres
      : row.genre
        ? [row.genre]
        : ['Drama'];

  const accessStatus: AccessStatus =
    row.access_status === 'ticketed' || row.access_status === 'private_exterior'
      ? row.access_status
      : 'public';

  const derivedShotDiffers =
    typeof row.shot_differs_from_set === 'boolean'
      ? row.shot_differs_from_set
      : Boolean(
          fictionalSetting &&
            !realSpot.toLowerCase().includes(fictionalSetting.toLowerCase()) &&
            !realCity.toLowerCase().includes(fictionalSetting.toLowerCase()) &&
            !fictionalSetting.toLowerCase().includes(realCity.toLowerCase())
        );

  return {
    id,
    communityRowId: rawId.replace(/^community-/, ''),
    movieTitle: row.title || row.movie_title || 'Untitled Spot',
    releaseYear: Number(row.release_year) || new Date().getFullYear(),
    mediaType,
    accessStatus,
    visitorTip: row.visitor_tip || undefined,
    youtubeTrailerUrl: row.youtube_url || row.youtube_trailer_url || undefined,
    genres,
    realSpot,
    realCity,
    realCountry,
    continent: row.continent?.trim() || deriveContinent(lat, lng, realCountry),
    movieSetting,
    fictionalLocation: fictionalSetting || undefined,
    shotDiffersFromSet: derivedShotDiffers,
    isStandIn: derivedShotDiffers,
    lat,
    lng,
    sceneNote: row.scene_description || row.scene_note || '',
    posterAccent: style.fill,
    sceneStillUrl: proofUrl || undefined,
    proofImageUrl: proofUrl || undefined,
    sceneVerified: Boolean(row.scene_verified),
    isCommunityPin: true,
    isCommunity: true,
    isHidden: Boolean(row.is_hidden),
    submittedBy: row.submitted_by,
    submittedByUsername: row.submitted_by_username ?? null,
    createdAt: row.created_at,
  };
}

export async function uploadLocationProof(file: File, userId: string): Promise<string> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }

  const compressedBlob = await compressProofImage(file);
  const filePath = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(filePath, compressedBlob, {
      contentType: 'image/jpeg',
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Screenshot upload failed: ${uploadError.message}`);
  }

  const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(filePath);
  if (!data?.publicUrl) {
    throw new Error('Could not resolve public URL for uploaded screenshot.');
  }

  return data.publicUrl;
}

export async function fetchCommunityLocations(): Promise<FilmingLocation[]> {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('community_locations')
    .select('*')
    .or('is_hidden.eq.false,is_hidden.is.null')
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('Could not load community_locations from Supabase:', error.message);
    return [];
  }

  return ((data ?? []) as CommunityLocationRow[])
    .filter((row) => !row.is_hidden)
    .map(mapCommunityRowToLocation);
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function fetchCommunityLocationsByIds(
  locationIds: string[]
): Promise<FilmingLocation[]> {
  if (!supabase || locationIds.length === 0) return [];

  const cleanUuids = Array.from(
    new Set(
      locationIds
        .map((id) => id.replace(/^community-/, '').trim())
        .filter((id) => UUID_REGEX.test(id))
    )
  );

  if (cleanUuids.length === 0) return [];

  const { data, error } = await supabase
    .from('community_locations')
    .select('*')
    .in('id', cleanUuids)
    .or('is_hidden.eq.false,is_hidden.is.null');

  if (error || !data) {
    return [];
  }

  return (data as CommunityLocationRow[])
    .filter((row) => !row.is_hidden)
    .map(mapCommunityRowToLocation);
}

export async function createCommunityLocation(
  payload: CreateCommunityLocationPayload
): Promise<FilmingLocation> {
  if (!supabase) {
    throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  }

  payload.onStageChange?.('uploading');
  const proofImageUrl = await uploadLocationProof(payload.proofFile, payload.userId);

  payload.onStageChange?.('publishing');
  const { realSpot, realCity, realCountry } = parseLocationParts(payload.realLocationName);
  const normalizedMedia = normalizeMediaType(payload.mediaType);
  const trimmedSetting = payload.movieSetting.trim();
  const lat = Number(payload.lat.toFixed(5));
  const lng = Number(payload.lng.toFixed(5));
  const continent = deriveContinent(lat, lng, realCountry);

  const insertRecord = {
    title: payload.movieTitle.trim(),
    media_type: normalizedMedia,
    release_year: payload.releaseYear,
    genre: payload.genre,
    location_name: realSpot,
    city: realCity,
    country: realCountry,
    continent,
    fictional_location: trimmedSetting || null,
    shot_differs_from_set: payload.shotDiffersFromSet,
    lat,
    lng,
    scene_description: payload.sceneNote.trim(),
    access_status: payload.accessStatus,
    visitor_tip: payload.visitorTip.trim() || null,
    youtube_url: payload.youtubeTrailerUrl?.trim() || null,
    proof_image_url: proofImageUrl,
    scene_verified: Boolean(payload.sceneVerified),
    submitted_by: payload.userId,
    submitted_by_username: payload.username,
  };

  const { data, error } = await supabase
    .from('community_locations')
    .insert(insertRecord)
    .select()
    .single();

  if (error || !data) {
    // Clean up orphaned uploaded proof image on insert failure
    const storagePath = extractStoragePathFromPublicUrl(proofImageUrl);
    if (storagePath) {
      await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
    }
    throw new Error(error?.message || 'Failed to publish community filming location.');
  }

  return mapCommunityRowToLocation(data as CommunityLocationRow);
}

export async function fetchAllCommunityLocationsAdmin(
  includeHidden = true
): Promise<FilmingLocation[]> {
  if (!supabase) return [];

  let query = supabase
    .from('community_locations')
    .select('*')
    .order('created_at', { ascending: false });

  if (!includeHidden) {
    query = query.or('is_hidden.eq.false,is_hidden.is.null');
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`Could not load community locations: ${error.message}`);
  }

  return ((data ?? []) as CommunityLocationRow[]).map(mapCommunityRowToLocation);
}

export async function setCommunityLocationHidden(
  rowId: string,
  isHidden: boolean
): Promise<FilmingLocation | null> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }

  const cleanRowId = rowId.replace(/^community-/, '');
  const { data, error } = await supabase
    .from('community_locations')
    .update({ is_hidden: isHidden })
    .eq('id', cleanRowId)
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to ${isHidden ? 'hide' : 'unhide'} pin: ${error.message}`);
  }

  return data ? mapCommunityRowToLocation(data as CommunityLocationRow) : null;
}

export async function hideCommunityLocation(rowId: string): Promise<void> {
  await setCommunityLocationHidden(rowId, true);
}

export async function deleteCommunityLocation(
  rowId: string,
  proofImageUrl?: string
): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }

  const cleanRowId = rowId.replace(/^community-/, '');
  const { error } = await supabase
    .from('community_locations')
    .delete()
    .eq('id', cleanRowId);

  if (error) {
    throw new Error(`Failed to delete pin: ${error.message}`);
  }

  const storagePath = extractStoragePathFromPublicUrl(proofImageUrl);
  if (storagePath) {
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
  }
}
