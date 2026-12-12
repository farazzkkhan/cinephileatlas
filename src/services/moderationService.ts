import { supabase } from '../lib/supabase';
import { hideCommunityLocation } from './communityLocationsService';

export const REPORT_REASONS = [
  'Fake / Wrong Location',
  'Inappropriate Image',
  'Spam / Duplicate',
  'Other',
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export interface LocationReportRow {
  id: string;
  location_id: string;
  location_title: string;
  is_community: boolean;
  reported_by: string;
  reason: string;
  details: string | null;
  status: 'open' | 'reviewed' | 'dismissed';
  created_at: string;
}

export async function submitLocationReport(params: {
  locationId: string;
  locationTitle: string;
  isCommunity: boolean;
  reportedBy: string;
  reason: ReportReason;
  details?: string;
}): Promise<{ ok: boolean; duplicate: boolean; message: string }> {
  if (!supabase) {
    return {
      ok: false,
      duplicate: false,
      message: 'Supabase is not configured.',
    };
  }

  const { error } = await supabase.from('location_reports').insert({
    location_id: params.locationId,
    location_title: params.locationTitle,
    is_community: params.isCommunity,
    reported_by: params.reportedBy,
    reason: params.reason,
    details: params.details?.trim() || null,
  });

  if (error) {
    if (error.code === '23505') {
      return {
        ok: false,
        duplicate: true,
        message: "You've already reported this spot.",
      };
    }
    return {
      ok: false,
      duplicate: false,
      message: error.message,
    };
  }

  return {
    ok: true,
    duplicate: false,
    message: 'Report submitted. Thanks for keeping the Atlas clean!',
  };
}

export async function fetchOpenLocationReports(): Promise<LocationReportRow[]> {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('location_reports')
    .select('*')
    .eq('status', 'open')
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('Could not load open location reports:', error.message);
    return [];
  }

  return (data ?? []) as LocationReportRow[];
}

export async function resolveLocationReport(
  reportId: string,
  status: 'dismissed' | 'reviewed'
): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }

  const { error } = await supabase
    .from('location_reports')
    .update({ status })
    .eq('id', reportId);

  if (error) {
    throw new Error(error.message);
  }
}

export async function hideReportedCommunityPin(report: LocationReportRow): Promise<void> {
  if (report.is_community || report.location_id.startsWith('community-')) {
    await hideCommunityLocation(report.location_id);
  }
  await resolveLocationReport(report.id, 'reviewed');
}
