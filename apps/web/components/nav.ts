import type { LicenseFeature, PermissionKey } from '@dentclinic/shared';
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
  ListTodo,
  PhoneCall,
  Users,
  UsersRound,
  LayoutDashboard,
  Wallet,
  Receipt,
  Banknote,
  HandCoins,
  Tags,
  KeyRound,
  DatabaseBackup,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  href: string;
  label: MessageKey;
  icon: LucideIcon;
  permission: PermissionKey;
  /** Shown when the user holds `permission` or any of these. */
  anyOf?: PermissionKey[];
  /** Hidden when the active licence does not include this option. */
  feature?: LicenseFeature;
}

export const MAIN_NAV: NavItem[] = [{ href: '/dashboard', label: 'nav.dashboard', icon: LayoutDashboard, permission: 'dashboard.view' }];

export const CLINIC_NAV: NavItem[] = [
  { href: '/appointments', label: 'nav.appointments', icon: CalendarDays, permission: 'appointments.view' },
  { href: '/patients', label: 'nav.patients', icon: UsersRound, permission: 'patients.view' },
  { href: '/communications', label: 'nav.communications', icon: MessagesSquare, permission: 'communications.view' },
  { href: '/ai-receptionist', label: 'nav.aiReceptionist', icon: Bot, permission: 'ai.view', feature: 'ai' },
  { href: '/follow-ups', label: 'nav.followUps', icon: ListTodo, permission: 'followups.view' },
  { href: '/calls', label: 'nav.calls', icon: PhoneCall, permission: 'calls.view', feature: 'telephony' },
  { href: '/campaigns', label: 'nav.campaigns', icon: Megaphone, permission: 'marketing.view', feature: 'marketing' },
  { href: '/practitioners', label: 'nav.practitioners', icon: Stethoscope, permission: 'practitioners.view' },
  { href: '/appointment-types', label: 'nav.appointmentTypes', icon: ClipboardList, permission: 'appointments.view' },
];

export const FINANCE_NAV: NavItem[] = [
  { href: '/invoices', label: 'nav.invoices', icon: Receipt, permission: 'finance.view' },
  { href: '/payments', label: 'nav.payments', icon: HandCoins, permission: 'finance.view' },
  { href: '/cash', label: 'nav.cash', icon: Banknote, permission: 'finance.cash' },
  { href: '/expenses', label: 'nav.expenses', icon: Wallet, permission: 'finance.expenses' },
  { href: '/reports', label: 'nav.reports', icon: BarChart3, permission: 'reports.activity', anyOf: ['reports.finance', 'marketing.view'] },
];

export const ADMIN_NAV: NavItem[] = [
  { href: '/users', label: 'nav.users', icon: Users, permission: 'users.view' },
  { href: '/roles', label: 'nav.roles', icon: ShieldCheck, permission: 'roles.view' },
  { href: '/branches', label: 'nav.branches', icon: Building2, permission: 'branches.view' },
  { href: '/settings', label: 'nav.settings', icon: Settings, permission: 'settings.view' },
  { href: '/settings/whatsapp', label: 'nav.whatsapp', icon: MessageCircle, permission: 'communications.configure', feature: 'whatsapp' },
  { href: '/settings/ai', label: 'nav.aiSettings', icon: Sparkles, permission: 'ai.configure', feature: 'ai' },
  { href: '/settings/telephony', label: 'nav.telephony', icon: Phone, permission: 'calls.configure', feature: 'telephony' },
  { href: '/settings/treatments', label: 'nav.treatments', icon: Tags, permission: 'finance.configure' },
  { href: '/settings/backups', label: 'nav.backups', icon: DatabaseBackup, permission: 'system.backup' },
  { href: '/settings/license', label: 'nav.license', icon: KeyRound, permission: 'system.license' },
  { href: '/audit', label: 'nav.audit', icon: ScrollText, permission: 'audit.view' },
];

/** Icons of delivered modules (dashboard module list). */
export const MODULE_ICONS: Partial<Record<MessageKey, LucideIcon>> = {
  'modules.patients': UsersRound,
  'modules.appointments': CalendarDays,
  'modules.whatsapp': MessageCircle,
  'modules.aiReceptionist': Bot,
  'modules.followUps': ListTodo,
  'modules.telephony': PhoneCall,
  'modules.marketing': Megaphone,
  'modules.finance': Wallet,
  'modules.analytics': BarChart3,
};

/** Roadmap modules: shown as non-interactive items so users know what is coming. */
export const UPCOMING: { label: MessageKey; icon: LucideIcon; phase: number }[] = [];

export const navVisible = (item: NavItem, has: (p: PermissionKey) => boolean): boolean => has(item.permission) || (item.anyOf ?? []).some(has);
