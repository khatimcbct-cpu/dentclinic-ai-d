'use client';
import type { PermissionKey, SessionUser } from '@dentclinic/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export const SESSION_QUERY_KEY = ['session'] as const;

export function useSession() {
  return useQuery({
    queryKey: SESSION_QUERY_KEY,
    queryFn: () => api<SessionUser>('/auth/me'),
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
}

export function can(user: SessionUser | undefined, ...permissions: PermissionKey[]): boolean {
  if (!user) return false;
  return user.isSuperAdmin || permissions.every((p) => user.permissions.includes(p));
}

/** Convenience hook: the signed-in user (the app shell guarantees it is loaded). */
export function useCurrentUser(): SessionUser {
  const { data } = useSession();
  if (!data) throw new Error('useCurrentUser used outside the authenticated shell');
  return data;
}
