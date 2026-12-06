'use client';
import type {
  AppointmentStatus,
  AppointmentTypeDto,
  BranchDto,
  CalendarColor,
  PractitionerDto,
  RoomDto,
  ScheduleSettingsDto,
} from '@dentclinic/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { useI18n } from './i18n';
import { can, useCurrentUser } from './session';

/** Shared queries for scheduling data (cached and reused across pages). */
export function useBranches() {
  const me = useCurrentUser();
  return useQuery({ queryKey: ['branches'], queryFn: () => api<BranchDto[]>('/branches'), enabled: can(me, 'branches.view') });
}

export function usePractitioners(opts: { branchId?: string; includeInactive?: boolean } = {}) {
  const me = useCurrentUser();
  return useQuery({
    queryKey: ['practitioners', opts],
    queryFn: () => api<PractitionerDto[]>('/practitioners', { query: { branchId: opts.branchId, includeInactive: opts.includeInactive } }),
    enabled: can(me, 'practitioners.view'),
  });
}

export function useRooms(opts: { branchId?: string; includeInactive?: boolean } = {}) {
  const me = useCurrentUser();
  return useQuery({
    queryKey: ['rooms', opts],
    queryFn: () => api<RoomDto[]>('/rooms', { query: { branchId: opts.branchId, includeInactive: opts.includeInactive } }),
    enabled: can(me, 'branches.view'),
  });
}

export function useAppointmentTypes(includeInactive = false) {
  const me = useCurrentUser();
  return useQuery({
    queryKey: ['appointment-types', { includeInactive }],
    queryFn: () => api<AppointmentTypeDto[]>('/appointment-types', { query: { includeInactive } }),
    enabled: can(me, 'appointments.view'),
  });
}

export function useScheduleSettings() {
  const me = useCurrentUser();
  return useQuery({
    queryKey: ['settings', 'schedule'],
    queryFn: () => api<ScheduleSettingsDto>('/settings/schedule'),
    enabled: can(me, 'appointments.view'),
    staleTime: 5 * 60_000,
  });
}

export function usePractitionerName() {
  const { t } = useI18n();
  return (p: { firstName: string; lastName: string }) => t('practitioners.drName', { name: `${p.firstName} ${p.lastName}` });
}

/**
 * Calendar colours. Each key has a light and a dark variant; text always uses a
 * high-contrast ink on a soft tint, so identity never relies on colour alone
 * (the practitioner's name is printed on every event).
 */
export const CALENDAR_COLOR_CLASSES: Record<CalendarColor, { event: string; swatch: string }> = {
  blue: { event: 'bg-blue-50 border-blue-600 text-blue-950 dark:bg-blue-950/70 dark:border-blue-400 dark:text-blue-50', swatch: 'bg-blue-600 dark:bg-blue-400' },
  teal: { event: 'bg-teal-50 border-teal-600 text-teal-950 dark:bg-teal-950/70 dark:border-teal-400 dark:text-teal-50', swatch: 'bg-teal-600 dark:bg-teal-400' },
  green: { event: 'bg-green-50 border-green-600 text-green-950 dark:bg-green-950/70 dark:border-green-400 dark:text-green-50', swatch: 'bg-green-600 dark:bg-green-400' },
  amber: { event: 'bg-amber-50 border-amber-500 text-amber-950 dark:bg-amber-950/70 dark:border-amber-400 dark:text-amber-50', swatch: 'bg-amber-500 dark:bg-amber-400' },
  orange: { event: 'bg-orange-50 border-orange-600 text-orange-950 dark:bg-orange-950/70 dark:border-orange-400 dark:text-orange-50', swatch: 'bg-orange-600 dark:bg-orange-400' },
  rose: { event: 'bg-rose-50 border-rose-600 text-rose-950 dark:bg-rose-950/70 dark:border-rose-400 dark:text-rose-50', swatch: 'bg-rose-600 dark:bg-rose-400' },
  violet: { event: 'bg-violet-50 border-violet-600 text-violet-950 dark:bg-violet-950/70 dark:border-violet-400 dark:text-violet-50', swatch: 'bg-violet-600 dark:bg-violet-400' },
  slate: { event: 'bg-slate-100 border-slate-600 text-slate-950 dark:bg-slate-800/80 dark:border-slate-400 dark:text-slate-50', swatch: 'bg-slate-600 dark:bg-slate-400' },
};

/** Status badges: icon-free but always labelled. */
export const STATUS_BADGE: Record<AppointmentStatus, 'default' | 'accent' | 'success' | 'warning' | 'destructive' | 'outline'> = {
  SCHEDULED: 'outline',
  CONFIRMED: 'default',
  ARRIVED: 'accent',
  IN_PROGRESS: 'warning',
  COMPLETED: 'success',
  CANCELLED: 'destructive',
  NO_SHOW: 'destructive',
};
