'use client';
import { Skeleton } from '@dentclinic/ui';
import { useSession } from '@/lib/session';

/** Printable pages live outside the app shell: wait for the session (a 401 redirects to the login page). */
export function SessionGate({ children }: { children: React.ReactNode }) {
  const { data } = useSession();
  if (!data) return <Skeleton className="m-6 h-96" />;
  return <>{children}</>;
}
