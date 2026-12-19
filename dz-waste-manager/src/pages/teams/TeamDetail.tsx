import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Calendar, MapPinned, Pencil, Truck, Users, BarChart3, ClipboardList } from 'lucide-react';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, PageHeader, StatusBadge, StatPill } from '../../components/ui';
import { Bars } from '../../components/charts/Charts';
import { MapView } from '../../components/map/MapView';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { ATTENDANCE, DAYS, OPERATION_STATUS, POSITION, SHIFT, VEHICLE_STATUS } from '../../data/constants';
import { fmtDate, fmtTons, fullName, todayYmd } from '../../lib/format';
import { TeamForm } from './TeamForm';

export default function TeamDetail() {
  const { id } = useParams();
  const { L, tl } = useI18n();
  const { state } = useData();
  const lk = useLookups();
  const navigate = useNavigate();
  const [edit, setEdit] = useState(false);
  const t = state.teams.find((x) => x.id === id);

  const weekly = useMemo(() => {
    if (!t) return [];
    const weeks: { label: string; t: number; start: number }[] = [];
    for (let i = 7; i >= 0; i--) {
      const start = Date.now() - (i + 1) * 7 * 86400000;
      weeks.push({ label: L(`S-${i}`, `أ-${i}`), t: 0, start });
    }
    state.wasteRecords.forEach((w) => {
      if (w.teamId !== t.id) return;
      const ts = new Date(w.date).getTime();
      const wk = weeks.find((x) => ts >= x.start && ts < x.start + 7 * 86400000);
      if (wk) wk.t += w.weightKg / 1000;
    });
    return weeks.map((w) => ({ ...w, t: Number(w.t.toFixed(1)), label: w.label === 'S-0' || w.label === 'أ-0' ? L('Cette sem.', 'هذا الأسبوع') : w.label }));
  }, [t, state.wasteRecords, L]);

  if (!t) return <Card><EmptyState title={L('Équipe introuvable', 'الفرقة غير موجودة')} action={<Button onClick={() => navigate('/teams')}>{L('Retour', 'رجوع')}</Button>} /></Card>;

  const sup = lk.employees.get(t.supervisorId ?? '');
  const members = t.memberIds.map((m) => lk.employees.get(m)).filter(Boolean);
  const vehicles = t.vehicleIds.map((v) => lk.vehicles.get(v)).filter(Boolean);
  const zones = t.zoneIds.map((z) => lk.zones.get(z)).filter(Boolean);
  const ops = state.operations.filter((o) => o.teamId === t.id);
  const done = ops.filter((o) => o.status === 'completed').length;
  const closed = ops.filter((o) => ['completed', 'failed'].includes(o.status)).length;
  const today = todayYmd();
  const upcoming = ops.filter((o) => o.scheduledDate >= today && ['pending', 'assigned', 'in_progress'].includes(o.status)).sort((a, b) => (a.scheduledDate + a.scheduledTime).localeCompare(b.scheduledDate + b.scheduledTime));

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: L('Équipes', 'الفرق'), to: '/teams' }, { label: t.name }]}
        title={<span className="flex items-center gap-2"><span className="size-3 rounded-full" style={{ background: t.color }} />{t.name}</span>}
        subtitle={`${t.code} · ${tl(SHIFT[t.shift])}`}
        actions={<Button icon={Pencil} onClick={() => setEdit(true)}>{L('Modifier la composition', 'تعديل التشكيلة')}</Button>}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatPill label={L('Membres', 'الأعضاء')} value={members.length + (sup ? 1 : 0)} />
        <StatPill label={L('Opérations terminées', 'العمليات المنجزة')} value={done} tone="forest" />
        <StatPill label={L('Taux de réussite', 'نسبة النجاح')} value={`${closed ? Math.round((done / closed) * 100) : 100}%`} tone="blue" />
        <StatPill label={L('Tonnage (8 sem.)', 'الحمولة (8 أسابيع)')} value={fmtTons(weekly.reduce((s, w) => s + w.t * 1000, 0))} tone="amber" />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader icon={Users} title={L('Composition de l’équipe', 'تشكيلة الفرقة')} />
            <div className="grid gap-2 sm:grid-cols-2">
              {sup && (
                <Link to={`/employees/${sup.id}`} className="flex items-center gap-3 rounded-lg border-2 border-forest-200 bg-forest-50/50 p-3 hover:bg-forest-50">
                  <Avatar name={fullName(sup)} color={t.color} />
                  <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{fullName(sup)}</p><p className="text-xs text-slate-500">{L('Superviseur', 'المشرف')} · <span dir="ltr">{sup.phone}</span></p></div>
                  <Badge tone="green">{L('Chef', 'رئيس')}</Badge>
                </Link>
              )}
              {members.map((m) => m && (
                <Link key={m.id} to={`/employees/${m.id}`} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                  <Avatar name={fullName(m)} />
                  <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{fullName(m)}</p><p className="text-xs text-slate-500">{tl(POSITION[m.position])} · <span dir="ltr">{m.phone}</span></p></div>
                  {m.attendance.find((a) => a.date === today) && <StatusBadge map={ATTENDANCE} value={m.attendance.find((a) => a.date === today)!.status} dot={false} />}
                </Link>
              ))}
            </div>
          </Card>
          <Card>
            <CardHeader icon={BarChart3} title={L('Performance hebdomadaire', 'الأداء الأسبوعي')} subtitle={L('Tonnes collectées par semaine', 'الأطنان المجمعة أسبوعيا')} />
            <Bars data={weekly} xKey="label" series={[{ key: 't', name: L('Tonnes', 'طن'), color: t.color }]} height={220} />
          </Card>
          <Card>
            <CardHeader icon={Calendar} title={L('Planning de l’équipe', 'جدول الفرقة')} subtitle={L('Opérations à venir', 'العمليات القادمة')} />
            <div className="mb-4 grid grid-cols-7 gap-1">
              {DAYS.map((d, i) => <div key={i} className={`rounded-md py-2 text-center text-[11px] font-semibold ${t.workDays.includes(i) ? 'bg-forest-700 text-white' : 'bg-slate-100 text-slate-400'}`}>{tl(d)}</div>)}
            </div>
            <ul className="divide-y divide-slate-100">
              {upcoming.map((o) => <li key={o.id}><Link to={`/operations/${o.id}`} className="flex flex-wrap items-center gap-3 py-2 text-sm hover:text-forest-700"><span className="w-28 text-xs text-slate-500">{fmtDate(o.scheduledDate)} {o.scheduledTime}</span><span className="flex-1 truncate">{o.title}</span><StatusBadge map={OPERATION_STATUS} value={o.status} /></Link></li>)}
              {upcoming.length === 0 && <li className="py-3 text-sm text-slate-500">{L('Aucune opération planifiée', 'لا توجد عمليات مبرمجة')}</li>}
            </ul>
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader icon={Truck} title={L('Véhicules', 'المركبات')} />
            <div className="space-y-2">
              {vehicles.map((v) => v && <Link key={v.id} to={`/fleet/${v.id}`} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5 text-sm hover:bg-slate-50"><span><b>{v.code}</b> · <span dir="ltr">{v.registration}</span></span><StatusBadge map={VEHICLE_STATUS} value={v.status} dot={false} /></Link>)}
              {vehicles.length === 0 && <p className="text-sm text-slate-500">—</p>}
            </div>
          </Card>
          <Card padded={false}>
            <div className="p-4 pb-2"><CardHeader className="!mb-0" icon={MapPinned} title={L('Zones couvertes', 'المناطق المغطاة')} /></div>
            <div className="px-4">{zones.length > 0 && <MapView height={220} zones={zones as NonNullable<(typeof zones)[number]>[]} zoneColors={Object.fromEntries(zones.map((z) => [z!.id, t.color]))} fitTo={zones.map((z) => [z!.lat, z!.lng] as [number, number])} />}</div>
            <ul className="space-y-1 p-4">{zones.map((z) => z && <li key={z.id}><Link to={`/zones/${z.id}`} className="text-sm text-forest-700 hover:underline">{z.code} — {z.name}</Link></li>)}</ul>
          </Card>
          <Card>
            <CardHeader icon={ClipboardList} title={L('Historique des opérations', 'سجل العمليات')} />
            <ul className="space-y-1.5">{ops.slice(0, 8).map((o) => <li key={o.id}><Link to={`/operations/${o.id}`} className="flex items-center justify-between gap-2 text-xs hover:text-forest-700"><span className="truncate">{o.reference} · {fmtDate(o.scheduledDate)}</span><StatusBadge map={OPERATION_STATUS} value={o.status} dot={false} /></Link></li>)}</ul>
          </Card>
        </div>
      </div>
      <TeamForm open={edit} onClose={() => setEdit(false)} team={t} />
    </>
  );
}
