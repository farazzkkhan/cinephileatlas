import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  MessageSquarePlus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchAllCommunityLocationsAdmin,
  setCommunityLocationHidden,
} from '../services/communityLocationsService';
import {
  adminMarkPinVerified,
  adminRequeuePin,
  adminToggleCommunityHiddenVerification,
  buildVerificationMonitorSummary,
  fetchAllPinVerifications,
  fetchRecentAgentRuns,
  type AgentRunRecord,
  type MonitorPinRow,
  type PinVerificationRecord,
} from '../services/pinVerificationService';
import type { FilmingLocation } from '../types/location';
import { getMediaPinStyle } from '../utils/mediaPinStyle';
import { CinemaAvatar } from './CinemaAvatar';

export type AdminSectionTab = 'overview' | 'queue' | 'community';
export type QueueStatusFilter =
  | 'needs_review'
  | 'flagged'
  | 'verified'
  | 'unverifiable'
  | 'remaining'
  | 'all';
export type QueueSourceFilter = 'all' | 'community' | 'seed';
export type QueueSort = 'lowest_confidence' | 'newest_checked' | 'community_first';

interface AdminConsolePageProps {
  allLocations: FilmingLocation[];
  onBackToMap: () => void;
  onInspectPin: (location: FilmingLocation) => void;
  onCommunityPinHidden?: (locationId: string) => void;
  onCommunityPinRestored?: (location: FilmingLocation) => void;
}

interface AdminToastState {
  id: number;
  kind: 'success' | 'error';
  message: string;
}

function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'No runs yet';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Unknown';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function formatRelation(relation?: string | null): string {
  switch (relation) {
    case 'shot_on_location':
      return 'Shot on Location';
    case 'real_life_inspiration':
      return 'Real-Life Inspiration';
    case 'set_here_filmed_elsewhere':
      return 'Set Here / Filmed Elsewhere';
    default:
      return 'Unknown';
  }
}

function statusBadgeClasses(status: string): string {
  switch (status) {
    case 'verified':
    case 'completed':
      return 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300';
    case 'needs_review':
    case 'running':
      return 'bg-amber-500/15 border-amber-400/35 text-amber-200';
    case 'flagged':
    case 'failed':
      return 'bg-rose-500/15 border-rose-400/35 text-rose-200';
    case 'unverifiable':
      return 'bg-zinc-500/20 border-zinc-400/30 text-zinc-300';
    default:
      return 'bg-sky-500/15 border-sky-400/30 text-sky-200';
  }
}

export function AdminConsolePage({
  allLocations,
  onBackToMap,
  onInspectPin,
  onCommunityPinHidden,
  onCommunityPinRestored,
}: AdminConsolePageProps) {
  const {
    user,
    profile,
    isLoading: isAuthLoading,
    isSupabaseReady,
    authError,
    signInWithGoogle,
    clearAuthError,
  } = useAuth();

  const isAdmin = Boolean(user && profile?.is_admin === true);

  const [activeTab, setActiveTab] = useState<AdminSectionTab>('overview');
  const [verifications, setVerifications] = useState<PinVerificationRecord[]>([]);
  const [runsAvailable, setRunsAvailable] = useState(true);
  const [recentRuns, setRecentRuns] = useState<AgentRunRecord[]>([]);
  const [adminCommunityPins, setAdminCommunityPins] = useState<FilmingLocation[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Review Queue controls
  const [queueFilter, setQueueFilter] = useState<QueueStatusFilter>('needs_review');
  const [sourceFilter, setSourceFilter] = useState<QueueSourceFilter>('all');
  const [queueSort, setQueueSort] = useState<QueueSort>('lowest_confidence');
  const [queueSearch, setQueueSearch] = useState('');
  const [queuePageSize, setQueuePageSize] = useState(25);
  const defaultQueueInitializedRef = useRef(false);

  // Admin note & inline action state
  const [noteOpenId, setNoteOpenId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Community Pins tab controls
  const [includeHiddenCommunity, setIncludeHiddenCommunity] = useState(true);
  const [communitySearch, setCommunitySearch] = useState('');

  // Inline feedback toast
  const [toast, setToast] = useState<AdminToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((kind: 'success' | 'error', message: string) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), kind, message });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const loadAdminDashboardData = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoadingData(true);
    setLoadError(null);
    try {
      const [verRows, runsRes, communityRows] = await Promise.all([
        fetchAllPinVerifications(),
        fetchRecentAgentRuns(15),
        fetchAllCommunityLocationsAdmin(true),
      ]);
      setVerifications(verRows);
      setRunsAvailable(runsRes.available);
      setRecentRuns(runsRes.runs);
      setAdminCommunityPins(communityRows);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to load admin console data.';
      setLoadError(message);
    } finally {
      setIsLoadingData(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAuthLoading && isAdmin) {
      void loadAdminDashboardData();
    }
  }, [isAuthLoading, isAdmin, loadAdminDashboardData]);

  // Combine seed/dynamic pins + live admin community pins (excluding hidden from summary denominator)
  const combinedActiveLocations = useMemo(() => {
    const map = new Map<string, FilmingLocation>();
    for (const loc of allLocations) {
      if (!loc.isHidden) {
        map.set(loc.id, loc);
      }
    }
    for (const comm of adminCommunityPins) {
      if (comm.isHidden) {
        map.delete(comm.id);
      } else {
        map.set(comm.id, comm);
      }
    }
    return Array.from(map.values());
  }, [allLocations, adminCommunityPins]);

  const hiddenCommunityMap = useMemo(() => {
    const map = new Map<string, FilmingLocation>();
    for (const comm of adminCommunityPins) {
      if (comm.isHidden) {
        map.set(comm.id, comm);
      }
    }
    return map;
  }, [adminCommunityPins]);

  const summary = useMemo(
    () => buildVerificationMonitorSummary(combinedActiveLocations, verifications),
    [combinedActiveLocations, verifications]
  );

  // Include hidden community pins inside Queue rows too when viewing Flagged / All so admins can Unhide them
  const allQueueRows = useMemo(() => {
    const rows = [...summary.rows];
    if (hiddenCommunityMap.size === 0) return rows;

    const verMap = new Map<string, PinVerificationRecord>();
    for (const v of verifications) {
      verMap.set(v.location_id, v);
      if (!v.location_id.startsWith('community-') && v.source_type === 'community') {
        verMap.set(`community-${v.location_id}`, v);
      }
    }

    const existingIds = new Set(rows.map((r) => r.locationId));
    for (const hiddenLoc of hiddenCommunityMap.values()) {
      if (existingIds.has(hiddenLoc.id)) continue;
      const bareId = hiddenLoc.id.replace(/^community-/, '');
      const ver = verMap.get(hiddenLoc.id) ?? verMap.get(bareId) ?? null;
      rows.push({
        locationId: hiddenLoc.id,
        sourceTable: 'community',
        location: hiddenLoc,
        verification: ver,
        effectiveStatus: ver && ver.status !== 'pending' ? ver.status : 'flagged',
      });
    }
    return rows;
  }, [summary.rows, hiddenCommunityMap, verifications]);

  useEffect(() => {
    if (defaultQueueInitializedRef.current || verifications.length === 0) return;
    defaultQueueInitializedRef.current = true;
    if (summary.needsReview > 0) setQueueFilter('needs_review');
    else if (summary.flagged > 0) setQueueFilter('flagged');
    else setQueueFilter('all');
  }, [verifications.length, summary.needsReview, summary.flagged]);

  const filteredQueueRows = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    const list = allQueueRows.filter((row) => {
      if (queueFilter !== 'all' && row.effectiveStatus !== queueFilter) {
        return false;
      }
      if (sourceFilter !== 'all' && row.sourceTable !== sourceFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.location.movieTitle.toLowerCase().includes(q) ||
        row.location.realCity.toLowerCase().includes(q) ||
        row.location.realCountry.toLowerCase().includes(q) ||
        row.location.realSpot.toLowerCase().includes(q) ||
        row.locationId.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      if (queueSort === 'community_first') {
        if (a.sourceTable !== b.sourceTable) {
          return a.sourceTable === 'community' ? -1 : 1;
        }
      }
      if (queueSort === 'newest_checked') {
        const msA = a.verification?.last_checked_at
          ? Date.parse(a.verification.last_checked_at)
          : 0;
        const msB = b.verification?.last_checked_at
          ? Date.parse(b.verification.last_checked_at)
          : 0;
        if (msA !== msB) return msB - msA;
      }
      const confA = a.verification?.confidence ?? 999;
      const confB = b.verification?.confidence ?? 999;
      if (confA !== confB) return confA - confB;
      return a.location.movieTitle.localeCompare(b.location.movieTitle);
    });

    return list;
  }, [allQueueRows, queueFilter, sourceFilter, queueSort, queueSearch]);

  const filteredCommunityPins = useMemo(() => {
    const q = communitySearch.trim().toLowerCase();
    return adminCommunityPins.filter((pin) => {
      if (!includeHiddenCommunity && pin.isHidden) return false;
      if (!q) return true;
      return (
        pin.movieTitle.toLowerCase().includes(q) ||
        pin.realCity.toLowerCase().includes(q) ||
        pin.realSpot.toLowerCase().includes(q) ||
        (pin.submittedByUsername ?? '').toLowerCase().includes(q) ||
        pin.id.toLowerCase().includes(q)
      );
    });
  }, [adminCommunityPins, includeHiddenCommunity, communitySearch]);

  const upsertVerificationLocal = (record: PinVerificationRecord) => {
    setVerifications((prev) => {
      const bare = record.location_id.replace(/^community-/, '');
      const rest = prev.filter(
        (v) => v.location_id !== record.location_id && v.location_id !== bare
      );
      return [record, ...rest];
    });
  };

  const handleMarkVerified = async (row: MonitorPinRow) => {
    setBusyId(row.locationId);
    try {
      const note = noteDrafts[row.locationId] ?? row.verification?.admin_note ?? '';
      const updated = await adminMarkPinVerified(row.locationId, row.sourceTable, note);
      upsertVerificationLocal(updated);
      setNoteOpenId(null);
      showToast('success', `Marked "${row.location.movieTitle}" as Verified.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to verify pin.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleQueueHide = async (row: MonitorPinRow) => {
    const isCommunity =
      row.sourceTable === 'community' || row.locationId.startsWith('community-');
    const currentlyHidden = Boolean(row.location.isHidden);
    const nextHide = isCommunity ? !currentlyHidden : true;

    setBusyId(row.locationId);
    try {
      const { updatedLocation, verification } = await adminToggleCommunityHiddenVerification(
        row.locationId,
        row.sourceTable,
        nextHide,
        row.verification?.status ?? null
      );
      upsertVerificationLocal(verification);

      if (isCommunity && updatedLocation) {
        setAdminCommunityPins((prev) =>
          prev.map((p) => (p.id === updatedLocation.id ? updatedLocation : p))
        );
        if (nextHide) {
          onCommunityPinHidden?.(updatedLocation.id);
        } else {
          onCommunityPinRestored?.(updatedLocation);
        }
      }

      showToast(
        'success',
        isCommunity
          ? nextHide
            ? `Hid community pin "${row.location.movieTitle}" from the public map.`
            : `Restored "${row.location.movieTitle}" to the public map.`
          : `Flagged seed pin "${row.location.movieTitle}" in verification queue.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Moderation update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRequeue = async (row: MonitorPinRow) => {
    setBusyId(row.locationId);
    try {
      const updated = await adminRequeuePin(row.locationId, row.sourceTable);
      upsertVerificationLocal(updated);
      showToast('success', `Re-queued "${row.location.movieTitle}" for AI inspection.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to re-queue pin.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleCommunityRowHidden = async (pin: FilmingLocation) => {
    const nextHide = !Boolean(pin.isHidden);
    setBusyId(pin.id);
    try {
      const updated = await setCommunityLocationHidden(pin.id, nextHide);
      if (updated) {
        setAdminCommunityPins((prev) =>
          prev.map((p) => (p.id === updated.id ? updated : p))
        );
        if (nextHide) {
          onCommunityPinHidden?.(updated.id);
        } else {
          onCommunityPinRestored?.(updated);
        }
      }
      showToast(
        'success',
        nextHide
          ? `Hidden "${pin.movieTitle}" from public map.`
          : `Unhidden "${pin.movieTitle}" — now visible on map.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not update pin visibility.');
    } finally {
      setBusyId(null);
    }
  };

  // --- STRICT 4-STATE ACCESS GATE ---

  // 1. Auth / Profile Loading
  if (isAuthLoading) {
    return (
      <div className="fixed inset-0 h-dvh w-full bg-zinc-950 text-zinc-100 overflow-y-auto overflow-x-hidden flex flex-col items-center justify-center p-6">
        <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-white/10 flex items-center justify-center shadow-xl">
          <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
        </div>
        <p className="mt-4 text-sm font-semibold text-zinc-300">
          Verifying admin session...
        </p>
      </div>
    );
  }

  // 2. Signed Out
  if (!user) {
    return (
      <div className="fixed inset-0 h-dvh w-full bg-zinc-950 text-zinc-100 overflow-y-auto overflow-x-hidden flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-3xl bg-zinc-900/85 backdrop-blur-xl border border-white/12 p-6 sm:p-8 shadow-2xl space-y-5 text-center">
          <div className="w-14 h-14 rounded-2xl bg-sky-500/15 border border-sky-400/30 text-sky-400 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-400">
              CinephileAtlas
            </div>
            <h1 className="text-xl font-extrabold text-white">Admin Sign-In Required</h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Sign in with an authorized administrator Google account to manage AI verification
              queues and community pins.
            </p>
          </div>

          {authError && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-3 py-2 text-xs text-rose-200 text-left">
              {authError}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            {isSupabaseReady ? (
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  void signInWithGoogle();
                }}
                className="w-full min-h-[44px] px-4 rounded-xl bg-white hover:bg-zinc-100 text-zinc-950 text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-lg transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4 text-rose-600" />
                <span>Sign in with Google</span>
              </button>
            ) : (
              <div className="rounded-xl bg-zinc-950/70 border border-white/10 px-3 py-2.5 text-xs text-zinc-400">
                Supabase authentication is not configured in this environment.
              </div>
            )}

            <button
              type="button"
              onClick={onBackToMap}
              className="w-full min-h-[42px] px-4 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-bold text-zinc-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Map</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. Signed In, Not Admin
  if (profile?.is_admin !== true) {
    return (
      <div className="fixed inset-0 h-dvh w-full bg-zinc-950 text-zinc-100 overflow-y-auto overflow-x-hidden flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-3xl bg-zinc-900/85 backdrop-blur-xl border border-rose-500/25 p-6 sm:p-8 shadow-2xl space-y-5 text-center">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-400/35 text-rose-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-rose-400">
              403 · Restricted Area
            </div>
            <h1 className="text-xl font-extrabold text-white">Access Restricted</h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Signed in as{' '}
              <span className="font-semibold text-zinc-200">
                {profile?.username ? `@${profile.username}` : user.email ?? 'Explorer'}
              </span>
              . Administrator privileges are required to view the CinephileAtlas console.
            </p>
          </div>

          <button
            type="button"
            onClick={onBackToMap}
            className="w-full min-h-[44px] px-4 rounded-xl bg-white hover:bg-zinc-100 text-zinc-950 text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Map</span>
          </button>
        </div>
      </div>
    );
  }

  // 4. Full Admin Console (is_admin === true)
  const pctChecked =
    summary.total > 0 ? Math.round((summary.checked / summary.total) * 1000) / 10 : 0;

  const queueFilterPills: Array<{ id: QueueStatusFilter; label: string; count: number }> = [
    { id: 'needs_review', label: 'Needs Review', count: summary.needsReview },
    { id: 'flagged', label: 'Flagged', count: summary.flagged + hiddenCommunityMap.size },
    { id: 'verified', label: 'Verified', count: summary.verified },
    { id: 'unverifiable', label: 'Unverifiable', count: summary.unverifiable },
    { id: 'remaining', label: 'Remaining', count: summary.remaining },
    { id: 'all', label: 'All', count: allQueueRows.length },
  ];

  const displayedQueueRows = filteredQueueRows.slice(0, queuePageSize);

  return (
    <div
      style={{ paddingBottom: 'max(2.5rem, env(safe-area-inset-bottom))' }}
      className="fixed inset-0 h-dvh w-full bg-zinc-950 text-zinc-100 overflow-y-auto overflow-x-hidden overscroll-contain atlas-scroll"
    >
      {/* Subtle Top Atmospheric Gradient */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-gradient-to-b from-sky-500/10 via-rose-500/5 to-transparent" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6">
        {/* Console Header */}
        <header className="rounded-2xl bg-zinc-900/85 backdrop-blur-xl border border-white/12 p-4 sm:p-5 shadow-xl flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <CinemaAvatar
              avatarUrl={profile?.avatar_url}
              username={profile?.username}
              size={44}
              className="border-2 border-sky-400/70 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
                  CinephileAtlas · Admin Console
                </h1>
                {profile?.username && (
                  <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/30 text-[11px] font-mono font-semibold text-sky-300">
                    @{profile.username}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-zinc-300">
                  <Clock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>
                    {summary.lastCheckedAt
                      ? `Last checked: ${formatRelativeTime(summary.lastCheckedAt)}`
                      : 'No runs yet'}
                  </span>
                </span>
                {summary.isStale48h && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-semibold">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>Stale (&gt;48h)</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadAdminDashboardData()}
              disabled={isLoadingData}
              className="min-h-[40px] px-3.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-bold text-zinc-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {isLoadingData ? (
                <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
              ) : (
                <RefreshCw className="w-4 h-4 text-sky-400" />
              )}
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={onBackToMap}
              className="min-h-[40px] px-4 rounded-xl bg-white hover:bg-zinc-100 text-zinc-950 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-md transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Map</span>
            </button>
          </div>
        </header>

        {/* Primary Section Navigation Tabs */}
        <nav
          aria-label="Admin Console Sections"
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
        >
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`shrink-0 min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold border inline-flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'overview'
                ? 'bg-sky-500/20 border-sky-400/50 text-white shadow-sm'
                : 'bg-zinc-900/70 border-white/10 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
            }`}
          >
            <Activity className="w-4 h-4 text-sky-400" />
            <span>Overview</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`shrink-0 min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold border inline-flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'queue'
                ? 'bg-amber-500/20 border-amber-400/50 text-white shadow-sm'
                : 'bg-zinc-900/70 border-white/10 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
            }`}
          >
            <ShieldCheck className="w-4 h-4 text-amber-400" />
            <span>Review Queue</span>
            {summary.needsReview > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-amber-400 text-zinc-950 font-mono text-[11px] font-extrabold">
                {summary.needsReview}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('community')}
            className={`shrink-0 min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold border inline-flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'community'
                ? 'bg-emerald-500/20 border-emerald-400/50 text-white shadow-sm'
                : 'bg-zinc-900/70 border-white/10 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
            }`}
          >
            <Users className="w-4 h-4 text-emerald-400" />
            <span>Community Pins</span>
            <span className="px-2 py-0.5 rounded-full bg-white/10 text-zinc-200 font-mono text-[11px]">
              {adminCommunityPins.length}
            </span>
          </button>
        </nav>

        {loadError && (
          <div className="rounded-2xl bg-rose-500/15 border border-rose-400/40 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-center justify-between gap-3">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void loadAdminDashboardData()}
              className="px-3 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 text-xs font-bold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* Progress Bar + Breakdown */}
            <section className="rounded-2xl bg-zinc-900/80 border border-white/12 p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div>
                  <div className="text-xs font-mono uppercase tracking-[0.16em] text-sky-400">
                    Autonomous Verification Coverage
                  </div>
                  <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold text-white font-mono">
                    {summary.checked.toLocaleString()}{' '}
                    <span className="text-zinc-500 text-lg font-normal">
                      / {summary.total.toLocaleString()} checked
                    </span>
                  </h2>
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold font-mono text-sky-300">
                  {pctChecked}%
                </div>
              </div>

              <div className="h-3.5 w-full rounded-full bg-zinc-950 border border-white/10 overflow-hidden">
                <div
                  style={{ width: `${Math.min(100, pctChecked)}%` }}
                  className="h-full rounded-full bg-gradient-to-r from-sky-500 via-emerald-500 to-amber-400 transition-all duration-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-zinc-400">
                <span>
                  Community:{' '}
                  <strong className="text-zinc-100">
                    {summary.communityChecked.toLocaleString()}/
                    {summary.communityTotal.toLocaleString()}
                  </strong>{' '}
                  checked
                </span>
                <span className="text-zinc-600">·</span>
                <span>
                  Seed:{' '}
                  <strong className="text-zinc-100">
                    {summary.seedChecked.toLocaleString()}/
                    {summary.seedTotal.toLocaleString()}
                  </strong>{' '}
                  checked
                </span>
              </div>
            </section>

            {/* 5 KPI Cards */}
            <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {[
                {
                  id: 'verified' as QueueStatusFilter,
                  label: 'Verified',
                  count: summary.verified,
                  border: 'border-emerald-500/30 hover:border-emerald-400/60',
                  accent: 'text-emerald-400',
                  sub: 'Confirmed matches',
                },
                {
                  id: 'needs_review' as QueueStatusFilter,
                  label: 'Needs Review',
                  count: summary.needsReview,
                  border: 'border-amber-500/35 hover:border-amber-400/65',
                  accent: 'text-amber-300',
                  sub: 'Awaiting human check',
                },
                {
                  id: 'flagged' as QueueStatusFilter,
                  label: 'Flagged',
                  count: summary.flagged,
                  border: 'border-rose-500/35 hover:border-rose-400/65',
                  accent: 'text-rose-300',
                  sub: 'Suspected issue',
                },
                {
                  id: 'unverifiable' as QueueStatusFilter,
                  label: 'Unverifiable',
                  count: summary.unverifiable,
                  border: 'border-zinc-600/40 hover:border-zinc-400/60',
                  accent: 'text-zinc-300',
                  sub: 'Insufficient evidence',
                },
                {
                  id: 'remaining' as QueueStatusFilter,
                  label: 'Remaining',
                  count: summary.remaining,
                  border: 'border-sky-500/30 hover:border-sky-400/60',
                  accent: 'text-sky-300',
                  sub: 'Queued / unchecked',
                },
              ].map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => {
                    setQueueFilter(card.id);
                    setActiveTab('queue');
                  }}
                  className={`text-left rounded-2xl bg-zinc-900/80 border ${card.border} p-4 transition-all hover:bg-zinc-900 cursor-pointer`}
                >
                  <div className={`text-[11px] font-bold uppercase tracking-wider ${card.accent}`}>
                    {card.label}
                  </div>
                  <div className="mt-1.5 text-2xl font-extrabold font-mono text-white">
                    {card.count.toLocaleString()}
                  </div>
                  <div className="mt-1 text-[11px] text-zinc-500">{card.sub}</div>
                </button>
              ))}
            </section>

            {/* Recent Agent Runs (Latest 15) */}
            <section className="rounded-2xl bg-zinc-900/80 border border-white/12 overflow-hidden">
              <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-sky-400" />
                  <h2 className="text-sm font-bold text-white">
                    Recent Agent Runs (Latest 15)
                  </h2>
                </div>
                <span className="text-[11px] font-mono text-zinc-400">
                  {recentRuns.length} logged
                </span>
              </div>

              {!runsAvailable ? (
                <div className="p-5 text-xs text-zinc-400">
                  <code className="text-zinc-200">public.agent_runs</code> is not available yet or
                  has no readable policy. Run the verification agent migration in{' '}
                  <code className="text-zinc-200">supabase/schema.sql</code> to track per-run
                  batches.
                </div>
              ) : recentRuns.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-400">
                  No agent runs recorded yet. Trigger the GitHub Action or run{' '}
                  <code className="text-zinc-200">scripts/verify-agent</code> locally.
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-white/10 bg-zinc-950/60 text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                          <th className="py-3 px-4">Started</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4">Trigger</th>
                          <th className="py-3 px-4">Provider</th>
                          <th className="py-3 px-4">Processed</th>
                          <th className="py-3 px-4">Outcomes</th>
                          <th className="py-3 px-4">Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/8">
                        {recentRuns.map((run) => (
                          <tr key={run.id} className="hover:bg-white/3">
                            <td className="py-3 px-4 font-mono text-zinc-200 whitespace-nowrap">
                              <div>{formatRelativeTime(run.started_at)}</div>
                              <div className="text-[10px] text-zinc-500">
                                {new Date(run.started_at).toLocaleString()}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${statusBadgeClasses(
                                  run.status
                                )}`}
                              >
                                {run.status}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-zinc-300 font-mono">
                              {run.trigger_source || 'manual'}
                            </td>
                            <td className="py-3 px-4 text-zinc-300 font-mono">
                              {run.llm_provider || 'deterministic'}
                            </td>
                            <td className="py-3 px-4 font-mono text-zinc-200">
                              {run.processed_count}/{run.batch_size}
                            </td>
                            <td className="py-3 px-4 font-mono text-[11px] whitespace-nowrap">
                              <span className="text-emerald-300">{run.verified_count}V</span>{' '}
                              <span className="text-zinc-600">·</span>{' '}
                              <span className="text-amber-300">{run.needs_review_count}NR</span>{' '}
                              <span className="text-zinc-600">·</span>{' '}
                              <span className="text-rose-300">{run.flagged_count}F</span>{' '}
                              <span className="text-zinc-600">·</span>{' '}
                              <span className="text-zinc-400">{run.unverifiable_count}U</span>
                              {run.error_count > 0 && (
                                <>
                                  {' '}
                                  <span className="text-zinc-600">·</span>{' '}
                                  <span className="text-rose-400 font-bold">
                                    {run.error_count} Err
                                  </span>
                                </>
                              )}
                            </td>
                            <td className="py-3 px-4 text-zinc-400 max-w-xs truncate">
                              {run.notes || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Cards */}
                  <div className="md:hidden divide-y divide-white/10">
                    {recentRuns.map((run) => (
                      <div key={run.id} className="p-4 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-zinc-200">
                            {formatRelativeTime(run.started_at)} · {run.trigger_source || 'manual'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${statusBadgeClasses(
                              run.status
                            )}`}
                          >
                            {run.status}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-zinc-400">
                          {run.llm_provider || 'deterministic'} · {run.processed_count}/
                          {run.batch_size} processed
                        </div>
                        <div className="font-mono text-[11px]">
                          <span className="text-emerald-300">{run.verified_count} verified</span> ·{' '}
                          <span className="text-amber-300">{run.needs_review_count} review</span> ·{' '}
                          <span className="text-rose-300">{run.flagged_count} flagged</span> ·{' '}
                          <span className="text-zinc-400">{run.unverifiable_count} unverified</span>
                          {run.error_count > 0 && (
                            <span className="text-rose-400"> · {run.error_count} errors</span>
                          )}
                        </div>
                        {run.notes && <p className="text-[11px] text-zinc-400">{run.notes}</p>}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: REVIEW QUEUE */}
        {activeTab === 'queue' && (
          <div className="space-y-4">
            {/* Queue Toolbar */}
            <div className="rounded-2xl bg-zinc-900/80 border border-white/12 p-4 space-y-3">
              {/* Status Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {queueFilterPills.map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => {
                      setQueueFilter(pill.id);
                      setQueuePageSize(25);
                    }}
                    className={`shrink-0 h-8 px-3 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                      queueFilter === pill.id
                        ? 'bg-sky-500 text-zinc-950 border-sky-300 font-bold'
                        : 'bg-zinc-950/70 text-zinc-300 border-white/10 hover:bg-zinc-800'
                    }`}
                  >
                    {pill.label}{' '}
                    <span className="opacity-75 font-mono">({pill.count.toLocaleString()})</span>
                  </button>
                ))}
              </div>

              {/* Search + Source Filter + Sort */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={queueSearch}
                    onChange={(e) => setQueueSearch(e.target.value)}
                    placeholder="Search title, city, spot, or location_id..."
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-zinc-950 border border-white/12 text-xs text-white placeholder:text-zinc-500 focus:outline-hidden focus:border-sky-400"
                  />
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="inline-flex rounded-xl bg-zinc-950 border border-white/12 p-1">
                    {(['all', 'community', 'seed'] as QueueSourceFilter[]).map((src) => (
                      <button
                        key={src}
                        type="button"
                        onClick={() => setSourceFilter(src)}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold capitalize transition-colors cursor-pointer ${
                          sourceFilter === src
                            ? 'bg-zinc-800 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {src}
                      </button>
                    ))}
                  </div>

                  <select
                    value={queueSort}
                    onChange={(e) => setQueueSort(e.target.value as QueueSort)}
                    aria-label="Sort queue"
                    className="h-10 px-3 rounded-xl bg-zinc-950 border border-white/12 text-xs text-zinc-200 focus:outline-hidden cursor-pointer"
                  >
                    <option value="lowest_confidence">Lowest Confidence</option>
                    <option value="newest_checked">Newest Checked</option>
                    <option value="community_first">Community First</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Queue Items */}
            {filteredQueueRows.length === 0 ? (
              <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-10 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                <p className="text-sm font-bold text-white">No pins match these filters</p>
                <p className="text-xs text-zinc-400">
                  Try switching status filters or clearing the search box.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {displayedQueueRows.map((row) => {
                  const mediaStyle = getMediaPinStyle(row.location.mediaType);
                  const isBusy = busyId === row.locationId;
                  const isCommunity =
                    row.sourceTable === 'community' || row.locationId.startsWith('community-');
                  const noteOpen = noteOpenId === row.locationId;
                  const draftNote =
                    noteDrafts[row.locationId] ?? row.verification?.admin_note ?? '';

                  return (
                    <article
                      key={row.locationId}
                      className="rounded-2xl bg-zinc-900/85 border border-white/12 p-4 sm:p-5 space-y-3 shadow-md"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              style={{ backgroundColor: mediaStyle.fill }}
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                            />
                            <h3 className="text-sm sm:text-base font-extrabold text-white break-words">
                              {row.location.movieTitle}
                              {row.location.releaseYear ? (
                                <span className="text-zinc-400 font-normal">
                                  {' '}
                                  ({row.location.releaseYear})
                                </span>
                              ) : null}
                            </h3>
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${statusBadgeClasses(
                                row.effectiveStatus
                              )}`}
                            >
                              {row.effectiveStatus.replace('_', ' ')}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-white/8 border border-white/10 text-[10px] font-mono text-zinc-300">
                              {isCommunity ? 'Community' : 'Seed'}
                            </span>
                            {row.location.isHidden && (
                              <span className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-[10px] font-bold text-rose-200">
                                Hidden
                              </span>
                            )}
                            {row.verification?.reviewed_by_admin && (
                              <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/35 text-[10px] font-semibold text-sky-300">
                                Admin Reviewed
                              </span>
                            )}
                          </div>

                          <div className="text-xs text-zinc-300">
                            {row.location.realSpot} · {row.location.realCity},{' '}
                            {row.location.realCountry}
                            {Number.isFinite(row.location.lat) &&
                              Number.isFinite(row.location.lng) && (
                                <span className="text-zinc-500 font-mono text-[11px]">
                                  {' '}
                                  · {row.location.lat.toFixed(4)}, {row.location.lng.toFixed(4)}
                                </span>
                              )}
                          </div>

                          {row.verification ? (
                            <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] font-mono text-zinc-400">
                              <span>
                                Relation:{' '}
                                <strong className="text-zinc-200">
                                  {formatRelation(row.verification.location_relation)}
                                </strong>
                              </span>
                              <span>
                                Confidence:{' '}
                                <strong className="text-white">
                                  {row.verification.confidence <= 1
                                    ? Math.round(row.verification.confidence * 100)
                                    : Math.round(row.verification.confidence)}
                                  %
                                </strong>
                              </span>
                              <span>
                                Checked: {formatRelativeTime(row.verification.last_checked_at)}
                              </span>
                            </div>
                          ) : (
                            <div className="text-[11px] font-mono text-zinc-500">
                              Not checked by verification agent yet · ID: {row.locationId}
                            </div>
                          )}
                        </div>

                        {/* Top-Right Inspect Button */}
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onInspectPin(row.location)}
                            className="h-9 px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-semibold text-zinc-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
                            <span>View on Map ↗</span>
                          </button>
                        </div>
                      </div>

                      {/* Full Reasoning & Evidence */}
                      {row.verification?.reasoning && (
                        <div className="rounded-xl bg-zinc-950/75 border border-white/8 px-3.5 py-2.5 text-xs text-zinc-200 leading-relaxed">
                          {row.verification.reasoning}
                        </div>
                      )}

                      {row.verification?.evidence_urls &&
                        row.verification.evidence_urls.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-zinc-400 mr-1">
                              Evidence:
                            </span>
                            {row.verification.evidence_urls.map((url, idx) => (
                              <a
                                key={`${row.locationId}-ev-${idx}`}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="max-w-[240px] truncate px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-400/25 text-[11px] font-mono text-sky-300 inline-flex items-center gap-1"
                              >
                                <ExternalLink className="w-3 h-3 shrink-0" />
                                <span className="truncate">{url.replace(/^https?:\/\//, '')}</span>
                              </a>
                            ))}
                          </div>
                        )}

                      {/* Existing Admin Note (if saved) */}
                      {row.verification?.admin_note && !noteOpen && (
                        <div className="text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3 py-1.5">
                          <span className="font-bold">Admin note:</span>{' '}
                          {row.verification.admin_note}
                        </div>
                      )}

                      {/* Collapsible Admin Note Input */}
                      {noteOpen && (
                        <div className="flex flex-col sm:flex-row gap-2 pt-1">
                          <input
                            type="text"
                            value={draftNote}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({
                                ...prev,
                                [row.locationId]: e.target.value,
                              }))
                            }
                            placeholder="Optional admin verification note..."
                            className="flex-1 h-9 px-3 rounded-xl bg-zinc-950 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-hidden focus:border-emerald-400"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleMarkVerified(row)}
                            className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
                          >
                            Save Note & Verify
                          </button>
                        </div>
                      )}

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleMarkVerified(row)}
                          className="h-9 px-3.5 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          <span>Mark Verified</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleQueueHide(row)}
                          className="h-9 px-3.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-xs font-bold text-rose-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {isCommunity && row.location.isHidden ? (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              <span>Unhide</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>{isCommunity ? 'Hide' : 'Flag Pin'}</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRequeue(row)}
                          className="h-9 px-3.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Re-queue</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setNoteOpenId((prev) =>
                              prev === row.locationId ? null : row.locationId
                            )
                          }
                          className="h-9 px-3 rounded-xl bg-transparent hover:bg-white/8 border border-white/10 text-xs font-semibold text-zinc-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <MessageSquarePlus className="w-3.5 h-3.5 text-zinc-400" />
                          <span>{noteOpen ? 'Cancel Note' : 'Admin Note'}</span>
                        </button>
                      </div>
                    </article>
                  );
                })}

                {filteredQueueRows.length > queuePageSize && (
                  <div className="pt-2 flex flex-col items-center gap-2">
                    <span className="text-xs font-mono text-zinc-400">
                      Showing {displayedQueueRows.length.toLocaleString()} of{' '}
                      {filteredQueueRows.length.toLocaleString()}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQueuePageSize((prev) => prev + 25)}
                      className="min-h-[42px] px-5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-xs font-bold text-white cursor-pointer"
                    >
                      Load 25 More
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: COMMUNITY PINS */}
        {activeTab === 'community' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-zinc-900/80 border border-white/12 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={communitySearch}
                  onChange={(e) => setCommunitySearch(e.target.value)}
                  placeholder="Search community pins by title, city, or @username..."
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-zinc-950 border border-white/12 text-xs text-white placeholder:text-zinc-500 focus:outline-hidden focus:border-emerald-400"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200 cursor-pointer select-none shrink-0 px-2">
                <input
                  type="checkbox"
                  checked={includeHiddenCommunity}
                  onChange={(e) => setIncludeHiddenCommunity(e.target.checked)}
                  className="w-4 h-4 rounded accent-emerald-500 cursor-pointer"
                />
                <span>Include hidden pins</span>
              </label>
            </div>

            {filteredCommunityPins.length === 0 ? (
              <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-10 text-center space-y-2">
                <Users className="w-8 h-8 text-zinc-500 mx-auto" />
                <p className="text-sm font-bold text-white">No community submissions found</p>
                <p className="text-xs text-zinc-400">
                  Community-submitted filming spots will appear here automatically.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredCommunityPins.map((pin) => {
                  const mediaStyle = getMediaPinStyle(pin.mediaType);
                  const isBusy = busyId === pin.id;
                  const isHidden = Boolean(pin.isHidden);

                  return (
                    <article
                      key={pin.id}
                      className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                        isHidden
                          ? 'bg-zinc-950/80 border-rose-500/25 opacity-80'
                          : 'bg-zinc-900/85 border-white/12'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              style={{ backgroundColor: mediaStyle.fill }}
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                            />
                            <h3 className="text-sm font-extrabold text-white truncate max-w-full">
                              {pin.movieTitle}
                            </h3>
                            <span className="text-[11px] font-mono text-zinc-400">
                              ({pin.releaseYear})
                            </span>
                          </div>

                          <div className="text-xs text-zinc-300 truncate">
                            {pin.realSpot} · {pin.realCity}, {pin.realCountry}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span className="text-[11px] font-mono text-zinc-400">
                              by{' '}
                              <strong className="text-zinc-200">
                                {pin.submittedByUsername
                                  ? `@${pin.submittedByUsername}`
                                  : 'explorer'}
                              </strong>
                            </span>
                            {pin.sceneVerified && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-bold text-emerald-300">
                                Scene Verified
                              </span>
                            )}
                            {isHidden && (
                              <span className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-[10px] font-bold text-rose-200">
                                Hidden
                              </span>
                            )}
                          </div>
                        </div>

                        {pin.proofImageUrl && (
                          <img
                            src={pin.proofImageUrl}
                            alt={`${pin.movieTitle} proof`}
                            loading="lazy"
                            className="w-16 h-12 rounded-xl object-cover border border-white/15 shrink-0 bg-zinc-950"
                          />
                        )}
                      </div>

                      {pin.sceneNote && (
                        <p className="text-xs text-zinc-400 line-clamp-2">{pin.sceneNote}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onInspectPin(pin)}
                          className="h-9 px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-semibold text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
                          <span>/spot ↗</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleCommunityRowHidden(pin)}
                          className={`h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                            isHidden
                              ? 'bg-emerald-600/90 hover:bg-emerald-500 text-white'
                              : 'bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200'
                          }`}
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : isHidden ? (
                            <Eye className="w-3.5 h-3.5" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                          <span>{isHidden ? 'Unhide' : 'Hide'}</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Inline Action Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-sm z-50 pointer-events-auto"
        >
          <div
            className={`rounded-2xl px-4 py-3 border shadow-2xl backdrop-blur-xl text-xs font-semibold flex items-center gap-2.5 ${
              toast.kind === 'success'
                ? 'bg-zinc-900/95 border-emerald-400/40 text-emerald-200'
                : 'bg-zinc-900/95 border-rose-400/45 text-rose-200'
            }`}
          >
            {toast.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span className="flex-1">{toast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
}
