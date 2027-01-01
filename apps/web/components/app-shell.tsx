'use client';
import {
  Button,
  cn,
  Dialog,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SheetContent,
  Skeleton,
} from '@dentclinic/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LogOut, Menu, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { featureOffered, useLicenseSummary } from '@/lib/license';
import { can, useSession } from '@/lib/session';
import { LicenseBanner } from './license-banner';
import { LanguageSwitcher } from './language-switcher';
import { Logo } from './logo';
import { NotificationsBell } from './notifications-bell';
import { ADMIN_NAV, CLINIC_NAV, FINANCE_NAV, MAIN_NAV, UPCOMING, navVisible, type NavItem } from './nav';
import { ThemeToggle } from './theme-toggle';

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const { data: user } = useSession();
  const license = useLicenseSummary().data;
  const visible = (items: NavItem[]) => items.filter((i) => navVisible(i, (p) => can(user, p)) && (!i.feature || featureOffered(license, i.feature)));
  const admin = visible(ADMIN_NAV);
  const clinic = visible(CLINIC_NAV);
  const finance = visible(FINANCE_NAV);

  const link = (item: NavItem) => {
    const matches = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
    // The most specific entry wins (/settings/whatsapp does not also highlight /settings).
    const active = matches(item.href) && ![...MAIN_NAV, ...CLINIC_NAV, ...FINANCE_NAV, ...ADMIN_NAV].some((o) => o.href.length > item.href.length && matches(o.href));
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          onClick={onNavigate}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
            active ? 'bg-sidebar-active text-white' : 'text-sidebar-foreground hover:bg-white/5 hover:text-white',
          )}
        >
          {active && <span className="absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-accent" aria-hidden />}
          <item.icon className="size-4 shrink-0" aria-hidden />
          {t(item.label)}
        </Link>
      </li>
    );
  };

  const section = (title: string, children: React.ReactNode) => (
    <div className="mt-6 first:mt-0">
      <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-sidebar-muted">{title}</p>
      {children}
    </div>
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5">
        <Logo inverted />
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label={t('nav.main')}>
        {section(t('nav.main'), <ul className="grid gap-1">{visible(MAIN_NAV).map(link)}</ul>)}
        {clinic.length > 0 && section(t('nav.clinic'), <ul className="grid gap-1">{clinic.map(link)}</ul>)}
        {finance.length > 0 && section(t('nav.finance'), <ul className="grid gap-1">{finance.map(link)}</ul>)}
        {admin.length > 0 && section(t('nav.administration'), <ul className="grid gap-1">{admin.map(link)}</ul>)}
        {UPCOMING.length > 0 && section(
          t('nav.upcoming'),
          <ul className="grid gap-0.5">
            {UPCOMING.map((m) => (
              <li key={m.label} className="flex items-center gap-3 px-3 py-1.5 text-sm text-sidebar-muted" aria-disabled>
                <m.icon className="size-4 shrink-0 opacity-70" aria-hidden />
                <span className="flex-1 truncate">{t(m.label)}</span>
                <span className="rounded border border-white/10 px-1.5 text-[10px] tabular">{t('common.phase', { phase: m.phase })}</span>
              </li>
            ))}
          </ul>,
        )}
      </nav>
    </div>
  );
}

function UserMenu() {
  const { t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: user } = useSession();
  const logout = useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onSettled: () => {
      queryClient.clear();
      router.replace('/login');
      router.refresh();
    },
  });
  if (!user) return null;
  const initials = `${user.firstName[0] ?? ''}${user.lastName[0] ?? ''}`.toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-10 gap-2 px-2">
          <span className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{initials}</span>
          <span className="hidden max-w-40 truncate text-sm font-medium md:inline">
            {user.firstName} {user.lastName}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <p className="truncate text-sm font-medium text-foreground">
            {user.firstName} {user.lastName}
          </p>
          <p className="truncate text-xs text-muted-foreground" dir="ltr">
            {user.email}
          </p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/profile">
            <UserRound /> {t('nav.profile')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => logout.mutate()} disabled={logout.isPending}>
          <LogOut className="rtl:rotate-180" /> {t('auth.logout')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const session = useSession();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (session.data?.mustChangePassword) router.replace('/change-password');
  }, [session.data, router]);

  if (!session.data || session.data.mustChangePassword) {
    // Global error handling redirects to /login on 401; show a neutral skeleton meanwhile.
    return (
      <div className="flex min-h-dvh">
        <div className="hidden w-64 bg-sidebar lg:block" />
        <div className="flex-1 space-y-4 p-6">
          <Skeleton className="h-8 w-48" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
          <Skeleton className="h-72" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 bg-sidebar lg:block">
        <SidebarContent />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur sm:px-6">
          <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
            <DialogTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label={t('nav.openMenu')}>
                <Menu />
              </Button>
            </DialogTrigger>
            <SheetContent title={t('nav.openMenu')}>
              <SidebarContent onNavigate={() => setMobileOpen(false)} />
            </SheetContent>
          </Dialog>
          <div className="lg:hidden">
            <Logo className="[&>span]:hidden sm:[&>span]:inline" />
          </div>
          <div className="ms-auto flex items-center gap-1">
            <NotificationsBell />
            <LanguageSwitcher />
            <ThemeToggle />
            <UserMenu />
          </div>
        </header>
        <LicenseBanner />
        <main key={pathname} className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
