import type { PermissionKey } from '@dentclinic/shared';
import type { MessageKey } from '@dentclinic/translations';
import {
  BarChart3,
  Bot,
  Building2,
  CalendarDays,
  Megaphone,
  MessageCircle,
  MessagesSquare,
  Phone,
  ScrollText,
  Settings,
  Sparkles,
  ShieldCheck,
  Stethoscope,
  ClipboardList,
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

export const CLINIC_NAV: NavItem[] = [
  { href: '/appointments', label: 'nav.appointments', icon: CalendarDays, permission: 'appointments.view' },
  { href: '/patients', label: 'nav.patients', icon: UsersRound, permission: 'patients.view' },
  { href: '/communications', label: 'nav.communications', icon: MessagesSquare, permission: 'communications.view' },
  { href: '/ai-receptionist', label: 'nav.aiReceptionist', icon: Bot, permission: 'ai.view' },
  { href: '/practitioners', label: 'nav.practitioners', icon: Stethoscope, permission: 'practitioners.view' },
  { href: '/appointment-types', label: 'nav.appointmentTypes', icon: ClipboardList, permission: 'appointments.view' },
];

export const ADMIN_NAV: NavItem[] = [
  { href: '/users', label: 'nav.users', icon: Users, permission: 'users.view' },
  { href: '/roles', label: 'nav.roles', icon: ShieldCheck, permission: 'roles.view' },
  { href: '/branches', label: 'nav.branches', icon: Building2, permission: 'branches.view' },
  { href: '/settings', label: 'nav.settings', icon: Settings, permission: 'settings.view' },
  { href: '/settings/whatsapp', label: 'nav.whatsapp', icon: MessageCircle, permission: 'communications.configure' },
  { href: '/settings/ai', label: 'nav.aiSettings', icon: Sparkles, permission: 'ai.configure' },
  { href: '/audit', label: 'nav.audit', icon: ScrollText, permission: 'audit.view' },
];

/** Icons of delivered modules (dashboard module list). */
export const MODULE_ICONS: Partial<Record<MessageKey, LucideIcon>> = {
  'modules.patients': UsersRound,
  'modules.appointments': CalendarDays,
  'modules.whatsapp': MessageCircle,
  'modules.aiReceptionist': Bot,
};

/** Roadmap modules: shown as non-interactive items so users know what is coming. */
export const UPCOMING: { label: MessageKey; icon: LucideIcon; phase: number }[] = [
  { label: 'modules.telephony', icon: Phone, phase: 5 },
  { label: 'modules.marketing', icon: Megaphone, phase: 5 },
  { label: 'modules.finance', icon: Wallet, phase: 6 },
  { label: 'modules.analytics', icon: BarChart3, phase: 6 },
];
