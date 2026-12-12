export interface UserProgressState {
  visitedIds: string[];
  bucketListIds: string[];
}

export interface UserProgressRepository {
  load(): Promise<UserProgressState>;
  save(state: UserProgressState): Promise<void>;
}

const STORAGE_KEY = 'cinephileatlas_user_progress_v1';
const LEGACY_STORAGE_KEY = 'filmatlas_user_progress_v1';

class LocalUserProgressRepository implements UserProgressRepository {
  async load(): Promise<UserProgressState> {
    try {
      const currentRaw = localStorage.getItem(STORAGE_KEY);
      if (currentRaw) {
        const parsed = JSON.parse(currentRaw) as Partial<UserProgressState>;
        return {
          visitedIds: Array.isArray(parsed.visitedIds) ? parsed.visitedIds : [],
          bucketListIds: Array.isArray(parsed.bucketListIds) ? parsed.bucketListIds : [],
        };
      }

      // Migrate seamlessly from legacy FilmAtlas key if present
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw) as Partial<UserProgressState>;
        const migrated: UserProgressState = {
          visitedIds: Array.isArray(parsed.visitedIds) ? parsed.visitedIds : [],
          bucketListIds: Array.isArray(parsed.bucketListIds) ? parsed.bucketListIds : [],
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        return migrated;
      }

      return { visitedIds: [], bucketListIds: [] };
    } catch {
      return { visitedIds: [], bucketListIds: [] };
    }
  }

  async save(state: UserProgressState): Promise<void> {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors in private browsing
    }
  }
}

export const userProgressService: UserProgressRepository = new LocalUserProgressRepository();
