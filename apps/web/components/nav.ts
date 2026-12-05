import type { PermissionKey } from '@dentclinic/shared';
import type { MessageKey } from '@dentclinic/translations';
import {
  BarChart3,
  Bot,
  Building2,
  CalendarDays,
  Megaphone,
  MessageCircle,
  Phone,
  ScrollText,
  Settings,
  ShieldCheck,
  Users,
  UsersRound,
  LayoutDashboard,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  href: string;
  label: MessageKey;
  icon: LucideIcon;
  permission: PermissionKey;
}

export const MAIN_NAV: NavItem[] = [{ href: '/dashboard', label: 'nav.dashboard', icon: LayoutDashboard, permission: 'dashboard.view' }];

export const ADMIN_NAV: NavItem[] = [
  { href: '/users', label: 'nav.users', icon: Users, permission: 'users.view' },
  { href: '/roles', label: 'nav.roles', icon: ShieldCheck, permission: 'roles.view' },
  { href: '/branches', label: 'nav.branches', icon: Building2, permission: 'branches.view' },
  { href: '/settings', label: 'nav.settings', icon: Settings, permission: 'settings.view' },
  { href: '/audit', label: 'nav.audit', icon: ScrollText, permission: 'audit.view' },
];

/** Roadmap modules: shown as non-interactive items so users know what is coming. */
export const UPCOMING: { label: MessageKey; icon: LucideIcon; phase: number }[] = [
  { label: 'modules.patients', icon: UsersRound, phase: 2 },
  { label: 'modules.appointments', icon: CalendarDays, phase: 2 },
  { label: 'modules.whatsapp', icon: MessageCircle, phase: 3 },
  { label: 'modules.aiReceptionist', icon: Bot, phase: 4 },
  { label: 'modules.telephony', icon: Phone, phase: 5 },
  { label: 'modules.marketing', icon: Megaphone, phase: 5 },
  { label: 'modules.finance', icon: Wallet, phase: 6 },
  { label: 'modules.analytics', icon: BarChart3, phase: 6 },
];
