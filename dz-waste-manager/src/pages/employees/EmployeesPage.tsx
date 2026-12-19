import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarCheck, Download, Eye, Pencil, Plus, Trash2, UserRound, Users, UserCheck, Plane } from 'lucide-react';
import { Avatar, Badge, Button, DataTable, FilterSelect, IconButton, KpiCard, PageHeader, SearchBar, StatusBadge, Toolbar, useFeedback, type Column } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { enumOptions, useOptions } from '../../lib/options';
import { ATTENDANCE, EMPLOYEE_STATUS, POSITION, SHIFT, WILAYAS } from '../../data/constants';
import { fmtDZD, fmtNumber, fullName, todayYmd } from '../../lib/format';
import { exportCsv } from '../../lib/csv';
import type { AttendanceStatus, Employee } from '../../types';
import { EmployeeForm } from './EmployeeForm';

export default function EmployeesPage() {
  const { L, tl } = useI18n();
  const { state, mutate, log } = useData();
  const lk = useLookups();
  const opts = useOptions();
  const navigate = useNavigate();
  const { confirm, toast } = useFeedback();
  const [q, setQ] = useState('');
  const [position, setPosition] = useState('');
  const [team, setTeam] = useState('');
  const [wilaya, setWilaya] = useState('');
  const [status, setStatus] = useState('');
  const [form, setForm] = useState(false);
  const [editing, setEditing] = useState<Employee | undefined>();
  const today = todayYmd();

  const rows = state.employees.filter(
    (e) => (!position || e.position === position) && (!team || e.teamId === team) && (!wilaya || e.wilaya === wilaya) && (!status || e.status === status) && (!q || `${fullName(e)} ${e.matricule} ${e.phone}`.toLowerCase().includes(q.toLowerCase())),
  );
  const todayStatus = (e: Employee) => e.attendance.find((a) => a.date === today)?.status;

  const mark = (e: Employee, s: AttendanceStatus) => {
    mutate((st) => ({ ...st, employees: st.employees.map((x) => (x.id === e.id ? { ...x, attendance: [...x.attendance.filter((a) => a.date !== today), { date: today, status: s }] } : x)) }));
    toast('success', L('Pointage enregistré', 'تم تسجيل الحضور'), `${fullName(e)} — ${tl(ATTENDANCE[s])}`);
  };

  const del = async (e: Employee) => {
    if (await confirm({ title: L('Supprimer cet employé ?', 'حذف هذا الموظف؟'), message: `${fullName(e)} (${e.matricule})`, danger: true, confirmLabel: L('Supprimer', 'حذف') })) {
      mutate((s) => ({
        ...s,
        employees: s.employees.filter((x) => x.id !== e.id),
        teams: s.teams.map((t) => ({ ...t, memberIds: t.memberIds.filter((m) => m !== e.id), supervisorId: t.supervisorId === e.id ? undefined : t.supervisorId })),
        vehicles: s.vehicles.map((v) => (v.driverId === e.id ? { ...v, driverId: undefined } : v)),
      }));
      log({ module: 'employees', action: 'delete', label: `Employé ${fullName(e)} supprimé` });
      toast('success', L('Employé supprimé', 'تم حذف الموظف'));
    }
  };

  const columns: Column<Employee>[] = [
    { key: 'name', header: L('Employé', 'الموظف'), sortValue: (e) => e.lastName, render: (e) => <div className="flex items-center gap-3"><Avatar name={fullName(e)} size="sm" /><div><p className="font-medium text-slate-900">{fullName(e)}</p><p className="text-xs text-slate-500">{e.matricule}</p></div></div> },
    { key: 'pos', header: L('Poste', 'المنصب'), sortValue: (e) => e.position, render: (e) => tl(POSITION[e.position]) },
    { key: 'team', header: L('Équipe', 'الفرقة'), hideOnMobile: true, render: (e) => { const t = lk.teams.get(e.teamId ?? ''); return t ? <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: t.color }} />{t.name}</span> : <span className="text-slate-400">—</span>; } },
    { key: 'phone', header: L('Téléphone', 'الهاتف'), hideOnMobile: true, render: (e) => <span dir="ltr" className="tabular-nums">{e.phone}</span> },
    { key: 'shift', header: L('Horaire', 'الفترة'), hideOnMobile: true, render: (e) => <span className="text-xs">{tl(SHIFT[e.shift])}</span> },
    { key: 'att', header: L('Pointage du jour', 'حضور اليوم'), render: (e) => { const s = todayStatus(e); return <div className="flex items-center gap-1" onClick={(ev) => ev.stopPropagation()}>{s ? <StatusBadge map={ATTENDANCE} value={s} /> : <Badge>{L('Non pointé', 'غير مسجل')}</Badge>}<select value="" onChange={(ev) => ev.target.value && mark(e, ev.target.value as AttendanceStatus)} className="rounded border border-slate-200 bg-white px-1 py-0.5 text-[11px] text-slate-500"><option value="">{L('Pointer', 'تسجيل')}</option>{enumOptions(ATTENDANCE, tl).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>; } },
    { key: 'status', header: L('Statut', 'الحالة'), sortValue: (e) => e.status, render: (e) => <StatusBadge map={EMPLOYEE_STATUS} value={e.status} /> },
    { key: 'a', header: '', render: (e) => <div className="flex justify-end" onClick={(ev) => ev.stopPropagation()}><IconButton icon={Eye} label={L('Profil', 'الملف')} onClick={() => navigate(`/employees/${e.id}`)} /><IconButton icon={Pencil} label={L('Modifier', 'تعديل')} onClick={() => { setEditing(e); setForm(true); }} /><IconButton icon={Trash2} label={L('Supprimer', 'حذف')} className="hover:!bg-red-50 hover:!text-red-600" onClick={() => del(e)} /></div> },
  ];

  const present = state.employees.filter((e) => ['present', 'late'].includes(todayStatus(e) ?? '')).length;

  return (
    <>
      <PageHeader
        icon={UserRound}
        title={L('Gestion du personnel', 'تسيير المستخدمين')}
        subtitle={L('Annuaire, affectations, horaires et pointage', 'الدليل، التخصيص، الأوقات والحضور')}
        actions={
          <>
            <Button variant="outline" icon={Download} onClick={() => { exportCsv('personnel', rows, [{ header: 'Matricule', value: (e) => e.matricule }, { header: 'Nom', value: (e) => e.lastName }, { header: 'Prénom', value: (e) => e.firstName }, { header: 'Poste', value: (e) => POSITION[e.position].fr }, { header: 'Équipe', value: (e) => lk.teams.get(e.teamId ?? '')?.name }, { header: 'Téléphone', value: (e) => e.phone }, { header: 'Wilaya', value: (e) => e.wilaya }, { header: 'Embauche', value: (e) => e.hireDate }, { header: 'Salaire DZD', value: (e) => e.salary }, { header: 'Statut', value: (e) => EMPLOYEE_STATUS[e.status].fr }]); toast('success', L('Export CSV généré', 'تم التصدير')); }}>CSV</Button>
            <Button icon={Plus} onClick={() => { setEditing(undefined); setForm(true); }}>{L('Ajouter un employé', 'إضافة موظف')}</Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label={L('Effectif', 'التعداد')} value={fmtNumber(state.employees.length)} icon={Users} />
        <KpiCard label={L('Présents aujourd’hui', 'الحاضرون اليوم')} value={`${present}`} icon={UserCheck} accent="teal" hint={L(`sur ${state.employees.filter((e) => e.status === 'active').length} actifs`, `من ${state.employees.filter((e) => e.status === 'active').length} نشط`)} />
        <KpiCard label={L('En congé', 'في عطلة')} value={fmtNumber(state.employees.filter((e) => e.status === 'on_leave').length)} icon={Plane} accent="amber" />
        <KpiCard label={L('Masse salariale / mois', 'كتلة الأجور / شهر')} value={fmtDZD(state.employees.reduce((s, e) => s + e.salary, 0))} icon={CalendarCheck} accent="violet" />
      </div>
      <Toolbar>
        <SearchBar value={q} onChange={setQ} placeholder={L('Nom, matricule, téléphone…', 'الاسم، الرقم، الهاتف…')} />
        <FilterSelect value={position} onChange={setPosition} allLabel={L('Tous postes', 'كل المناصب')} options={enumOptions(POSITION, tl)} />
        <FilterSelect value={team} onChange={setTeam} allLabel={L('Toutes équipes', 'كل الفرق')} options={opts.teams} />
        <FilterSelect value={wilaya} onChange={setWilaya} allLabel={L('Toutes wilayas', 'كل الولايات')} options={WILAYAS.map((w) => ({ value: w.name, label: L(w.name, w.ar) }))} />
        <FilterSelect value={status} onChange={setStatus} allLabel={L('Tous statuts', 'كل الحالات')} options={enumOptions(EMPLOYEE_STATUS, tl)} />
      </Toolbar>
      <DataTable rows={rows} columns={columns} rowKey={(e) => e.id} onRowClick={(e) => navigate(`/employees/${e.id}`)} initialSort={{ key: 'name', dir: 'asc' }} />
      <EmployeeForm open={form} onClose={() => setForm(false)} employee={editing} onCreated={(e) => navigate(`/employees/${e.id}`)} />
    </>
  );
}
