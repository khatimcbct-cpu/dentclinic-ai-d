import {
  BarChart3,
  Building2,
  ClipboardList,
  Container,
  Gauge,
  Map,
  MapPinned,
  MessageSquareWarning,
  Recycle,
  Settings,
  ShieldCheck,
  Trash2,
  Truck,
  UserRound,
  Users,
  Wallet,
  Presentation,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  fr: string;
  ar: string;
  icon: LucideIcon;
  num?: string;
}
export interface NavGroup {
  fr: string;
  ar: string;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  {
    fr: 'Pilotage',
    ar: 'القيادة',
    items: [
      { to: '/', fr: 'Tableau de bord', ar: 'لوحة القيادة', icon: Gauge, num: '01' },
      { to: '/map', fr: 'Carte en direct', ar: 'الخريطة المباشرة', icon: Map, num: '03' },
      { to: '/reports', fr: 'Rapports & analyses', ar: 'التقارير والتحليلات', icon: BarChart3, num: '12' },
    ],
  },
  {
    fr: 'Exploitation',
    ar: 'الاستغلال',
    items: [
      { to: '/operations', fr: 'Opérations', ar: 'العمليات', icon: ClipboardList, num: '02' },
      { to: '/zones', fr: 'Zones de collecte', ar: 'مناطق الجمع', icon: MapPinned, num: '04' },
      { to: '/containers', fr: 'Conteneurs QR', ar: 'الحاويات QR', icon: Container, num: '10' },
      { to: '/complaints', fr: 'Réclamations', ar: 'شكاوى المواطنين', icon: MessageSquareWarning, num: '11' },
    ],
  },
  {
    fr: 'Ressources',
    ar: 'الموارد',
    items: [
      { to: '/fleet', fr: 'Flotte', ar: 'حظيرة المركبات', icon: Truck, num: '05' },
      { to: '/employees', fr: 'Personnel', ar: 'المستخدمون', icon: UserRound, num: '06' },
      { to: '/teams', fr: 'Équipes', ar: 'الفرق', icon: Users, num: '07' },
    ],
  },
  {
    fr: 'Valorisation',
    ar: 'التثمين',
    items: [
      { to: '/waste', fr: 'Déchets', ar: 'النفايات', icon: Trash2, num: '08' },
      { to: '/recycling', fr: 'Recyclage', ar: 'الرسكلة', icon: Recycle, num: '09' },
    ],
  },
  {
    fr: 'Administration',
    ar: 'الإدارة',
    items: [
      { to: '/finance', fr: 'Finances', ar: 'المالية', icon: Wallet, num: '13' },
      { to: '/users', fr: 'Utilisateurs & droits', ar: 'المستخدمون والصلاحيات', icon: ShieldCheck, num: '14' },
      { to: '/settings', fr: 'Paramètres', ar: 'الإعدادات', icon: Settings, num: '15' },
    ],
  },
];

export const GUIDE_ITEM: NavItem = { to: '/guide', fr: 'Guide de démonstration', ar: 'دليل العرض', icon: Presentation };
export const ORG_ICON = Building2;
