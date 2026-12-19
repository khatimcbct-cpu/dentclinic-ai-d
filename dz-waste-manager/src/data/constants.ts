import type { Bilingual } from '../i18n/I18nContext';
import type {
  CollectionType,
  ComplaintCategory,
  ComplaintChannel,
  ComplaintStatus,
  ContainerStatus,
  ContainerType,
  EmployeeStatus,
  ExpenseCategory,
  Facility,
  Frequency,
  FuelType,
  InvoiceStatus,
  MaintenanceRecord,
  OperationStatus,
  Organization,
  PermissionLevel,
  Position,
  Priority,
  ReceptionStatus,
  Role,
  Shift,
  VehicleStatus,
  VehicleType,
  WasteCategory,
  WasteRecord,
  Wilaya,
  AttendanceStatus,
} from '../types';

export type Tone = 'green' | 'blue' | 'amber' | 'red' | 'gray' | 'violet' | 'teal' | 'orange';

export interface LabelDef extends Bilingual {
  tone?: Tone;
}

type LabelMap<K extends string> = Record<K, LabelDef>;

export const WILAYAS: { name: Wilaya; code: string; ar: string; lat: number; lng: number }[] = [
  { name: 'Alger', code: '16', ar: 'الجزائر', lat: 36.7538, lng: 3.0588 },
  { name: 'Blida', code: '09', ar: 'البليدة', lat: 36.47, lng: 2.8277 },
  { name: 'Oran', code: '31', ar: 'وهران', lat: 35.6971, lng: -0.6308 },
  { name: 'Constantine', code: '25', ar: 'قسنطينة', lat: 36.365, lng: 6.6147 },
  { name: 'Sétif', code: '19', ar: 'سطيف', lat: 36.1911, lng: 5.4137 },
  { name: 'Béjaïa', code: '06', ar: 'بجاية', lat: 36.7509, lng: 5.0567 },
];

export const OPERATION_STATUS: LabelMap<OperationStatus> = {
  pending: { fr: 'En attente', ar: 'قيد الانتظار', tone: 'amber' },
  assigned: { fr: 'Assignée', ar: 'مسندة', tone: 'blue' },
  in_progress: { fr: 'En cours', ar: 'جارية', tone: 'violet' },
  completed: { fr: 'Terminée', ar: 'منجزة', tone: 'green' },
  failed: { fr: 'Échouée', ar: 'فاشلة', tone: 'red' },
  cancelled: { fr: 'Annulée', ar: 'ملغاة', tone: 'gray' },
};

export const PRIORITY: LabelMap<Priority> = {
  low: { fr: 'Basse', ar: 'منخفضة', tone: 'gray' },
  normal: { fr: 'Normale', ar: 'عادية', tone: 'blue' },
  high: { fr: 'Haute', ar: 'عالية', tone: 'orange' },
  urgent: { fr: 'Urgente', ar: 'مستعجلة', tone: 'red' },
};

export const COLLECTION_TYPE: LabelMap<CollectionType> = {
  household: { fr: 'Ordures ménagères', ar: 'نفايات منزلية', tone: 'green' },
  selective: { fr: 'Collecte sélective', ar: 'جمع انتقائي', tone: 'teal' },
  bulky: { fr: 'Encombrants', ar: 'نفايات ضخمة', tone: 'orange' },
  green: { fr: 'Déchets verts', ar: 'نفايات خضراء', tone: 'green' },
  construction: { fr: 'Gravats / BTP', ar: 'ردوم البناء', tone: 'amber' },
  industrial: { fr: 'Déchets industriels', ar: 'نفايات صناعية', tone: 'violet' },
  street_cleaning: { fr: 'Nettoiement voirie', ar: 'تنظيف الطرقات', tone: 'blue' },
};

export const VEHICLE_STATUS: LabelMap<VehicleStatus> = {
  available: { fr: 'Disponible', ar: 'متاحة', tone: 'green' },
  in_operation: { fr: 'En opération', ar: 'في مهمة', tone: 'blue' },
  maintenance: { fr: 'Maintenance', ar: 'صيانة', tone: 'amber' },
  out_of_service: { fr: 'Hors service', ar: 'خارج الخدمة', tone: 'red' },
};

export const VEHICLE_TYPE: LabelMap<VehicleType> = {
  compactor: { fr: 'Benne tasseuse', ar: 'شاحنة ضاغطة' },
  skip_loader: { fr: 'Porte-caisson', ar: 'حاملة حاويات' },
  tipper: { fr: 'Camion benne', ar: 'شاحنة قلابة' },
  hook_lift: { fr: 'Ampliroll', ar: 'شاحنة بخطاف' },
  sweeper: { fr: 'Balayeuse', ar: 'كناسة آلية' },
  utility: { fr: 'Utilitaire', ar: 'مركبة نفعية' },
};

export const FUEL_TYPE: LabelMap<FuelType> = {
  diesel: { fr: 'Gasoil', ar: 'مازوت' },
  gasoline: { fr: 'Essence', ar: 'بنزين' },
  gpl: { fr: 'GPL / Sirghaz', ar: 'سيرغاز' },
};

export const MAINTENANCE_TYPE: LabelMap<MaintenanceRecord['type']> = {
  preventive: { fr: 'Préventive', ar: 'وقائية', tone: 'blue' },
  corrective: { fr: 'Corrective', ar: 'تصحيحية', tone: 'orange' },
  inspection: { fr: 'Contrôle technique', ar: 'مراقبة تقنية', tone: 'violet' },
  tires: { fr: 'Pneumatiques', ar: 'إطارات', tone: 'gray' },
  oil_change: { fr: 'Vidange', ar: 'تغيير الزيت', tone: 'teal' },
};

export const POSITION: LabelMap<Position> = {
  driver: { fr: 'Chauffeur', ar: 'سائق' },
  worker: { fr: 'Agent de collecte', ar: 'عون جمع' },
  supervisor: { fr: "Chef d'équipe", ar: 'رئيس فرقة' },
  mechanic: { fr: 'Mécanicien', ar: 'ميكانيكي' },
  operations_manager: { fr: 'Responsable exploitation', ar: 'مسؤول الاستغلال' },
  sorting_agent: { fr: 'Agent de tri', ar: 'عون فرز' },
  admin_agent: { fr: 'Agent administratif', ar: 'عون إداري' },
};

export const EMPLOYEE_STATUS: LabelMap<EmployeeStatus> = {
  active: { fr: 'Actif', ar: 'نشط', tone: 'green' },
  on_leave: { fr: 'En congé', ar: 'في عطلة', tone: 'amber' },
  inactive: { fr: 'Inactif', ar: 'غير نشط', tone: 'gray' },
};

export const ATTENDANCE: LabelMap<AttendanceStatus> = {
  present: { fr: 'Présent', ar: 'حاضر', tone: 'green' },
  absent: { fr: 'Absent', ar: 'غائب', tone: 'red' },
  late: { fr: 'Retard', ar: 'متأخر', tone: 'amber' },
  leave: { fr: 'Congé', ar: 'عطلة', tone: 'blue' },
};

export const SHIFT: LabelMap<Shift> = {
  morning: { fr: 'Matin (05h–12h)', ar: 'صباحي (05سا–12سا)' },
  afternoon: { fr: 'Après-midi (12h–19h)', ar: 'مسائي (12سا–19سا)' },
  night: { fr: 'Nuit (20h–03h)', ar: 'ليلي (20سا–03سا)' },
};

export const DAYS: Bilingual[] = [
  { fr: 'Dim', ar: 'الأحد' },
  { fr: 'Lun', ar: 'الإثنين' },
  { fr: 'Mar', ar: 'الثلاثاء' },
  { fr: 'Mer', ar: 'الأربعاء' },
  { fr: 'Jeu', ar: 'الخميس' },
  { fr: 'Ven', ar: 'الجمعة' },
  { fr: 'Sam', ar: 'السبت' },
];

export const WASTE_CATEGORY: Record<WasteCategory, LabelDef & { color: string }> = {
  household: { fr: 'Ordures ménagères', ar: 'نفايات منزلية', color: '#166534' },
  organic: { fr: 'Déchets organiques', ar: 'نفايات عضوية', color: '#65a30d' },
  plastic: { fr: 'Plastique', ar: 'بلاستيك', color: '#0284c7' },
  paper: { fr: 'Papier', ar: 'ورق', color: '#7c3aed' },
  cardboard: { fr: 'Carton', ar: 'كرتون', color: '#b45309' },
  glass: { fr: 'Verre', ar: 'زجاج', color: '#0d9488' },
  metal: { fr: 'Métal', ar: 'معادن', color: '#64748b' },
  construction: { fr: 'Déchets BTP', ar: 'نفايات البناء', color: '#a16207' },
  industrial: { fr: 'Déchets industriels', ar: 'نفايات صناعية', color: '#be123c' },
};

export const RECYCLABLE: WasteCategory[] = ['plastic', 'paper', 'cardboard', 'glass', 'metal', 'organic'];

export const DESTINATION: LabelMap<WasteRecord['destination']> = {
  landfill: { fr: 'CET (enfouissement)', ar: 'مركز الردم التقني', tone: 'gray' },
  recycling: { fr: 'Recyclage', ar: 'رسكلة', tone: 'green' },
  composting: { fr: 'Compostage', ar: 'تسميد', tone: 'teal' },
  pending: { fr: 'À orienter', ar: 'في انتظار التوجيه', tone: 'amber' },
};

export const FREQUENCY: LabelMap<Frequency> = {
  twice_daily: { fr: '2 fois / jour', ar: 'مرتان يوميا' },
  daily: { fr: 'Quotidienne', ar: 'يومية' },
  alternate: { fr: 'Un jour sur deux', ar: 'يوم بعد يوم' },
  twice_weekly: { fr: '2 fois / semaine', ar: 'مرتان أسبوعيا' },
  weekly: { fr: 'Hebdomadaire', ar: 'أسبوعية' },
};

export const CONTAINER_TYPE: Record<ContainerType, LabelDef & { capacity: number }> = {
  bin_240: { fr: 'Bac roulant 240 L', ar: 'حاوية 240 لتر', capacity: 240 },
  bin_660: { fr: 'Bac roulant 660 L', ar: 'حاوية 660 لتر', capacity: 660 },
  bin_1100: { fr: 'Bac 1100 L', ar: 'حاوية 1100 لتر', capacity: 1100 },
  underground: { fr: 'Conteneur enterré 5 m³', ar: 'حاوية مدفونة 5 م³', capacity: 5000 },
  recycling_point: { fr: "Point d'apport volontaire", ar: 'نقطة فرز طوعي', capacity: 3000 },
  skip: { fr: 'Caisson 10 m³', ar: 'صندوق 10 م³', capacity: 10000 },
};

export const CONTAINER_STATUS: LabelMap<ContainerStatus> = {
  active: { fr: 'En service', ar: 'في الخدمة', tone: 'green' },
  damaged: { fr: 'Endommagé', ar: 'متضرر', tone: 'red' },
  maintenance: { fr: 'En réparation', ar: 'قيد التصليح', tone: 'amber' },
  inactive: { fr: 'Retiré', ar: 'مسحوب', tone: 'gray' },
};

export const COMPLAINT_STATUS: LabelMap<ComplaintStatus> = {
  new: { fr: 'Nouvelle', ar: 'جديدة', tone: 'amber' },
  assigned: { fr: 'Assignée', ar: 'مسندة', tone: 'blue' },
  in_progress: { fr: 'En traitement', ar: 'قيد المعالجة', tone: 'violet' },
  resolved: { fr: 'Résolue', ar: 'محلولة', tone: 'green' },
  rejected: { fr: 'Rejetée', ar: 'مرفوضة', tone: 'gray' },
};

export const COMPLAINT_CATEGORY: LabelMap<ComplaintCategory> = {
  overflow: { fr: 'Bac débordant', ar: 'حاوية ممتلئة' },
  missed_collection: { fr: 'Collecte non effectuée', ar: 'عدم الجمع' },
  illegal_dumping: { fr: 'Dépôt sauvage', ar: 'رمي عشوائي' },
  damaged_container: { fr: 'Bac endommagé', ar: 'حاوية متضررة' },
  odor: { fr: 'Mauvaises odeurs', ar: 'روائح كريهة' },
  noise: { fr: 'Nuisance sonore', ar: 'إزعاج' },
  other: { fr: 'Autre', ar: 'أخرى' },
};

export const COMPLAINT_CHANNEL: LabelMap<ComplaintChannel> = {
  phone: { fr: 'Téléphone', ar: 'هاتف' },
  web: { fr: 'Portail web', ar: 'بوابة إلكترونية' },
  mobile: { fr: 'Application mobile', ar: 'تطبيق الهاتف' },
  counter: { fr: 'Guichet APC', ar: 'شباك البلدية' },
  social: { fr: 'Réseaux sociaux', ar: 'شبكات التواصل' },
};

export const RECEPTION_STATUS: LabelMap<ReceptionStatus> = {
  in_transit: { fr: 'En transit', ar: 'في الطريق', tone: 'amber' },
  received: { fr: 'Pesée / reçue', ar: 'مستلمة وموزونة', tone: 'blue' },
  sorted: { fr: 'Triée', ar: 'مفرزة', tone: 'green' },
};

export const FACILITY_TYPE: LabelMap<Facility['type']> = {
  sorting_center: { fr: 'Centre de tri', ar: 'مركز فرز', tone: 'blue' },
  recycling_plant: { fr: 'Unité de recyclage', ar: 'وحدة رسكلة', tone: 'green' },
  composting: { fr: 'Plateforme de compostage', ar: 'منصة تسميد', tone: 'teal' },
  cet: { fr: "Centre d'enfouissement (CET)", ar: 'مركز الردم التقني', tone: 'gray' },
};

export const EXPENSE_CATEGORY: Record<ExpenseCategory, LabelDef & { color: string }> = {
  fuel: { fr: 'Carburant', ar: 'وقود', color: '#0284c7', tone: 'blue' },
  maintenance: { fr: 'Maintenance véhicules', ar: 'صيانة المركبات', color: '#d97706', tone: 'amber' },
  salaries: { fr: 'Salaires et charges', ar: 'الأجور والأعباء', color: '#166534', tone: 'green' },
  operational: { fr: 'Frais opérationnels', ar: 'مصاريف تشغيلية', color: '#7c3aed', tone: 'violet' },
  equipment: { fr: 'Équipements / bacs', ar: 'تجهيزات وحاويات', color: '#0d9488', tone: 'teal' },
  other: { fr: 'Autres', ar: 'أخرى', color: '#64748b', tone: 'gray' },
};

export const PAYMENT_METHOD: LabelMap<'transfer' | 'cheque' | 'cash' | 'card'> = {
  transfer: { fr: 'Virement', ar: 'تحويل' },
  cheque: { fr: 'Chèque', ar: 'صك' },
  cash: { fr: 'Espèces', ar: 'نقدا' },
  card: { fr: 'Carte CIB', ar: 'بطاقة CIB' },
};

export const INVOICE_STATUS: LabelMap<InvoiceStatus> = {
  paid: { fr: 'Payée', ar: 'مدفوعة', tone: 'green' },
  pending: { fr: 'En attente', ar: 'في الانتظار', tone: 'amber' },
  overdue: { fr: 'En retard', ar: 'متأخرة', tone: 'red' },
  partial: { fr: 'Partielle', ar: 'جزئية', tone: 'blue' },
  draft: { fr: 'Brouillon', ar: 'مسودة', tone: 'gray' },
};

export const CLIENT_TYPE: LabelMap<'municipality' | 'company' | 'industrial' | 'recycler'> = {
  municipality: { fr: 'Commune (APC)', ar: 'بلدية' },
  company: { fr: 'Entreprise', ar: 'مؤسسة' },
  industrial: { fr: 'Industriel', ar: 'صناعي' },
  recycler: { fr: 'Recycleur', ar: 'مرسكل' },
};

export const ROLE: LabelMap<Role> = {
  super_admin: { fr: 'Super Admin', ar: 'مدير عام للنظام', tone: 'red' },
  municipality_admin: { fr: 'Admin municipalité', ar: 'مسؤول البلدية', tone: 'violet' },
  company_manager: { fr: "Gérant d'entreprise", ar: 'مسير المؤسسة', tone: 'blue' },
  operations_manager: { fr: 'Resp. exploitation', ar: 'مسؤول الاستغلال', tone: 'teal' },
  fleet_manager: { fr: 'Resp. parc', ar: 'مسؤول الحظيرة', tone: 'orange' },
  supervisor: { fr: 'Superviseur', ar: 'مشرف', tone: 'amber' },
  driver: { fr: 'Chauffeur', ar: 'سائق', tone: 'gray' },
  worker: { fr: 'Agent', ar: 'عون', tone: 'gray' },
  recycling_manager: { fr: 'Resp. recyclage', ar: 'مسؤول الرسكلة', tone: 'green' },
};

export const ORG_TYPE: LabelMap<Organization['type']> = {
  municipality: { fr: 'Commune / APC', ar: 'بلدية' },
  public_company: { fr: 'Établissement public (EPIC)', ar: 'مؤسسة عمومية' },
  private_company: { fr: 'Entreprise privée', ar: 'مؤسسة خاصة' },
  recycler: { fr: 'Entreprise de recyclage', ar: 'مؤسسة رسكلة' },
};

export const PLAN: LabelMap<Organization['plan']> = {
  starter: { fr: 'Starter', ar: 'أساسي', tone: 'gray' },
  professional: { fr: 'Professionnel', ar: 'احترافي', tone: 'blue' },
  enterprise: { fr: 'Entreprise', ar: 'مؤسسات', tone: 'green' },
};

export const PERMISSION_LEVEL: LabelMap<PermissionLevel> = {
  none: { fr: 'Aucun', ar: 'لا شيء', tone: 'gray' },
  read: { fr: 'Lecture', ar: 'قراءة', tone: 'blue' },
  write: { fr: 'Écriture', ar: 'كتابة', tone: 'amber' },
  admin: { fr: 'Admin', ar: 'إدارة', tone: 'green' },
};

/** Permission modules shown in the role matrix */
export const PERMISSION_MODULES: { key: string; fr: string; ar: string }[] = [
  { key: 'dashboard', fr: 'Tableau de bord', ar: 'لوحة القيادة' },
  { key: 'operations', fr: 'Opérations', ar: 'العمليات' },
  { key: 'map', fr: 'Carte', ar: 'الخريطة' },
  { key: 'zones', fr: 'Zones', ar: 'المناطق' },
  { key: 'fleet', fr: 'Flotte', ar: 'الحظيرة' },
  { key: 'employees', fr: 'Personnel', ar: 'المستخدمون' },
  { key: 'teams', fr: 'Équipes', ar: 'الفرق' },
  { key: 'waste', fr: 'Déchets', ar: 'النفايات' },
  { key: 'recycling', fr: 'Recyclage', ar: 'الرسكلة' },
  { key: 'containers', fr: 'Conteneurs QR', ar: 'الحاويات' },
  { key: 'complaints', fr: 'Réclamations', ar: 'الشكاوى' },
  { key: 'reports', fr: 'Rapports', ar: 'التقارير' },
  { key: 'finance', fr: 'Finances', ar: 'المالية' },
  { key: 'users', fr: 'Utilisateurs', ar: 'المستخدمون والصلاحيات' },
  { key: 'settings', fr: 'Paramètres', ar: 'الإعدادات' },
];

export const TEAM_COLORS = ['#16a34a', '#0284c7', '#7c3aed', '#ea580c', '#db2777', '#0d9488', '#ca8a04', '#4f46e5', '#dc2626', '#059669'];
