import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  collection,
  doc,
  getDocs,
  getFirestore,
  orderBy,
  query,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import { getDownloadURL, getStorage, ref, uploadBytes, type FirebaseStorage } from 'firebase/storage';
import type { AccessStatus, FilmingLocation, MediaType } from '../types/location';
import { deriveContinent } from '../utils/geoUtils';
import { compressProofImageToDataUrl, dataUrlToBlob } from '../utils/imageCompression';
import { getMediaPinStyle, normalizeMediaType } from '../utils/mediaPinStyle';

export interface NewLocationSubmissionInput {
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
}

const IDB_NAME = 'cinephileatlas-community-db';
const LEGACY_IDB_NAME = 'filmatlas-community-db';
const IDB_STORE = 'submissions';
const IDB_VERSION = 1;
const LS_FALLBACK_KEY = 'cinephileatlas_community_submissions_v1';
const LEGACY_LS_FALLBACK_KEY = 'filmatlas_community_submissions_v1';

function getFirebaseConfig() {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
  const storageBucket = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim();

  if (!apiKey || !projectId || !storageBucket) {
    return null;
  }

  return {
    apiKey,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || `${projectId}.firebaseapp.com`,
    projectId,
    storageBucket,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim(),
    appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim(),
  };
}

let cachedServices: { app: FirebaseApp; db: Firestore; storage: FirebaseStorage } | null = null;

function getFirebaseServices() {
  if (cachedServices) return cachedServices;
  const config = getFirebaseConfig();
  if (!config) return null;

  const app = getApps().length > 0 ? getApps()[0] : initializeApp(config);
  const db = getFirestore(app);
  const storage = getStorage(app);
  cachedServices = { app, db, storage };
  return cachedServices;
}

export function isFirebaseConfigured(): boolean {
  return Boolean(getFirebaseConfig());
}

function openSubmissionsDb(dbName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }

    const request = indexedDB.open(dbName, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function readIdbStore(dbName: string): Promise<FilmingLocation[]> {
  try {
    const db = await openSubmissionsDb(dbName);
    return await new Promise<FilmingLocation[]>((resolve, reject) => {
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        resolve([]);
        return;
      }
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as FilmingLocation[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function readLocalSubmissions(): Promise<FilmingLocation[]> {
  try {
    const [primary, legacyIdb] = await Promise.all([
      readIdbStore(IDB_NAME),
      readIdbStore(LEGACY_IDB_NAME),
    ]);

    let legacyLs: FilmingLocation[] = [];
    try {
      const rawCurrent = localStorage.getItem(LS_FALLBACK_KEY);
      const rawLegacy = localStorage.getItem(LEGACY_LS_FALLBACK_KEY);
      if (rawCurrent) legacyLs = legacyLs.concat(JSON.parse(rawCurrent) as FilmingLocation[]);
      if (rawLegacy) legacyLs = legacyLs.concat(JSON.parse(rawLegacy) as FilmingLocation[]);
    } catch {
      // ignore
    }

    const mergedMap = new Map<string, FilmingLocation>();
    for (const item of [...primary, ...legacyIdb, ...legacyLs]) {
      if (item?.id && !mergedMap.has(item.id)) {
        mergedMap.set(item.id, item);
      }
    }

    const items = Array.from(mergedMap.values());
    items.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
    return items;
  } catch {
    return [];
  }
}

async function saveLocalSubmission(location: FilmingLocation): Promise<void> {
  try {
    const db = await openSubmissionsDb(IDB_NAME);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(location);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    try {
      const existing = await readLocalSubmissions();
      const next = [location, ...existing.filter((x) => x.id !== location.id)];
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(next));
    } catch {
      // If storage quota is full, the pin remains active in memory for this session
    }
  }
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

export function detectShotDiffersFromSet(
  realLocationName: string,
  movieSetting: string
): boolean {
  const realNorm = realLocationName.toLowerCase().trim();
  const settingNorm = movieSetting.toLowerCase().trim();
  if (!realNorm || !settingNorm) return false;

  const realTokens = realNorm
    .split(/[\s,/-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);
  const settingTokens = settingNorm
    .split(/[\s,/-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);

  const overlap = settingTokens.some((token) =>
    realTokens.some((rt) => rt === token || rt.includes(token) || token.includes(rt))
  );
  return !overlap;
}

class SubmissionsService {
  async getCommunityLocations(): Promise<FilmingLocation[]> {
    const firebase = getFirebaseServices();
    if (!firebase) {
      return readLocalSubmissions();
    }

    try {
      const q = query(
        collection(firebase.db, 'communityLocations'),
        orderBy('createdAt', 'desc')
      );
      const snapshot = await getDocs(q);
      return snapshot.docs.map((d) => d.data() as FilmingLocation);
    } catch {
      return readLocalSubmissions();
    }
  }

  async submitLocation(input: NewLocationSubmissionInput): Promise<FilmingLocation> {
    const id = `community-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const createdAt = new Date().toISOString();
    const { realSpot, realCity, realCountry } = parseLocationParts(input.realLocationName);

    const compressedDataUrl = await compressProofImageToDataUrl(input.proofFile);
    let sceneStillUrl = compressedDataUrl;

    const firebase = getFirebaseServices();
    if (firebase) {
      const blob = await dataUrlToBlob(compressedDataUrl);
      const storageRef = ref(firebase.storage, `proof-screenshots/${id}.jpg`);
      await uploadBytes(storageRef, blob, { contentType: 'image/jpeg' });
      sceneStillUrl = await getDownloadURL(storageRef);
    }

    const normalizedMedia = normalizeMediaType(input.mediaType);
    const pinStyle = getMediaPinStyle(normalizedMedia);
    const lat = Number(input.lat.toFixed(5));
    const lng = Number(input.lng.toFixed(5));

    const newLocation: FilmingLocation = {
      id,
      movieTitle: input.movieTitle.trim(),
      releaseYear: input.releaseYear,
      mediaType: normalizedMedia,
      accessStatus: input.accessStatus,
      visitorTip: input.visitorTip.trim() || undefined,
      youtubeTrailerUrl: input.youtubeTrailerUrl?.trim() || undefined,
      genres: [input.genre],
      realSpot,
      realCity,
      realCountry,
      continent: deriveContinent(lat, lng, realCountry),
      movieSetting: input.movieSetting.trim(),
      fictionalLocation: normalizedMedia === 'game' ? input.movieSetting.trim() : undefined,
      shotDiffersFromSet: input.shotDiffersFromSet,
      isStandIn: input.shotDiffersFromSet,
      lat,
      lng,
      sceneNote: input.sceneNote.trim(),
      posterAccent: pinStyle.fill,
      sceneStillUrl,
      proofImageUrl: sceneStillUrl,
      sceneVerified: Boolean(input.sceneVerified),
      isCommunityPin: true,
      createdAt,
    };

    if (firebase) {
      await setDoc(doc(firebase.db, 'communityLocations', id), newLocation);
    } else {
      await saveLocalSubmission(newLocation);
    }

    return newLocation;
  }
}

export const submissionsService = new SubmissionsService();
