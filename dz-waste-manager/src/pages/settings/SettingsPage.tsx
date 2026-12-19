import { useEffect, useRef, useState } from 'react';
import { Bell, Building2, Database, Globe, ImagePlus, Info, Languages, Palette, RotateCcw, Save, Settings as SettingsIcon, SlidersHorizontal, Trash2, Upload, User as UserIcon, CheckCircle2, Download } from 'lucide-react';
import { Badge, Button, Card, CardHeader, Field, FormGrid, Input, PageHeader, Select, Tabs, Toggle, useFeedback, useForm } from '../../components/ui';
import { DEMO_USER_ID } from '../../data/seed';
import { useI18n } from '../../i18n/I18nContext';
import { useData } from '../../store/DataStore';
import { enumOptions } from '../../lib/options';
import { ORG_TYPE, ROLE, WILAYAS } from '../../data/constants';
import { downloadBlob, imageToDataUrl } from '../../lib/csv';
import { fmtDateTime, fmtNumber } from '../../lib/format';
import { LogoMark } from '../../components/layout/Logo';
import type { Settings, Wilaya } from '../../types';

type Tab = 'org' | 'appearance' | 'notifications' | 'general' | 'demo';

const ACCENTS: { key: Settings['accent']; fr: string; ar: string; swatch: string[] }[] = [
  { key: 'forest', fr: 'Vert forêt', ar: 'أخضر غابي', swatch: ['#0f3d2e', '#1a6b4c', '#86d4a6'] },
  { key: 'emerald', fr: 'Émeraude', ar: 'زمردي', swatch: ['#064e3b', '#059669', '#6ee7b7'] },
  { key: 'teal', fr: 'Sarcelle', ar: 'أزرق مخضر', swatch: ['#134e4a', '#0d9488', '#5eead4'] },
];

function OrgProfile() {
  const { L, tl } = useI18n();
  const { state, updateSettings, log } = useData();
  const { toast } = useFeedback();
  const s = state.settings;
  type V = Pick<Settings, 'orgName' | 'orgLegalName' | 'orgType' | 'wilaya' | 'address' | 'phone' | 'email' | 'website' | 'nif' | 'rc'>;
  const pick = (): V => ({ orgName: s.orgName, orgLegalName: s.orgLegalName, orgType: s.orgType, wilaya: s.wilaya, address: s.address, phone: s.phone, email: s.email, website: s.website, nif: s.nif, rc: s.rc });
  const { values, set, errors, submit, reset } = useForm<V>(pick(), (v) => ({
    orgName: v.orgName.trim().length < 2 ? L('Nom requis', 'الاسم مطلوب') : undefined,
    email: v.email && !/^\S+@\S+\.\S+$/.test(v.email) ? L('E-mail invalide', 'بريد غير صالح') : undefined,
    nif: v.nif && !/^\d{15}$/.test(v.nif) ? L('Le NIF comporte 15 chiffres', 'رقم التعريف الجبائي 15 رقما') : undefined,
  }));
  const fileRef = useRef<HTMLInputElement>(null);
  const onLogo = async (f?: File) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast('error', L('Format non supporté', 'صيغة غير مدعومة'), L('Choisissez une image PNG, JPG ou SVG.', 'اختر صورة PNG أو JPG أو SVG.'));
    try {
      updateSettings({ logo: await imageToDataUrl(f, 256) });
      toast('success', L('Logo mis à jour', 'تم تحديث الشعار'), L('Visible dans la barre latérale et sur les documents.', 'يظهر في الشريط الجانبي والوثائق.'));
    } catch {
      toast('error', L('Lecture impossible', 'تعذرت القراءة'));
    }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader title={L('Profil de l’organisation', 'ملف المؤسسة')} subtitle={L('Ces informations apparaissent sur les factures, rapports et étiquettes QR.', 'تظهر هذه المعلومات في الفواتير والتقارير وملصقات QR.')} />
        <FormGrid>
          <Field label={L('Nom commercial', 'الاسم التجاري')} required error={errors.orgName}><Input value={values.orgName} onChange={(e) => set('orgName', e.target.value)} invalid={!!errors.orgName} /></Field>
          <Field label={L('Type d’organisation', 'نوع المؤسسة')}><Select value={values.orgType} onChange={(e) => set('orgType', e.target.value as Settings['orgType'])} options={enumOptions(ORG_TYPE, tl)} /></Field>
          <Field label={L('Raison sociale', 'التسمية القانونية')} className="sm:col-span-2"><Input value={values.orgLegalName} onChange={(e) => set('orgLegalName', e.target.value)} /></Field>
          <Field label="Wilaya"><Select value={values.wilaya} onChange={(e) => set('wilaya', e.target.value as Wilaya)} options={WILAYAS.map((w) => ({ value: w.name, label: `${w.code} — ${L(w.name, w.ar)}` }))} /></Field>
          <Field label={L('Adresse', 'العنوان')}><Input value={values.address} onChange={(e) => set('address', e.target.value)} /></Field>
          <Field label={L('Téléphone', 'الهاتف')}><Input value={values.phone} onChange={(e) => set('phone', e.target.value)} dir="ltr" /></Field>
          <Field label="E-mail" error={errors.email}><Input value={values.email} onChange={(e) => set('email', e.target.value)} invalid={!!errors.email} dir="ltr" /></Field>
          <Field label={L('Site web', 'الموقع')}><Input value={values.website} onChange={(e) => set('website', e.target.value)} dir="ltr" /></Field>
          <Field label="NIF" error={errors.nif} hint={L('Numéro d’identification fiscale (fictif)', 'رقم التعريف الجبائي (وهمي)')}><Input value={values.nif} onChange={(e) => set('nif', e.target.value)} invalid={!!errors.nif} dir="ltr" /></Field>
          <Field label={L('Registre du commerce', 'السجل التجاري')}><Input value={values.rc} onChange={(e) => set('rc', e.target.value)} dir="ltr" /></Field>
        </FormGrid>
        <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button variant="outline" onClick={() => reset(pick())}>{L('Annuler les modifications', 'إلغاء التعديلات')}</Button>
          <Button icon={Save} onClick={() => submit((v) => { updateSettings({ ...v, orgName: v.orgName.trim() }); log({ module: 'settings', action: 'update', label: 'Profil de l’organisation mis à jour' }); toast('success', L('Profil enregistré', 'تم حفظ الملف')); })}>{L('Enregistrer', 'حفظ')}</Button>
        </div>
      </Card>
      <Card>
        <CardHeader title={L('Logo', 'الشعار')} subtitle={L('PNG/JPG/SVG — redimensionné automatiquement', 'يتم تغيير الحجم تلقائيا')} />
        <div className="flex flex-col items-center gap-4">
          <div className="flex size-32 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50">
            {s.logo ? <img src={s.logo} alt="logo" className="size-full object-contain p-2" /> : <LogoMark className="size-16" />}
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { onLogo(e.target.files?.[0]); e.target.value = ''; }} />
          <div className="flex gap-2">
            <Button variant="outline" icon={s.logo ? Upload : ImagePlus} onClick={() => fileRef.current?.click()}>{s.logo ? L('Remplacer', 'استبدال') : L('Importer un logo', 'رفع شعار')}</Button>
            {s.logo && <Button variant="ghost" icon={Trash2} onClick={() => { updateSettings({ logo: undefined }); toast('success', L('Logo supprimé', 'تم حذف الشعار')); }}>{L('Retirer', 'إزالة')}</Button>}
          </div>
          <p className="text-center text-xs text-slate-500">{L('Le logo est stocké localement dans votre navigateur (démo).', 'يخزن الشعار محليا في متصفحك (عرض).')}</p>
        </div>
      </Card>
    </div>
  );
}

function Appearance() {
  const { L, lang, setLang } = useI18n();
  const { state, updateSettings } = useData();
  const { toast } = useFeedback();
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title={L('Langue de l’interface', 'لغة الواجهة')} subtitle={L('L’arabe active automatiquement la mise en page de droite à gauche (RTL).', 'العربية تفعل تلقائيا الاتجاه من اليمين إلى اليسار.')} />
        <div className="grid grid-cols-2 gap-3">
          {([['fr', 'Français', 'Interface en français', 'LTR'], ['ar', 'العربية', 'واجهة باللغة العربية', 'RTL']] as const).map(([k, name, desc, dir]) => (
            <button key={k} onClick={() => { setLang(k); toast('success', k === 'fr' ? 'Langue : Français' : 'اللغة: العربية'); }} className={`rounded-xl border-2 p-4 text-start transition ${lang === k ? 'border-forest-600 bg-forest-50' : 'border-slate-200 hover:border-slate-300'}`}>
              <div className="flex items-center justify-between"><Languages className="size-5 text-forest-700" />{lang === k && <CheckCircle2 className="size-5 text-forest-600" />}</div>
              <p className="mt-3 text-lg font-semibold" style={{ fontFamily: k === 'ar' ? 'Cairo' : undefined }}>{name}</p>
              <p className="text-xs text-slate-500">{desc}</p>
              <Badge tone="gray" className="mt-2">{dir}</Badge>
            </button>
          ))}
        </div>
        <p className="mt-4 text-xs text-slate-500">{L('Devise : Dinar algérien (DZD). Unités : kilogrammes et tonnes.', 'العملة: الدينار الجزائري. الوحدات: الكيلوغرام والطن.')}</p>
      </Card>
      <Card>
        <CardHeader title={L('Couleur d’accentuation', 'لون التمييز')} subtitle={L('Personnalisez la teinte principale de la plateforme.', 'خصص اللون الرئيسي للمنصة.')} />
        <div className="grid grid-cols-3 gap-3">
          {ACCENTS.map((a) => (
            <button key={a.key} onClick={() => { updateSettings({ accent: a.key }); toast('success', L('Thème appliqué', 'تم تطبيق السمة'), L(a.fr, a.ar)); }} className={`rounded-xl border-2 p-3 transition ${state.settings.accent === a.key ? 'border-forest-600 bg-forest-50' : 'border-slate-200 hover:border-slate-300'}`}>
              <div className="flex h-10 overflow-hidden rounded-lg">{a.swatch.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</div>
              <p className="mt-2 text-sm font-medium">{L(a.fr, a.ar)}</p>
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Notifications() {
  const { L } = useI18n();
  const { state, updateSettings } = useData();
  const { toast } = useFeedback();
  const n = state.settings.notifications;
  const setN = (k: keyof Settings['notifications'], v: boolean) => {
    updateSettings({ notifications: { ...n, [k]: v } });
    toast('success', v ? L('Notification activée', 'تم تفعيل الإشعار') : L('Notification désactivée', 'تم تعطيل الإشعار'));
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title={L('Canaux', 'القنوات')} subtitle={L('Simulés dans la démo : aucun message réel n’est envoyé.', 'محاكاة: لا يتم إرسال رسائل حقيقية.')} />
        <div className="divide-y divide-slate-100">
          <Toggle checked={n.email} onChange={(v) => setN('email', v)} label="E-mail" description={L('Récapitulatifs et alertes par e-mail', 'ملخصات وتنبيهات بالبريد')} />
          <Toggle checked={n.sms} onChange={(v) => setN('sms', v)} label="SMS" description={L('Alertes urgentes aux superviseurs (Mobilis, Djezzy, Ooredoo)', 'تنبيهات عاجلة للمشرفين')} />
          <Toggle checked={n.push} onChange={(v) => setN('push', v)} label={L('Notifications push', 'إشعارات فورية')} description={L('Application mobile des équipes terrain', 'تطبيق الفرق الميدانية')} />
        </div>
      </Card>
      <Card>
        <CardHeader title={L('Événements', 'الأحداث')} subtitle={L('Choisissez les événements qui déclenchent une alerte dans la cloche.', 'اختر الأحداث التي تطلق تنبيها.')} />
        <div className="divide-y divide-slate-100">
          <Toggle checked={n.complaints} onChange={(v) => setN('complaints', v)} label={L('Nouvelles réclamations', 'شكاوى جديدة')} />
          <Toggle checked={n.maintenance} onChange={(v) => setN('maintenance', v)} label={L('Maintenance & carburant', 'الصيانة والوقود')} />
          <Toggle checked={n.containers} onChange={(v) => setN('containers', v)} label={L('Conteneurs pleins', 'حاويات ممتلئة')} />
          <Toggle checked={n.invoices} onChange={(v) => setN('invoices', v)} label={L('Factures en retard', 'فواتير متأخرة')} />
          <Toggle checked={n.dailyReport} onChange={(v) => setN('dailyReport', v)} label={L('Rapport quotidien', 'التقرير اليومي')} description={L('Envoyé chaque soir à 20h00', 'يرسل كل مساء على الساعة 20:00')} />
        </div>
      </Card>
    </div>
  );
}

function General() {
  const { L } = useI18n();
  const { state, updateSettings } = useData();
  const { toast } = useFeedback();
  const s = state.settings;
  interface V { dateFormat: Settings['dateFormat']; weightUnit: Settings['weightUnit']; pageSize: string; fillAlertThreshold: string; maintenanceAlertDays: string; workdayStart: string; workdayEnd: string }
  const pick = (): V => ({ dateFormat: s.dateFormat, weightUnit: s.weightUnit, pageSize: String(s.pageSize), fillAlertThreshold: String(s.fillAlertThreshold), maintenanceAlertDays: String(s.maintenanceAlertDays), workdayStart: s.workdayStart, workdayEnd: s.workdayEnd });
  const { values, set, errors, submit, reset } = useForm<V>(pick(), (v) => ({
    fillAlertThreshold: !(Number(v.fillAlertThreshold) >= 50 && Number(v.fillAlertThreshold) <= 100) ? L('Entre 50 et 100 %', 'بين 50 و100%') : undefined,
    maintenanceAlertDays: !(Number(v.maintenanceAlertDays) >= 1 && Number(v.maintenanceAlertDays) <= 60) ? L('Entre 1 et 60 jours', 'بين 1 و60 يوما') : undefined,
    workdayEnd: v.workdayEnd <= v.workdayStart ? L('Doit être après le début', 'يجب أن يكون بعد البداية') : undefined,
  }));
  useEffect(() => {
    reset(pick());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s]);
  return (
    <Card>
      <CardHeader title={L('Configuration générale', 'الإعدادات العامة')} subtitle={L('Formats d’affichage, seuils d’alerte et horaires de travail.', 'صيغ العرض، عتبات التنبيه وساعات العمل.')} />
      <FormGrid cols={3}>
        <Field label={L('Format de date', 'صيغة التاريخ')}><Select value={values.dateFormat} onChange={(e) => set('dateFormat', e.target.value as Settings['dateFormat'])} options={[{ value: 'dd/mm/yyyy', label: 'JJ/MM/AAAA' }, { value: 'yyyy-mm-dd', label: 'AAAA-MM-JJ' }]} /></Field>
        <Field label={L('Unité de poids préférée', 'وحدة الوزن')}><Select value={values.weightUnit} onChange={(e) => set('weightUnit', e.target.value as Settings['weightUnit'])} options={[{ value: 't', label: L('Tonnes (auto au-delà de 1 000 kg)', 'طن (تلقائيا فوق 1000 كغ)') }, { value: 'kg', label: L('Kilogrammes', 'كيلوغرام') }]} /></Field>
        <Field label={L('Lignes par page', 'أسطر لكل صفحة')}><Select value={values.pageSize} onChange={(e) => set('pageSize', e.target.value)} options={['10', '15', '25', '50'].map((x) => ({ value: x, label: x }))} /></Field>
        <Field label={L('Seuil conteneur plein (%)', 'عتبة الحاوية الممتلئة (%)')} error={errors.fillAlertThreshold}><Input type="number" value={values.fillAlertThreshold} onChange={(e) => set('fillAlertThreshold', e.target.value)} invalid={!!errors.fillAlertThreshold} /></Field>
        <Field label={L('Alerte maintenance (jours avant)', 'تنبيه الصيانة (أيام قبل)')} error={errors.maintenanceAlertDays}><Input type="number" value={values.maintenanceAlertDays} onChange={(e) => set('maintenanceAlertDays', e.target.value)} invalid={!!errors.maintenanceAlertDays} /></Field>
        <div />
        <Field label={L('Début de journée', 'بداية اليوم')}><Input type="time" value={values.workdayStart} onChange={(e) => set('workdayStart', e.target.value)} /></Field>
        <Field label={L('Fin de journée', 'نهاية اليوم')} error={errors.workdayEnd}><Input type="time" value={values.workdayEnd} onChange={(e) => set('workdayEnd', e.target.value)} invalid={!!errors.workdayEnd} /></Field>
      </FormGrid>
      <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
        <Button variant="outline" onClick={() => reset(pick())}>{L('Annuler', 'إلغاء')}</Button>
        <Button icon={Save} onClick={() => submit((v) => { updateSettings({ dateFormat: v.dateFormat, weightUnit: v.weightUnit, pageSize: Number(v.pageSize), fillAlertThreshold: Number(v.fillAlertThreshold), maintenanceAlertDays: Number(v.maintenanceAlertDays), workdayStart: v.workdayStart, workdayEnd: v.workdayEnd }); toast('success', L('Configuration enregistrée', 'تم حفظ الإعدادات'), L('Appliquée à tous les modules.', 'مطبقة على كل الوحدات.')); })}>{L('Enregistrer', 'حفظ')}</Button>
      </div>
    </Card>
  );
}

function DemoInfo() {
  const { L, tl } = useI18n();
  const { state, resetDemo, lastSaved } = useData();
  const { confirm, toast } = useFeedback();
  const me = state.users.find((u) => u.id === DEMO_USER_ID) ?? state.users[0];
  const size = (localStorage.getItem('dzwm-demo-data')?.length ?? 0) * 2;
  const counts: [string, number][] = [
    [L('Zones', 'المناطق'), state.zones.length], [L('Véhicules', 'المركبات'), state.vehicles.length], [L('Employés', 'الموظفون'), state.employees.length], [L('Équipes', 'الفرق'), state.teams.length],
    [L('Conteneurs', 'الحاويات'), state.containers.length], [L('Opérations', 'العمليات'), state.operations.length], [L('Pesées', 'الأوزان'), state.wasteRecords.length], [L('Réclamations', 'الشكاوى'), state.complaints.length],
    [L('Dépenses', 'المصاريف'), state.expenses.length], [L('Factures', 'الفواتير'), state.invoices.length], [L('Utilisateurs', 'المستخدمون'), state.users.length], [L('Journal d’activité', 'سجل النشاط'), state.activities.length],
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card>
        <CardHeader title={L('Compte de démonstration', 'حساب العرض')} />
        {me && (
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-3"><span className="inline-flex size-11 items-center justify-center rounded-full bg-forest-700 text-white"><UserIcon className="size-5" /></span><div><p className="font-semibold">{me.fullName}</p><p className="text-xs text-slate-500" dir="ltr">{me.email}</p></div></div>
            <div className="flex justify-between"><span className="text-slate-500">{L('Rôle', 'الدور')}</span><Badge tone="green">{tl(ROLE[me.role])}</Badge></div>
            <div className="flex justify-between"><span className="text-slate-500">{L('Mot de passe', 'كلمة المرور')}</span><span className="font-mono text-xs">{L('aucun (démo locale)', 'لا يوجد (عرض محلي)')}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{L('Données générées le', 'تاريخ التوليد')}</span><span className="text-xs">{fmtDateTime(state.seededAt)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{L('Dernière sauvegarde', 'آخر حفظ')}</span><span className="text-xs">{lastSaved ? fmtDateTime(lastSaved) : '—'}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{L('Stockage local utilisé', 'التخزين المحلي')}</span><span className="text-xs">{fmtNumber(size / 1024)} Ko</span></div>
          </div>
        )}
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader title={L('Données de démonstration', 'بيانات العرض')} subtitle={L('Toutes les données (noms, plaques, téléphones, entreprises) sont fictives. Les lieux sont des communes algériennes réelles.', 'كل البيانات وهمية. الأماكن بلديات جزائرية حقيقية.')} />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {counts.map(([k, v]) => <div key={k} className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">{k}</p><p className="text-lg font-semibold">{fmtNumber(v)}</p></div>)}
        </div>
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <p className="flex items-center gap-1.5 font-semibold"><Info className="size-4" />{L('Démo interactive — aucun serveur', 'عرض تفاعلي — بدون خادم')}</p>
          <p className="mt-1">{L('Chaque action (création, modification, suppression, changement de statut) est enregistrée dans le LocalStorage de ce navigateur. Les positions de véhicules sont simulées : aucune donnée GPS réelle.', 'كل إجراء يحفظ في التخزين المحلي للمتصفح. مواقع المركبات محاكاة.')}</p>
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="outline" icon={Download} onClick={() => { downloadBlob(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }), `dz-waste-demo-${new Date().toISOString().slice(0, 10)}.json`); toast('success', L('Sauvegarde JSON téléchargée', 'تم تنزيل النسخة')); }}>{L('Exporter les données (JSON)', 'تصدير البيانات (JSON)')}</Button>
          <Button variant="danger" icon={RotateCcw} onClick={async () => { if (await confirm({ title: L('Réinitialiser la démo ?', 'إعادة تعيين العرض؟'), message: L('Toutes vos modifications seront perdues et les données de démonstration d’origine seront restaurées.', 'ستفقد كل التعديلات وتستعاد البيانات الأصلية.'), danger: true, confirmLabel: L('Réinitialiser', 'إعادة تعيين') })) { resetDemo(); toast('success', L('Démo réinitialisée', 'تمت إعادة التعيين'), L('Données d’origine restaurées.', 'تمت استعادة البيانات الأصلية.')); } }}>{L('Réinitialiser les données', 'إعادة تعيين البيانات')}</Button>
        </div>
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  const { L } = useI18n();
  const [tab, setTab] = useState<Tab>('org');
  return (
    <>
      <PageHeader icon={SettingsIcon} title={L('Paramètres', 'الإعدادات')} subtitle={L('Profil, apparence, langue, notifications et configuration de la plateforme', 'الملف، المظهر، اللغة، الإشعارات وإعدادات المنصة')} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'org', label: L('Organisation', 'المؤسسة'), icon: Building2 },
        { key: 'appearance', label: L('Langue & apparence', 'اللغة والمظهر'), icon: Palette },
        { key: 'notifications', label: L('Notifications', 'الإشعارات'), icon: Bell },
        { key: 'general', label: L('Configuration', 'الإعدادات'), icon: SlidersHorizontal },
        { key: 'demo', label: L('Compte démo', 'حساب العرض'), icon: Database },
      ]} />
      {tab === 'org' && <OrgProfile />}
      {tab === 'appearance' && <Appearance />}
      {tab === 'notifications' && <Notifications />}
      {tab === 'general' && <General />}
      {tab === 'demo' && <DemoInfo />}
      <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-slate-400"><Globe className="size-3.5" />DZ Waste Manager — {L('version de démonstration', 'نسخة العرض')} 1.0</p>
    </>
  );
}
