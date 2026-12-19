import { useEffect, useState } from 'react';
import { Building2, Download, KeyRound, Pencil, Plus, ShieldCheck, Trash2, UserCog, Users as UsersIcon, Mail, Phone, RotateCcw } from 'lucide-react';
import { Avatar, Badge, Button, Card, CardHeader, DataTable, Field, FilterSelect, FormGrid, IconButton, Input, KpiCard, Modal, PageHeader, SearchBar, Select, StatusBadge, Tabs, Toolbar, useFeedback, useForm, type Column } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import { newId, useData, useLookups } from '../../store/DataStore';
import { enumOptions, useOptions } from '../../lib/options';
import { ORG_TYPE, PERMISSION_LEVEL, PERMISSION_MODULES, PLAN, ROLE, WILAYAS } from '../../data/constants';
import { fmtDateTime, fmtRelative } from '../../lib/format';
import { exportCsv } from '../../lib/csv';
import { DEMO_USER_ID, generateDemoData } from '../../data/seed';
import type { Organization, PermissionLevel, Role, User, Wilaya } from '../../types';

function UserForm({ open, onClose, user }: { open: boolean; onClose: () => void; user?: User }) {
  const { L, tl } = useI18n();
  const { state, create, update, log } = useData();
  const { toast } = useFeedback();
  const opts = useOptions();
  interface V { fullName: string; email: string; phone: string; role: Role; organizationId: string; active: boolean }
  const init = (): V => ({ fullName: user?.fullName ?? '', email: user?.email ?? '', phone: user?.phone ?? '', role: user?.role ?? 'supervisor', organizationId: user?.organizationId ?? state.organizations[0]?.id ?? '', active: user?.active ?? true });
  const { values, set, errors, submit, reset } = useForm<V>(init(), (v) => ({
    fullName: v.fullName.trim().length < 3 ? L('Nom requis', 'الاسم مطلوب') : undefined,
    email: !/^\S+@\S+\.\S+$/.test(v.email) ? L('E-mail invalide', 'بريد غير صالح') : state.users.some((u) => u.email.toLowerCase() === v.email.toLowerCase() && u.id !== user?.id) ? L('E-mail déjà utilisé', 'البريد مستعمل') : undefined,
    organizationId: !v.organizationId ? L('Organisation requise', 'المؤسسة مطلوبة') : undefined,
  }));
  useEffect(() => {
    if (open) reset(init());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user?.id]);
  return (
    <Modal open={open} onClose={onClose} title={user ? L('Modifier l’utilisateur', 'تعديل المستخدم') : L('Créer un utilisateur', 'إنشاء مستخدم')} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={() => submit((v) => {
      const data = { fullName: v.fullName.trim(), email: v.email.trim().toLowerCase(), phone: v.phone.trim(), role: v.role, organizationId: v.organizationId, active: v.active };
      if (user) update('users', user.id, data);
      else {
        create('users', { id: newId('usr'), ...data, createdAt: new Date().toISOString() });
        log({ module: 'users', action: 'create', label: `Utilisateur ${data.fullName} créé (${ROLE[data.role].fr})` });
      }
      toast('success', user ? L('Utilisateur modifié', 'تم تعديل المستخدم') : L('Utilisateur créé', 'تم إنشاء المستخدم'), user ? data.fullName : L('Invitation simulée envoyée par e-mail', 'تم إرسال دعوة (محاكاة)'));
      onClose();
    })}>{L('Enregistrer', 'حفظ')}</Button></>}>
      <FormGrid>
        <Field label={L('Nom complet', 'الاسم الكامل')} required error={errors.fullName} className="sm:col-span-2"><Input value={values.fullName} onChange={(e) => set('fullName', e.target.value)} invalid={!!errors.fullName} /></Field>
        <Field label="E-mail" required error={errors.email}><Input type="email" value={values.email} onChange={(e) => set('email', e.target.value)} invalid={!!errors.email} dir="ltr" /></Field>
        <Field label={L('Téléphone', 'الهاتف')}><Input value={values.phone} onChange={(e) => set('phone', e.target.value)} dir="ltr" /></Field>
        <Field label={L('Rôle', 'الدور')} required><Select value={values.role} onChange={(e) => set('role', e.target.value as Role)} options={enumOptions(ROLE, tl)} /></Field>
        <Field label={L('Organisation', 'المؤسسة')} required error={errors.organizationId}><Select value={values.organizationId} onChange={(e) => set('organizationId', e.target.value)} options={opts.organizations} /></Field>
        <Field label={L('Statut du compte', 'حالة الحساب')}><Select value={values.active ? '1' : '0'} onChange={(e) => set('active', e.target.value === '1')} options={[{ value: '1', label: L('Actif', 'نشط') }, { value: '0', label: L('Désactivé', 'معطل') }]} /></Field>
      </FormGrid>
      <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">{L('Démo : aucun mot de passe ni e-mail réel n’est créé. L’authentification sera branchée sur le backend en production.', 'عرض: لا يتم إنشاء كلمة مرور أو بريد حقيقي.')}</p>
    </Modal>
  );
}

function OrgForm({ open, onClose, org }: { open: boolean; onClose: () => void; org?: Organization }) {
  const { L, tl } = useI18n();
  const { create, update } = useData();
  const { toast } = useFeedback();
  interface V { name: string; type: Organization['type']; wilaya: Wilaya; address: string; phone: string; email: string; nif: string; usersLimit: string; plan: Organization['plan']; active: boolean }
  const init = (): V => ({ name: org?.name ?? '', type: org?.type ?? 'municipality', wilaya: org?.wilaya ?? 'Alger', address: org?.address ?? '', phone: org?.phone ?? '', email: org?.email ?? '', nif: org?.nif ?? '', usersLimit: String(org?.usersLimit ?? 20), plan: org?.plan ?? 'professional', active: org?.active ?? true });
  const { values, set, errors, submit, reset } = useForm<V>(init(), (v) => ({
    name: v.name.trim().length < 3 ? L('Nom requis', 'الاسم مطلوب') : undefined,
    email: v.email && !/^\S+@\S+\.\S+$/.test(v.email) ? L('E-mail invalide', 'بريد غير صالح') : undefined,
  }));
  useEffect(() => {
    if (open) reset(init());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, org?.id]);
  return (
    <Modal open={open} onClose={onClose} size="lg" title={org ? L('Modifier l’organisation', 'تعديل المؤسسة') : L('Nouvelle organisation', 'مؤسسة جديدة')} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={() => submit((v) => {
      const data = { name: v.name.trim(), type: v.type, wilaya: v.wilaya, address: v.address.trim(), phone: v.phone.trim(), email: v.email.trim(), nif: v.nif.trim() || undefined, usersLimit: Number(v.usersLimit) || 10, plan: v.plan, active: v.active };
      if (org) update('organizations', org.id, data);
      else create('organizations', { id: newId('org'), ...data });
      toast('success', org ? L('Organisation modifiée', 'تم التعديل') : L('Organisation créée', 'تم إنشاء المؤسسة'), data.name);
      onClose();
    })}>{L('Enregistrer', 'حفظ')}</Button></>}>
      <FormGrid cols={3}>
        <Field label={L('Raison sociale', 'التسمية')} required error={errors.name} className="sm:col-span-2"><Input value={values.name} onChange={(e) => set('name', e.target.value)} invalid={!!errors.name} /></Field>
        <Field label={L('Type', 'النوع')}><Select value={values.type} onChange={(e) => set('type', e.target.value as Organization['type'])} options={enumOptions(ORG_TYPE, tl)} /></Field>
        <Field label="Wilaya"><Select value={values.wilaya} onChange={(e) => set('wilaya', e.target.value as Wilaya)} options={WILAYAS.map((w) => ({ value: w.name, label: L(w.name, w.ar) }))} /></Field>
        <Field label={L('Adresse', 'العنوان')} className="sm:col-span-2"><Input value={values.address} onChange={(e) => set('address', e.target.value)} /></Field>
        <Field label={L('Téléphone', 'الهاتف')}><Input value={values.phone} onChange={(e) => set('phone', e.target.value)} dir="ltr" /></Field>
        <Field label="E-mail" error={errors.email}><Input value={values.email} onChange={(e) => set('email', e.target.value)} dir="ltr" /></Field>
        <Field label="NIF"><Input value={values.nif} onChange={(e) => set('nif', e.target.value)} dir="ltr" /></Field>
        <Field label={L('Offre', 'الباقة')}><Select value={values.plan} onChange={(e) => set('plan', e.target.value as Organization['plan'])} options={enumOptions(PLAN, tl)} /></Field>
        <Field label={L('Utilisateurs max.', 'الحد الأقصى للمستخدمين')}><Input type="number" value={values.usersLimit} onChange={(e) => set('usersLimit', e.target.value)} /></Field>
        <Field label={L('Statut', 'الحالة')}><Select value={values.active ? '1' : '0'} onChange={(e) => set('active', e.target.value === '1')} options={[{ value: '1', label: L('Active', 'نشطة') }, { value: '0', label: L('Suspendue', 'معلقة') }]} /></Field>
      </FormGrid>
    </Modal>
  );
}

const LEVELS: PermissionLevel[] = ['none', 'read', 'write', 'admin'];
const levelStyle: Record<PermissionLevel, string> = { none: 'bg-slate-100 text-slate-400', read: 'bg-sky-100 text-sky-800', write: 'bg-amber-100 text-amber-900', admin: 'bg-forest-700 text-white' };

export default function UsersPage() {
  const { L, tl } = useI18n();
  const { state, remove, update, mutate } = useData();
  const lk = useLookups();
  const opts = useOptions();
  const { confirm, toast } = useFeedback();
  const [tab, setTab] = useState<'users' | 'roles' | 'orgs'>('users');
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [org, setOrg] = useState('');
  const [userForm, setUserForm] = useState(false);
  const [editingUser, setEditingUser] = useState<User | undefined>();
  const [orgForm, setOrgForm] = useState(false);
  const [editingOrg, setEditingOrg] = useState<Organization | undefined>();

  const rows = state.users.filter((u) => (!role || u.role === role) && (!org || u.organizationId === org) && (!q || `${u.fullName} ${u.email}`.toLowerCase().includes(q.toLowerCase())));
  const cycle = (r: Role, m: string) => {
    if (r === 'super_admin') return toast('info', L('Rôle protégé', 'دور محمي'), L('Les droits du Super Admin ne sont pas modifiables.', 'لا يمكن تعديل صلاحيات المدير العام.'));
    mutate((s) => {
      const cur = s.permissions[r][m] ?? 'none';
      const next = LEVELS[(LEVELS.indexOf(cur) + 1) % LEVELS.length];
      return { ...s, permissions: { ...s.permissions, [r]: { ...s.permissions[r], [m]: next } } };
    });
  };

  const columns: Column<User>[] = [
    { key: 'name', header: L('Utilisateur', 'المستخدم'), sortValue: (u) => u.fullName, render: (u) => <div className="flex items-center gap-3"><Avatar name={u.fullName} size="sm" /><div><p className="font-medium">{u.fullName}{u.id === DEMO_USER_ID && <Badge tone="amber" className="ms-2">{L('Vous', 'أنت')}</Badge>}</p><p className="text-xs text-slate-500" dir="ltr">{u.email}</p></div></div> },
    { key: 'role', header: L('Rôle', 'الدور'), sortValue: (u) => u.role, render: (u) => <StatusBadge map={ROLE} value={u.role} dot={false} /> },
    { key: 'org', header: L('Organisation', 'المؤسسة'), hideOnMobile: true, render: (u) => <span className="text-xs">{lk.organizations.get(u.organizationId)?.name}</span> },
    { key: 'last', header: L('Dernière connexion', 'آخر دخول'), hideOnMobile: true, sortValue: (u) => u.lastLogin ?? '', render: (u) => <span className="text-xs text-slate-500" title={fmtDateTime(u.lastLogin)}>{u.lastLogin ? fmtRelative(u.lastLogin) : L('Jamais', 'أبدا')}</span> },
    { key: 'status', header: L('Statut', 'الحالة'), render: (u) => <button onClick={() => { if (u.id === DEMO_USER_ID) return toast('warning', L('Action impossible', 'إجراء غير ممكن'), L('Vous ne pouvez pas désactiver votre propre compte.', 'لا يمكنك تعطيل حسابك.')); update('users', u.id, { active: !u.active }); toast('success', u.active ? L('Compte désactivé', 'تم تعطيل الحساب') : L('Compte activé', 'تم تفعيل الحساب'), u.fullName); }}><Badge tone={u.active ? 'green' : 'gray'} dot>{u.active ? L('Actif', 'نشط') : L('Désactivé', 'معطل')}</Badge></button> },
    {
      key: 'a',
      header: '',
      render: (u) => (
        <div className="flex justify-end">
          <IconButton icon={KeyRound} label={L('Réinitialiser le mot de passe', 'إعادة تعيين كلمة المرور')} onClick={() => toast('info', L('Lien de réinitialisation simulé', 'رابط محاكى'), u.email)} />
          <IconButton icon={Pencil} label={L('Modifier', 'تعديل')} onClick={() => { setEditingUser(u); setUserForm(true); }} />
          <IconButton icon={Trash2} label={L('Supprimer', 'حذف')} className="hover:!bg-red-50 hover:!text-red-600" onClick={async () => { if (u.id === DEMO_USER_ID) return toast('warning', L('Action impossible', 'إجراء غير ممكن'), L('Compte de démonstration principal', 'حساب العرض الرئيسي')); if (await confirm({ title: L('Supprimer l’utilisateur ?', 'حذف المستخدم؟'), message: u.fullName, danger: true, confirmLabel: L('Supprimer', 'حذف') })) { remove('users', u.id); toast('success', L('Utilisateur supprimé', 'تم الحذف')); } }} />
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        icon={ShieldCheck}
        title={L('Utilisateurs & permissions', 'المستخدمون والصلاحيات')}
        subtitle={L('Comptes, rôles, matrice des droits et organisations clientes', 'الحسابات، الأدوار، مصفوفة الصلاحيات والمؤسسات')}
        actions={
          tab === 'users' ? (
            <>
              <Button variant="outline" icon={Download} onClick={() => { exportCsv('utilisateurs', rows, [{ header: 'Nom', value: (u) => u.fullName }, { header: 'E-mail', value: (u) => u.email }, { header: 'Téléphone', value: (u) => u.phone }, { header: 'Rôle', value: (u) => ROLE[u.role].fr }, { header: 'Organisation', value: (u) => lk.organizations.get(u.organizationId)?.name }, { header: 'Actif', value: (u) => (u.active ? 'Oui' : 'Non') }]); toast('success', L('Export CSV généré', 'تم التصدير')); }}>CSV</Button>
              <Button icon={Plus} onClick={() => { setEditingUser(undefined); setUserForm(true); }}>{L('Créer un utilisateur', 'إنشاء مستخدم')}</Button>
            </>
          ) : tab === 'orgs' ? (
            <Button icon={Plus} onClick={() => { setEditingOrg(undefined); setOrgForm(true); }}>{L('Nouvelle organisation', 'مؤسسة جديدة')}</Button>
          ) : (
            <Button variant="outline" icon={RotateCcw} onClick={() => { mutate((s) => ({ ...s, permissions: generateDemoData().permissions })); toast('success', L('Permissions par défaut restaurées', 'تمت استعادة الصلاحيات الافتراضية')); }}>{L('Valeurs par défaut', 'القيم الافتراضية')}</Button>
          )
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label={L('Utilisateurs', 'المستخدمون')} value={String(state.users.length)} icon={UsersIcon} />
        <KpiCard label={L('Comptes actifs', 'الحسابات النشطة')} value={String(state.users.filter((u) => u.active).length)} icon={UserCog} accent="teal" />
        <KpiCard label={L('Rôles', 'الأدوار')} value={String(Object.keys(ROLE).length)} icon={ShieldCheck} accent="violet" />
        <KpiCard label={L('Organisations', 'المؤسسات')} value={String(state.organizations.length)} icon={Building2} accent="blue" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'users', label: L('Annuaire des utilisateurs', 'دليل المستخدمين'), icon: UsersIcon, count: state.users.length }, { key: 'roles', label: L('Rôles & permissions', 'الأدوار والصلاحيات'), icon: ShieldCheck }, { key: 'orgs', label: L('Organisations', 'المؤسسات'), icon: Building2, count: state.organizations.length }]} />
      {tab === 'users' && (
        <>
          <Toolbar>
            <SearchBar value={q} onChange={setQ} />
            <FilterSelect value={role} onChange={setRole} allLabel={L('Tous rôles', 'كل الأدوار')} options={enumOptions(ROLE, tl)} />
            <FilterSelect value={org} onChange={setOrg} allLabel={L('Toutes organisations', 'كل المؤسسات')} options={opts.organizations} />
          </Toolbar>
          <DataTable rows={rows} columns={columns} rowKey={(u) => u.id} initialSort={{ key: 'name', dir: 'asc' }} />
        </>
      )}
      {tab === 'roles' && (
        <Card padded={false}>
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4 text-xs">
            <span className="text-slate-500">{L('Cliquez sur une cellule pour changer le niveau d’accès :', 'انقر على خلية لتغيير مستوى الوصول:')}</span>
            {LEVELS.map((l) => <span key={l} className={`rounded px-2 py-0.5 font-semibold ${levelStyle[l]}`}>{tl(PERMISSION_LEVEL[l])}</span>)}
          </div>
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50">
                  <th className="sticky start-0 z-10 bg-slate-50 px-4 py-3 text-start font-semibold text-slate-600">{L('Module', 'الوحدة')}</th>
                  {(Object.keys(ROLE) as Role[]).map((r) => <th key={r} className="px-2 py-3 text-center font-semibold whitespace-nowrap text-slate-600">{tl(ROLE[r])}<p className="font-normal text-slate-400">{state.users.filter((u) => u.role === r).length} {L('util.', 'مستخدم')}</p></th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {PERMISSION_MODULES.map((m) => (
                  <tr key={m.key} className="hover:bg-slate-50/50">
                    <td className="sticky start-0 bg-white px-4 py-2 font-medium whitespace-nowrap">{tl(m)}</td>
                    {(Object.keys(ROLE) as Role[]).map((r) => {
                      const lvl = state.permissions[r]?.[m.key] ?? 'none';
                      return (
                        <td key={r} className="px-2 py-1.5 text-center">
                          <button onClick={() => cycle(r, m.key)} className={`w-full min-w-16 rounded px-1.5 py-1 font-semibold transition hover:ring-2 hover:ring-forest-400 ${levelStyle[lvl]}`}>{tl(PERMISSION_LEVEL[lvl])}</button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {tab === 'orgs' && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {state.organizations.map((o) => {
            const users = state.users.filter((u) => u.organizationId === o.id).length;
            return (
              <Card key={o.id}>
                <div className="flex items-start justify-between gap-2">
                  <span className="inline-flex size-10 items-center justify-center rounded-lg bg-forest-50 text-forest-700"><Building2 className="size-5" /></span>
                  <div className="flex">
                    <IconButton icon={Pencil} label={L('Modifier', 'تعديل')} onClick={() => { setEditingOrg(o); setOrgForm(true); }} />
                    <IconButton icon={Trash2} label={L('Supprimer', 'حذف')} className="hover:!bg-red-50 hover:!text-red-600" onClick={async () => { if (users > 0) return toast('error', L('Suppression impossible', 'تعذر الحذف'), L('Des utilisateurs sont rattachés à cette organisation.', 'يوجد مستخدمون مرتبطون بهذه المؤسسة.')); if (await confirm({ title: L('Supprimer l’organisation ?', 'حذف المؤسسة؟'), message: o.name, danger: true })) { remove('organizations', o.id); toast('success', L('Organisation supprimée', 'تم الحذف')); } }} />
                  </div>
                </div>
                <h3 className="mt-3 font-semibold">{o.name}</h3>
                <p className="text-xs text-slate-500">{tl(ORG_TYPE[o.type])} · {o.wilaya}</p>
                <div className="mt-3 space-y-1 text-xs text-slate-600"><p className="flex items-center gap-1.5"><Mail className="size-3.5" />{o.email}</p><p className="flex items-center gap-1.5"><Phone className="size-3.5" /><span dir="ltr">{o.phone}</span></p></div>
                <div className="mt-3 flex flex-wrap items-center gap-2"><StatusBadge map={PLAN} value={o.plan} dot={false} /><Badge tone={o.active ? 'green' : 'red'} dot>{o.active ? L('Active', 'نشطة') : L('Suspendue', 'معلقة')}</Badge></div>
                <div className="mt-3"><div className="mb-1 flex justify-between text-xs"><span className="text-slate-500">{L('Licences utilisées', 'التراخيص المستعملة')}</span><b>{users} / {o.usersLimit}</b></div><div className="h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-forest-600" style={{ width: `${Math.min(100, (users / o.usersLimit) * 100)}%` }} /></div></div>
              </Card>
            );
          })}
        </div>
      )}
      <UserForm open={userForm} onClose={() => setUserForm(false)} user={editingUser} />
      <OrgForm open={orgForm} onClose={() => setOrgForm(false)} org={editingOrg} />
      {tab === 'roles' && <Card className="mt-4"><CardHeader title={L('Description des rôles', 'وصف الأدوار')} /><div className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">{(Object.keys(ROLE) as Role[]).map((r) => <div key={r} className="rounded-lg border border-slate-200 p-3"><StatusBadge map={ROLE} value={r} dot={false} /><p className="mt-1.5 text-slate-600">{({ super_admin: L('Accès complet à la plateforme et à toutes les organisations.', 'وصول كامل للمنصة.'), municipality_admin: L('Administre le service propreté de la commune.', 'يدير مصلحة النظافة بالبلدية.'), company_manager: L('Pilote l’entreprise de collecte : finances, utilisateurs.', 'يسير مؤسسة الجمع.'), operations_manager: L('Planifie et suit les opérations de collecte.', 'يخطط ويتابع العمليات.'), fleet_manager: L('Gère les véhicules, carburant et maintenance.', 'يسير المركبات والصيانة.'), supervisor: L('Encadre une équipe sur le terrain.', 'يؤطر فرقة ميدانية.'), driver: L('Consulte ses tournées, scanne les conteneurs.', 'يطلع على جولاته ويمسح الحاويات.'), worker: L('Agent de collecte : scan QR et signalements.', 'عون جمع: مسح QR والبلاغات.'), recycling_manager: L('Gère réception, tri et stocks des matières.', 'يسير الاستلام والفرز والمخزون.') } as Record<Role, string>)[r]}</p></div>)}</div></Card>}
    </>
  );
}
