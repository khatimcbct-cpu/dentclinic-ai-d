'use client';
import { FINANCE_DATASETS, REPORT_MAX_DAYS, type ReportDataset, type ReportDto, type ReportGranularity } from '@dentclinic/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { addDays, todayIso } from '@/lib/format';
import { can, useCurrentUser } from '@/lib/session';

export interface ReportFilters {
  from: string;
  to: string;
  branchId: string;
  granularity: ReportGranularity;
}

export type ReportPreset = 'thisMonth' | 'lastMonth' | 'last30' | 'last90' | 'thisYear' | 'last12';

export function reportPreset(preset: ReportPreset, today = todayIso()): Pick<ReportFilters, 'from' | 'to' | 'granularity'> {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const monthStart = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, '0')}-01`;
  switch (preset) {
    case 'thisMonth':
      return { from: monthStart(y, m), to: today, granularity: 'day' };
    case 'lastMonth': {
      const [py, pm] = m === 1 ? [y - 1, 12] : [y, m - 1];
      return { from: monthStart(py, pm), to: addDays(monthStart(y, m), -1), granularity: 'day' };
    }
    case 'last30':
      return { from: addDays(today, -29), to: today, granularity: 'day' };
    case 'last90':
      return { from: addDays(today, -89), to: today, granularity: 'day' };
    case 'thisYear':
      return { from: `${y}-01-01`, to: today, granularity: 'month' };
    case 'last12': {
      const [sy, sm] = m === 12 ? [y, 1] : [y - 1, m + 1];
      return { from: monthStart(sy, sm), to: today, granularity: 'month' };
    }
  }
}

export function rangeDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

export const rangeValid = (f: ReportFilters) => Boolean(f.from && f.to) && f.from <= f.to && rangeDays(f.from, f.to) <= REPORT_MAX_DAYS;

export function useReport(filters: ReportFilters) {
  return useQuery({
    queryKey: ['reports', filters],
    queryFn: () => api<ReportDto>('/reports', { query: { from: filters.from, to: filters.to, branchId: filters.branchId || undefined, granularity: filters.granularity } }),
    enabled: rangeValid(filters),
  });
}

/** Whether the user may export a dataset (mirrors the API rule). */
export function useCanExport() {
  const me = useCurrentUser();
  return (dataset: ReportDataset) =>
    can(me, 'reports.export') &&
    (FINANCE_DATASETS.includes(dataset) ? can(me, 'reports.finance') : dataset === 'marketing' ? can(me, 'marketing.view') : can(me, 'reports.activity'));
}
