import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Database, MapPinned, MonitorSmartphone, QrCode, RotateCcw, ShieldAlert, Truck, ClipboardList, MessageSquareWarning, Recycle, Languages, Download, type LucideIcon } from 'lucide-react';
import { Badge, Button, Card, CardHeader, PageHeader, useFeedback } from '../components/ui';
import { useI18n } from '../i18n/I18nContext';
import { useData } from '../store/DataStore';
import { NAV } from '../components/layout/navigation';

interface Step { fr: string; ar: string; to?: string }
interface Flow { letter: string; icon: LucideIcon; fr: string; ar: string; descFr: string; descAr: string; steps: Step[]; cta: { to: string; fr: string; ar: string } }

const FLOWS: Flow[] = [
  {
    letter: 'A', icon: ClipboardList, fr: 'Cycle de vie d’une opération', ar: 'دورة حياة العملية',
    descFr: 'De la planification à la pesée : la clôture d’une opération crée automatiquement une pesée, vide les conteneurs et libère le véhicule.',
    descAr: 'من التخطيط إلى الوزن: إغلاق العملية ينشئ وزنا ويفرغ الحاويات ويحرر المركبة.',
    steps: [
      { fr: 'Créer une opération (zone, type, date, priorité)', ar: 'إنشاء عملية', to: '/operations?new=1' },
      { fr: 'Assigner une équipe, un véhicule et un chauffeur', ar: 'تعيين فرقة ومركبة وسائق' },
      { fr: 'Démarrer l’opération : suivi sur la carte en direct', ar: 'بدء العملية ومتابعتها على الخريطة', to: '/map' },
      { fr: 'Terminer en saisissant le poids collecté', ar: 'الإنهاء مع إدخال الوزن' },
      { fr: 'Vérifier la pesée générée dans le module Déchets', ar: 'التحقق من الوزن في وحدة النفايات', to: '/waste' },
    ],
    cta: { to: '/operations?new=1', fr: 'Créer une opération', ar: 'إنشاء عملية' },
  },
  {
    letter: 'B', icon: Truck, fr: 'Gestion d’un véhicule', ar: 'تسيير مركبة',
    descFr: 'Enregistrer un camion, lui affecter un chauffeur, planifier sa maintenance (la dépense est ajoutée en Finance) puis le remettre en service.',
    descAr: 'تسجيل شاحنة وتعيين سائق وجدولة الصيانة ثم إعادتها للخدمة.',
    steps: [
      { fr: 'Ajouter un véhicule (immatriculation algérienne)', ar: 'إضافة مركبة', to: '/fleet' },
      { fr: 'Affecter un chauffeur depuis la fiche véhicule', ar: 'تعيين سائق من بطاقة المركبة' },
      { fr: 'Enregistrer une maintenance → statut « En maintenance »', ar: 'تسجيل صيانة' },
      { fr: 'Contrôler la dépense dans Finance › Maintenance', ar: 'مراقبة المصروف في المالية', to: '/finance?tab=maintenance' },
      { fr: 'Remettre le véhicule « Disponible »', ar: 'إعادة المركبة متاحة' },
    ],
    cta: { to: '/fleet', fr: 'Ouvrir la flotte', ar: 'فتح الأسطول' },
  },
  {
    letter: 'C', icon: QrCode, fr: 'Conteneur & QR code', ar: 'الحاوية ورمز QR',
    descFr: 'Créer un conteneur, imprimer son étiquette QR, puis simuler un scan terrain pour enregistrer une collecte.',
    descAr: 'إنشاء حاوية وطباعة ملصق QR ثم محاكاة مسح ميداني لتسجيل الجمع.',
    steps: [
      { fr: 'Créer un conteneur et le positionner sur la carte', ar: 'إنشاء حاوية', to: '/containers' },
      { fr: 'Générer / imprimer l’étiquette QR (PNG, SVG)', ar: 'توليد وطباعة الملصق' },
      { fr: 'Scanner le conteneur avec le scanner simulé', ar: 'مسح الحاوية بالماسح المحاكى', to: '/containers/scan' },
      { fr: 'Enregistrer la collecte (taux de remplissage, poids)', ar: 'تسجيل الجمع' },
      { fr: 'Consulter l’historique sur la fiche conteneur', ar: 'الاطلاع على السجل' },
    ],
    cta: { to: '/containers/scan', fr: 'Ouvrir le scanner', ar: 'فتح الماسح' },
  },
  {
    letter: 'D', icon: MessageSquareWarning, fr: 'Traitement d’une réclamation', ar: 'معالجة شكوى',
    descFr: 'Une réclamation citoyenne est enregistrée, assignée à une équipe, suivie puis résolue avec une note de clôture.',
    descAr: 'تسجيل شكوى مواطن وتعيينها لفرقة ومتابعتها ثم حلها.',
    steps: [
      { fr: 'Enregistrer une réclamation (photo, position)', ar: 'تسجيل شكوى', to: '/complaints?new=1' },
      { fr: 'Assigner une équipe', ar: 'تعيين فرقة' },
      { fr: 'Passer le statut à « En cours »', ar: 'تغيير الحالة إلى قيد المعالجة' },
      { fr: 'Résoudre avec une note de résolution', ar: 'الحل مع ملاحظة' },
    ],
    cta: { to: '/complaints', fr: 'Voir les réclamations', ar: 'عرض الشكاوى' },
  },
  {
    letter: 'E', icon: Recycle, fr: 'De la pesée au recyclage', ar: 'من الوزن إلى الرسكلة',
    descFr: 'Une pesée de déchets recyclables est envoyée vers un centre de tri, réceptionnée, triée puis ajoutée à l’inventaire et vendue.',
    descAr: 'إرسال وزن نفايات قابلة للرسكلة إلى مركز فرز ثم استلامه وفرزه وإضافته للمخزون.',
    steps: [
      { fr: 'Saisir une pesée (catégorie, poids)', ar: 'إدخال وزن', to: '/waste' },
      { fr: 'Envoyer vers une installation de recyclage', ar: 'الإرسال إلى منشأة رسكلة' },
      { fr: 'Réceptionner et peser à l’arrivée', ar: 'الاستلام والوزن', to: '/recycling?tab=receptions' },
      { fr: 'Trier : la matière entre en stock', ar: 'الفرز: تدخل المادة المخزون' },
      { fr: 'Vendre un lot depuis l’inventaire', ar: 'بيع دفعة من المخزون', to: '/recycling?tab=inventory' },
    ],
    cta: { to: '/waste', fr: 'Ouvrir les déchets', ar: 'فتح النفايات' },
  },
];

export default function GuidePage() {
  const { L, setLang, lang } = useI18n();
  const { resetDemo } = useData();
  const { confirm, toast } = useFeedback();
  return (
    <>
      <PageHeader icon={BookOpen} title={L('Guide de la démo', 'دليل العرض')} subtitle={L('Découvrez DZ Waste Manager en 10 minutes à travers 5 scénarios métier', 'اكتشف المنصة في 10 دقائق عبر 5 سيناريوهات')} />
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        {[
          { icon: Database, t: L('Données locales', 'بيانات محلية'), d: L('Aucun serveur : toutes vos actions sont sauvegardées dans le LocalStorage de votre navigateur.', 'بدون خادم: تحفظ كل إجراءاتك في متصفحك.') },
          { icon: ShieldAlert, t: L('Données fictives', 'بيانات وهمية'), d: L('Noms, plaques, téléphones et entreprises sont inventés. Les communes et wilayas sont réelles.', 'الأسماء واللوحات والشركات وهمية. البلديات حقيقية.') },
          { icon: MapPinned, t: L('GPS simulé', 'GPS محاكى'), d: L('Les déplacements des véhicules sur la carte sont une simulation, pas un suivi GPS réel.', 'تحركات المركبات محاكاة وليست تتبعا حقيقيا.') },
        ].map((x) => (
          <Card key={x.t}><div className="flex gap-3"><span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-forest-50 text-forest-700"><x.icon className="size-5" /></span><div><p className="font-semibold">{x.t}</p><p className="mt-1 text-sm text-slate-600">{x.d}</p></div></div></Card>
        ))}
      </div>

      <h2 className="mb-3 text-lg font-semibold">{L('Scénarios guidés', 'سيناريوهات موجهة')}</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        {FLOWS.map((f) => (
          <Card key={f.letter}>
            <div className="flex items-start gap-3">
              <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-forest-700 text-lg font-bold text-white">{f.letter}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><f.icon className="size-4 text-forest-700" /><h3 className="font-semibold">{L(f.fr, f.ar)}</h3></div>
                <p className="mt-1 text-sm text-slate-600">{L(f.descFr, f.descAr)}</p>
              </div>
            </div>
            <ol className="mt-4 space-y-2">
              {f.steps.map((s, i) => (
                <li key={i} className="flex items-center gap-3 text-sm">
                  <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{i + 1}</span>
                  {s.to ? <Link to={s.to} className="text-forest-800 hover:underline">{L(s.fr, s.ar)}</Link> : <span className="text-slate-700">{L(s.fr, s.ar)}</span>}
                </li>
              ))}
            </ol>
            <div className="mt-4 flex justify-end"><Link to={f.cta.to}><Button size="sm" icon={ArrowRight}>{L(f.cta.fr, f.cta.ar)}</Button></Link></div>
          </Card>
        ))}
        <Card>
          <CardHeader title={L('Astuces', 'نصائح')} />
          <ul className="space-y-3 text-sm text-slate-700">
            <li className="flex gap-2"><Languages className="mt-0.5 size-4 shrink-0 text-forest-700" />{L('Basculez en arabe (RTL) depuis la barre supérieure.', 'بدل إلى العربية من الشريط العلوي.')} <button className="font-medium text-forest-700 hover:underline" onClick={() => setLang(lang === 'fr' ? 'ar' : 'fr')}>{lang === 'fr' ? 'العربية' : 'Français'}</button></li>
            <li className="flex gap-2"><Download className="mt-0.5 size-4 shrink-0 text-forest-700" />{L('Chaque tableau s’exporte en CSV ; le module Rapports filtre par période.', 'كل جدول قابل للتصدير CSV.')}</li>
            <li className="flex gap-2"><MonitorSmartphone className="mt-0.5 size-4 shrink-0 text-forest-700" />{L('L’interface est responsive : testez-la sur mobile et tablette.', 'الواجهة متجاوبة مع الهاتف واللوحة.')}</li>
            <li className="flex gap-2"><RotateCcw className="mt-0.5 size-4 shrink-0 text-forest-700" />{L('Vous pouvez réinitialiser la démo à tout moment.', 'يمكنك إعادة تعيين العرض في أي وقت.')} <button className="font-medium text-red-600 hover:underline" onClick={async () => { if (await confirm({ title: L('Réinitialiser la démo ?', 'إعادة تعيين العرض؟'), message: L('Toutes vos modifications seront perdues.', 'ستفقد كل التعديلات.'), danger: true })) { resetDemo(); toast('success', L('Démo réinitialisée', 'تمت إعادة التعيين')); } }}>{L('Réinitialiser', 'إعادة تعيين')}</button></li>
          </ul>
        </Card>
      </div>

      <h2 className="mt-8 mb-3 text-lg font-semibold">{L('Les 15 modules', 'الوحدات الـ15')}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {NAV.flatMap((g) => g.items).filter((it) => it.num).sort((a, b) => a.num!.localeCompare(b.num!)).map((it) => (
          <Link key={it.to} to={it.to} className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 transition hover:border-forest-300 hover:shadow-sm">
            <span className="inline-flex size-9 items-center justify-center rounded-lg bg-slate-50 text-slate-600 group-hover:bg-forest-50 group-hover:text-forest-700"><it.icon className="size-4.5" /></span>
            <div className="min-w-0"><Badge tone="gray">{it.num}</Badge><p className="truncate text-sm font-medium">{L(it.fr, it.ar)}</p></div>
          </Link>
        ))}
      </div>
    </>
  );
}
