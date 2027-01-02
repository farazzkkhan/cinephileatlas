import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  EyeOff,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  adminHideVerificationPin,
  adminMarkPinVerified,
  adminRequeuePin,
  buildVerificationMonitorSummary,
  fetchAllPinVerifications,
  fetchRecentAgentRuns,
  type AgentRunRecord,
  type MonitorPinRow,
  type PinVerificationRecord,
} from '../services/pinVerificationService';
import type { FilmingLocation } from '../types/location';
import { getMediaPinStyle } from '../utils/mediaPinStyle';

export type MonitorFilter =
  | 'needs_review'
  | 'flagged'
  | 'verified'
  | 'unverifiable'
  | 'remaining'
  | 'all';

type MonitorSort = 'lowest_confidence' | 'newest_checked' | 'community_first';

interface AiAgentMonitorTabProps {
  isAdmin: boolean;
  isOpen: boolean;
  allLocations: FilmingLocation[];
  onInspectPin: (location: FilmingLocation) => void;
  onCommunityPinHidden?: (locationId: string) => void;
  onNeedsReviewCountChange?: (count: number) => void;
}

function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'No runs logged yet';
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

export const AiAgentMonitorTab = memo(function AiAgentMonitorTab({
  isAdmin,
  isOpen,
  allLocations,
  onInspectPin,
  onCommunityPinHidden,
  onNeedsReviewCountChange,
}: AiAgentMonitorTabProps) {
  const [verifications, setVerifications] = useState<PinVerificationRecord[]>([]);
  const [runsAvailable, setRunsAvailable] = useState(true);
  const [recentRuns, setRecentRuns] = useState<AgentRunRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [filter, setFilter] = useState<MonitorFilter>('needs_review');
  const defaultFilterSetRef = useRef(false);
  const [sortBy, setSortBy] = useState<MonitorSort>('lowest_confidence');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(30);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteOpenId, setNoteOpenId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [runsExpanded, setRunsExpanded] = useState(false);

  const loadData = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [allVer, runsResult] = await Promise.all([
        fetchAllPinVerifications(),
        fetchRecentAgentRuns(),
      ]);
      setVerifications(allVer);
      setRunsAvailable(runsResult.available);
      setRecentRuns(runsResult.runs);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to load AI verification data.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin || !isOpen) return;
    void loadData();
  }, [isAdmin, isOpen, loadData]);

  const summary = useMemo(
    () => buildVerificationMonitorSummary(allLocations, verifications),
    [allLocations, verifications]
  );

  // Pick smart default filter once first load finishes
  useEffect(() => {
    if (defaultFilterSetRef.current || isLoading) return;
    if (verifications.length === 0 && summary.total === 0) return;
    defaultFilterSetRef.current = true;
    if (summary.needsReview > 0) setFilter('needs_review');
    else if (summary.flagged > 0) setFilter('flagged');
    else setFilter('all');
  }, [
    isLoading,
    verifications.length,
    summary.total,
    summary.needsReview,
    summary.flagged,
  ]);

  useEffect(() => {
    onNeedsReviewCountChange?.(summary.needsReview + summary.flagged);
  }, [summary.needsReview, summary.flagged, onNeedsReviewCountChange]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = summary.rows.filter((row) => {
      if (filter !== 'all' && row.effectiveStatus !== filter) return false;
      if (!q) return true;
      const hay = `${row.location.movieTitle} ${row.location.realSpot} ${row.location.realCity} ${row.location.realCountry} ${row.locationId}`.toLowerCase();
      return hay.includes(q);
    });

    list.sort((a, b) => {
      if (sortBy === 'community_first') {
        if (a.sourceTable !== b.sourceTable) {
          return a.sourceTable === 'community' ? -1 : 1;
        }
      }
      if (sortBy === 'newest_checked') {
        const ta = a.verification?.last_checked_at
          ? Date.parse(a.verification.last_checked_at)
          : 0;
        const tb = b.verification?.last_checked_at
          ? Date.parse(b.verification.last_checked_at)
          : 0;
        if (tb !== ta) return tb - ta;
      }
      // lowest_confidence (default) or tie-breaker
      const ca = a.verification ? Number(a.verification.confidence ?? 0) : 2;
      const cb = b.verification ? Number(b.verification.confidence ?? 0) : 2;
      if (ca !== cb) return ca - cb;
      return a.location.movieTitle.localeCompare(b.location.movieTitle);
    });

    return list;
  }, [summary.rows, filter, searchQuery, sortBy]);

  if (!isAdmin) {
    return null;
  }

  const pctChecked =
    summary.total > 0 ? Math.round((summary.checked / summary.total) * 100) : 0;

  const upsertLocalVerification = (updated: PinVerificationRecord) => {
    setVerifications((prev) => [
      updated,
      ...prev.filter((v) => v.location_id !== updated.location_id),
    ]);
  };

  const handleMarkVerified = async (row: MonitorPinRow, adminNote?: string) => {
    setBusyId(row.locationId);
    setErrorMsg(null);
    try {
      const saved = await adminMarkPinVerified(row.locationId, row.sourceTable, adminNote);
      upsertLocalVerification(saved);
      setNoteOpenId(null);
      setNoteDraft('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not mark verified.');
    } finally {
      setBusyId(null);
    }
  };

  const handleHidePin = async (row: MonitorPinRow) => {
    setBusyId(row.locationId);
    setErrorMsg(null);
    try {
      await adminHideVerificationPin(row.locationId, row.sourceTable);
      if (row.sourceTable === 'community') {
        onCommunityPinHidden?.(row.locationId);
      }
      setVerifications((prev) =>
        prev.map((v) =>
          v.location_id === row.locationId
            ? { ...v, reviewed_by_admin: true, status: 'flagged' }
            : v
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not hide pin.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRequeuePin = async (row: MonitorPinRow) => {
    setBusyId(row.locationId);
    setErrorMsg(null);
    try {
      const saved = await adminRequeuePin(row.locationId, row.sourceTable);
      upsertLocalVerification(saved);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not re-queue pin.');
    } finally {
      setBusyId(null);
    }
  };

  const filterButtons: Array<{ id: MonitorFilter; label: string; count: number }> = [
    { id: 'needs_review', label: 'Needs Review', count: summary.needsReview },
    { id: 'flagged', label: 'Flagged', count: summary.flagged },
    { id: 'verified', label: 'Verified', count: summary.verified },
    { id: 'unverifiable', label: 'Unverifiable', count: summary.unverifiable },
    { id: 'remaining', label: 'Remaining', count: summary.remaining },
    { id: 'all', label: 'All', count: summary.total },
  ];

  const displayedRows = filteredRows.slice(0, visibleLimit);

  return (
    <div className="space-y-3.5 pb-4">
      {/* 1. Progress & Heartbeat Summary Card */}
      <div className="rounded-2xl bg-zinc-900/90 border border-white/12 p-3.5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
              <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
              <span className="truncate">AI Agent Progress</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1 text-zinc-400">
                <Clock className="w-3 h-3 shrink-0" />
                <span>
                  {summary.lastCheckedAt
                    ? `Last checked: ${formatRelativeTime(summary.lastCheckedAt)}`
                    : 'No runs logged yet'}
                </span>
              </span>
              {summary.isStale48h && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-semibold">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>&gt; 48h stale</span>
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadData()}
            disabled={isLoading}
            className="shrink-0 h-8 px-2.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
          >
            {isLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-sky-400" />
            )}
            <span>Refresh</span>
          </button>
        </div>

        {/* Midnight Cinema Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono">
            <span className="text-zinc-300">
              {summary.checked.toLocaleString()} / {summary.total.toLocaleString()} checked
            </span>
            <span className="font-bold text-sky-300">{pctChecked}%</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-zinc-950 border border-white/10 overflow-hidden">
            <div
              style={{ width: `${Math.min(100, pctChecked)}%` }}
              className="h-full rounded-full bg-gradient-to-r from-sky-500 via-emerald-500 to-amber-400 transition-all duration-300"
            />
          </div>
          <div className="text-[11px] font-mono text-zinc-400">
            Community: {summary.communityChecked.toLocaleString()}/
            {summary.communityTotal.toLocaleString()} checked · Seed:{' '}
            {summary.seedChecked.toLocaleString()}/{summary.seedTotal.toLocaleString()} checked
          </div>
        </div>

        {/* 5 KPI Stat Cards (2+2+1 grid on 375px mobile, 5 cols on >=640px) */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <button
            type="button"
            onClick={() => setFilter('verified')}
            className="text-left p-2.5 rounded-xl bg-zinc-950/80 border border-emerald-500/25 hover:border-emerald-400/50 transition-colors cursor-pointer"
          >
            <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-400">
              Verified
            </div>
            <div className="mt-0.5 text-base font-bold font-mono text-white">
              {summary.verified.toLocaleString()}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setFilter('needs_review')}
            className="text-left p-2.5 rounded-xl bg-zinc-950/80 border border-amber-500/25 hover:border-amber-400/50 transition-colors cursor-pointer"
          >
            <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-300">
              Needs Review
            </div>
            <div className="mt-0.5 text-base font-bold font-mono text-white">
              {summary.needsReview.toLocaleString()}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setFilter('flagged')}
            className="text-left p-2.5 rounded-xl bg-zinc-950/80 border border-rose-500/25 hover:border-rose-400/50 transition-colors cursor-pointer"
          >
            <div className="text-[10px] font-semibold uppercase tracking-wide text-rose-400">
              Flagged
            </div>
            <div className="mt-0.5 text-base font-bold font-mono text-white">
              {summary.flagged.toLocaleString()}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setFilter('unverifiable')}
            className="text-left p-2.5 rounded-xl bg-zinc-950/80 border border-white/15 hover:border-white/30 transition-colors cursor-pointer"
          >
            <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
              Unverifiable
            </div>
            <div className="mt-0.5 text-base font-bold font-mono text-white">
              {summary.unverifiable.toLocaleString()}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setFilter('remaining')}
            className="col-span-2 sm:col-span-1 text-left p-2.5 rounded-xl bg-zinc-950/80 border border-sky-500/25 hover:border-sky-400/50 transition-colors cursor-pointer"
          >
            <div className="text-[10px] font-semibold uppercase tracking-wide text-sky-400">
              Remaining
            </div>
            <div className="mt-0.5 text-base font-bold font-mono text-white">
              {summary.remaining.toLocaleString()}
            </div>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs">
          {errorMsg}
        </div>
      )}

      {/* 2. Collapsible Recent Agent Runs (agent_runs) */}
      <div className="rounded-2xl bg-zinc-900/75 border border-white/10 overflow-hidden">
        <button
          type="button"
          onClick={() => setRunsExpanded((p) => !p)}
          className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-zinc-200 hover:bg-white/5 cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-sky-400" />
            <span>Recent Agent Runs ({recentRuns.length})</span>
          </span>
          {runsExpanded ? (
            <ChevronUp className="w-4 h-4 text-zinc-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-zinc-400" />
          )}
        </button>

        {runsExpanded && (
          <div className="px-3.5 pb-3 pt-1 border-t border-white/10 space-y-1.5">
            {!runsAvailable ? (
              <p className="text-[11px] text-zinc-400">
                Optional <code className="font-mono text-zinc-300">public.agent_runs</code> table
                not created yet — apply the SQL in <code className="font-mono">supabase/schema.sql</code>{' '}
                to log run heartbeats.
              </p>
            ) : recentRuns.length === 0 ? (
              <p className="text-[11px] text-zinc-400">No agent runs logged yet.</p>
            ) : (
              recentRuns.map((run) => (
                <div
                  key={run.id}
                  className="p-2 rounded-xl bg-zinc-950/80 border border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">
                      {formatRelativeTime(run.started_at)} · {run.trigger_source}
                    </div>
                    <div className="text-[10px] font-mono text-zinc-400">
                      {run.processed_count} checked · {run.verified_count} ok ·{' '}
                      {run.flagged_count} flagged · {run.error_count} err
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      run.status === 'completed'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : run.status === 'failed'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {run.status}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* 3. Filter Pills + Search & Sort */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {filterButtons.map((btn) => {
            const active = filter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => {
                  setFilter(btn.id);
                  setVisibleLimit(30);
                }}
                className={`shrink-0 px-2.5 py-1.5 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-zinc-950 border-white'
                    : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-zinc-800'
                }`}
              >
                {btn.label} ({btn.count.toLocaleString()})
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleLimit(30);
              }}
              placeholder="Filter title, city, ID..."
              aria-label="Filter AI verification queue"
              className="w-full h-9 pl-8 pr-3 rounded-xl bg-zinc-900 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-sky-400 select-text"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as MonitorSort)}
            aria-label="Sort verification queue"
            className="h-9 px-2.5 rounded-xl bg-zinc-900 border border-white/15 text-xs text-zinc-100 focus:outline-none focus:border-sky-400"
          >
            <option value="lowest_confidence">Lowest Confidence</option>
            <option value="newest_checked">Newest Checked</option>
            <option value="community_first">Community First</option>
          </select>
        </div>
      </div>

      {/* 4. Review Queue List */}
      <div className="space-y-2">
        {displayedRows.length === 0 ? (
          <div className="py-8 text-center text-xs text-zinc-400 rounded-2xl bg-zinc-900/50 border border-white/10">
            No locations match this filter.
          </div>
        ) : (
          displayedRows.map((row) => {
            const style = getMediaPinStyle(row.location.mediaType);
            const ver = row.verification;
            const busy = busyId === row.locationId;
            const isNoteOpen = noteOpenId === row.locationId;

            return (
              <div
                key={row.locationId}
                className="p-3 rounded-2xl bg-zinc-900/85 border border-white/12 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onInspectPin(row.location)}
                    className="min-w-0 flex-1 text-left group cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: style.fill }}
                      />
                      <span className="text-xs font-bold text-white group-hover:text-sky-300 truncate transition-colors">
                        {row.location.movieTitle}
                      </span>
                      <span
                        className={`shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                          row.sourceTable === 'community'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                            : 'bg-white/10 text-zinc-300 border border-white/10'
                        }`}
                      >
                        {row.sourceTable === 'community' ? 'Community' : 'Seed'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-400 truncate">
                      {row.location.realCity}, {row.location.realCountry}
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border ${
                        row.effectiveStatus === 'verified'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35'
                          : row.effectiveStatus === 'flagged'
                            ? 'bg-rose-500/20 text-rose-300 border-rose-400/35'
                            : row.effectiveStatus === 'needs_review'
                              ? 'bg-amber-500/20 text-amber-300 border-amber-400/35'
                              : row.effectiveStatus === 'remaining'
                                ? 'bg-sky-500/15 text-sky-300 border-sky-400/30'
                                : 'bg-white/10 text-zinc-300 border-white/15'
                      }`}
                    >
                      {row.effectiveStatus.replace('_', ' ')}
                    </span>
                    {ver && ver.status !== 'pending' && (
                      <span className="px-1.5 py-0.5 rounded bg-white/10 text-zinc-200 font-mono text-[10px]">
                        {Math.round(Number(ver.confidence ?? 0) * 100)}%
                      </span>
                    )}
                  </div>
                </div>

                {ver && ver.status !== 'pending' && (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-400">
                      <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-zinc-300">
                        {formatRelation(ver.location_relation)}
                      </span>
                      {ver.reviewed_by_admin && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/30 font-semibold">
                          Admin Reviewed
                        </span>
                      )}
                    </div>
                    {ver.reasoning && (
                      <p className="text-[11px] text-zinc-300 leading-relaxed break-words">
                        {ver.reasoning}
                      </p>
                    )}
                    {ver.admin_note && (
                      <p className="text-[10px] text-emerald-300">
                        Admin Note: {ver.admin_note}
                      </p>
                    )}
                    {ver.evidence_urls.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ver.evidence_urls.slice(0, 3).map((url, idx) => (
                          <a
                            key={url}
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/15 text-sky-300 text-[10px] font-semibold"
                          >
                            <span>
                              {url.includes('wikidata')
                                ? 'Wikidata'
                                : url.includes('themoviedb')
                                  ? 'TMDB'
                                  : url.includes('wikipedia')
                                    ? 'Wikipedia'
                                    : `Source ${idx + 1}`}
                            </span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {isNoteOpen && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Optional admin note..."
                      className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-zinc-950 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-400 select-text"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleMarkVerified(row, noteDraft)}
                      className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      Confirm
                    </button>
                  </div>
                )}

                {/* Admin Actions */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (isNoteOpen) {
                        void handleMarkVerified(row, noteDraft);
                      } else {
                        setNoteOpenId(row.locationId);
                        setNoteDraft(ver?.admin_note ?? '');
                      }
                    }}
                    className="h-7 px-2.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>Mark Verified</span>
                  </button>

                  {row.sourceTable === 'community' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleHidePin(row)}
                      className="h-7 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <EyeOff className="w-3 h-3" />
                      <span>Hide</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRequeuePin(row)}
                    className="h-7 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Re-queue</span>
                  </button>
                </div>
              </div>
            );
          })
        )}

        {filteredRows.length > displayedRows.length && (
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + 30)}
            className="w-full h-9 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-semibold text-zinc-200 cursor-pointer"
          >
            Show 30 more ({(filteredRows.length - displayedRows.length).toLocaleString()} left)
          </button>
        )}
      </div>
    </div>
  );
});
