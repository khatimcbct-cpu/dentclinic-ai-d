import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Briefcase, Calendar, Clock, Mail, MapPin, Pencil, Phone, Truck, Users, Wallet, IdCard, Activity } from 'lucide-react';
import { Avatar, Button, Card, CardHeader, DetailGrid, DetailItem, EmptyState, PageHeader, StatusBadge, useFeedback, StatPill } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { ATTENDANCE, DAYS, EMPLOYEE_STATUS, OPERATION_STATUS, POSITION, SHIFT } from '../../data/constants';
import { fmtDate, fmtDZD, fmtRelative, fullName, todayYmd } from '../../lib/format';
import type { AttendanceStatus } from '../../types';
import { EmployeeForm } from './EmployeeForm';

const attColor: Record<AttendanceStatus, string> = { present: 'bg-emerald-500', late: 'bg-amber-400', absent: 'bg-red-500', leave: 'bg-sky-400' };

export default function EmployeeDetail() {
  const { id } = useParams();
  const { L, tl } = useI18n();
  const { state, mutate } = useData();
  const lk = useLookups();
  const navigate = useNavigate();
  const { toast } = useFeedback();
  const [edit, setEdit] = useState(false);
  const e = state.employees.find((x) => x.id === id);
  if (!e) return <Card><EmptyState title={L('Employé introuvable', 'الموظف غير موجود')} action={<Button onClick={() => navigate('/employees')}>{L('Retour', 'رجوع')}</Button>} /></Card>;

  const team = lk.teams.get(e.teamId ?? '');
  const vehicle = state.vehicles.find((v) => v.driverId === e.id);
  const activities = state.activities.filter((a) => a.employeeIds?.includes(e.id)).slice(0, 15);
  const ops = state.operations.filter((o) => o.driverId === e.id || (o.teamId && o.teamId === e.teamId)).slice(0, 8);
  const att = e.attendance.slice(-14);
  const rate = att.length ? Math.round((att.filter((a) => a.status === 'present' || a.status === 'late').length / att.length) * 100) : 0;
  const today = todayYmd();
  const mark = (s: AttendanceStatus) => {
    mutate((st) => ({ ...st, employees: st.employees.map((x) => (x.id === e.id ? { ...x, attendance: [...x.attendance.filter((a) => a.date !== today), { date: today, status: s }] } : x)) }));
    toast('success', L('Pointage enregistré', 'تم تسجيل الحضور'), tl(ATTENDANCE[s]));
  };

  return (
    <>
      <PageHeader breadcrumbs={[{ label: L('Personnel', 'المستخدمون'), to: '/employees' }, { label: fullName(e) }]} title={L('Profil employé', 'ملف الموظف')} actions={<Button icon={Pencil} onClick={() => setEdit(true)}>{L('Modifier', 'تعديل')}</Button>} />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4">
          <Card className="text-center">
            <div className="flex flex-col items-center">
              <Avatar name={fullName(e)} size="lg" />
              <h2 className="mt-3 text-lg font-bold">{fullName(e)}</h2>
              <p className="text-sm text-slate-500">{tl(POSITION[e.position])}</p>
              <div className="mt-2"><StatusBadge map={EMPLOYEE_STATUS} value={e.status} /></div>
            </div>
            <div className="mt-5 space-y-2 text-start text-sm">
              <p className="flex items-center gap-2"><IdCard className="size-4 text-slate-400" /> {e.matricule}</p>
              <p className="flex items-center gap-2"><Phone className="size-4 text-slate-400" /> <a href={`tel:${e.phone.replace(/\s/g, '')}`} dir="ltr" className="hover:text-forest-700">{e.phone}</a></p>
              {e.email && <p className="flex items-center gap-2"><Mail className="size-4 text-slate-400" /> {e.email}</p>}
              <p className="flex items-center gap-2"><MapPin className="size-4 text-slate-400" /> {e.wilaya}</p>
            </div>
          </Card>
          <Card>
            <CardHeader icon={Clock} title={L('Horaires de travail', 'أوقات العمل')} />
            <p className="text-sm font-medium">{tl(SHIFT[e.shift])}</p>
            <div className="mt-3 grid grid-cols-7 gap-1">
              {DAYS.map((d, i) => <span key={i} className={`rounded-md py-1.5 text-center text-[10px] font-semibold ${e.workDays.includes(i) ? 'bg-forest-700 text-white' : 'bg-slate-100 text-slate-400'}`}>{tl(d)}</span>)}
            </div>
          </Card>
        </div>
        <div className="space-y-4 xl:col-span-2">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatPill label={L('Taux de présence (14 j)', 'نسبة الحضور (14 يوما)')} value={`${rate}%`} tone="forest" />
            <StatPill label={L('Ancienneté', 'الأقدمية')} value={`${Math.max(0, Math.floor((Date.now() - new Date(e.hireDate).getTime()) / (365.25 * 86400000)))} ${L('ans', 'سنة')}`} />
            <StatPill label={L('Salaire', 'الأجر')} value={fmtDZD(e.salary)} tone="blue" />
            <StatPill label={L('Opérations (équipe)', 'العمليات (الفرقة)')} value={state.operations.filter((o) => o.teamId === e.teamId && e.teamId).length} tone="amber" />
          </div>
          <Card>
            <CardHeader title={L('Informations professionnelles', 'المعلومات المهنية')} />
            <DetailGrid cols={3}>
              <DetailItem icon={Briefcase} label={L('Poste', 'المنصب')}>{tl(POSITION[e.position])}</DetailItem>
              <DetailItem icon={Users} label={L('Équipe', 'الفرقة')}>{team ? <Link className="text-forest-700 hover:underline" to={`/teams/${team.id}`}>{team.name}</Link> : '—'}</DetailItem>
              <DetailItem icon={Calendar} label={L('Date d’embauche', 'تاريخ التوظيف')}>{fmtDate(e.hireDate)}</DetailItem>
              <DetailItem icon={Wallet} label={L('Salaire mensuel', 'الأجر الشهري')}>{fmtDZD(e.salary)}</DetailItem>
              {e.licenseCategory && <DetailItem icon={IdCard} label={L('Permis', 'رخصة السياقة')}>{e.licenseCategory}</DetailItem>}
              {vehicle && <DetailItem icon={Truck} label={L('Véhicule attitré', 'المركبة المعينة')}><Link className="text-forest-700 hover:underline" to={`/fleet/${vehicle.id}`}>{vehicle.code} · <span dir="ltr">{vehicle.registration}</span></Link></DetailItem>}
            </DetailGrid>
          </Card>
          <Card>
            <CardHeader
              icon={Calendar}
              title={L('Présence — 14 derniers jours', 'الحضور — آخر 14 يوما')}
              actions={
                <div className="flex flex-wrap gap-1">
                  {(['present', 'late', 'absent', 'leave'] as AttendanceStatus[]).map((s) => <Button key={s} size="xs" variant="outline" onClick={() => mark(s)}>{tl(ATTENDANCE[s])}</Button>)}
                </div>
              }
            />
            <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-14">
              {att.map((a) => (
                <div key={a.date} className="text-center" title={`${fmtDate(a.date)} — ${tl(ATTENDANCE[a.status])}`}>
                  <div className={`mx-auto h-8 rounded-md ${attColor[a.status]} ${a.date === today ? 'ring-2 ring-forest-700 ring-offset-1' : ''}`} />
                  <p className="mt-1 text-[10px] text-slate-500">{a.date.slice(8)}/{a.date.slice(5, 7)}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-slate-600">
              {(Object.keys(attColor) as AttendanceStatus[]).map((s) => <span key={s} className="flex items-center gap-1"><span className={`size-2.5 rounded-sm ${attColor[s]}`} />{tl(ATTENDANCE[s])}</span>)}
            </div>
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader icon={Activity} title={L('Historique d’activité', 'سجل النشاط')} />
              <ul className="space-y-2">
                {activities.map((a) => <li key={a.id} className="flex gap-2 text-xs"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-forest-500" /><span className="flex-1">{a.label}</span><span className="text-slate-400">{fmtRelative(a.date)}</span></li>)}
                {activities.length === 0 && <li className="text-xs text-slate-500">{L('Aucune activité récente', 'لا يوجد نشاط حديث')}</li>}
              </ul>
            </Card>
            <Card>
              <CardHeader icon={Truck} title={L('Opérations récentes', 'العمليات الأخيرة')} />
              <ul className="space-y-1.5">
                {ops.map((o) => <li key={o.id}><Link to={`/operations/${o.id}`} className="flex items-center justify-between gap-2 text-xs hover:text-forest-700"><span className="truncate">{o.reference} · {fmtDate(o.scheduledDate)}</span><StatusBadge map={OPERATION_STATUS} value={o.status} dot={false} /></Link></li>)}
                {ops.length === 0 && <li className="text-xs text-slate-500">—</li>}
              </ul>
            </Card>
          </div>
        </div>
      </div>
      <EmployeeForm open={edit} onClose={() => setEdit(false)} employee={e} />
    </>
  );
}
