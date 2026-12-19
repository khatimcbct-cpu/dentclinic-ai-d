import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, AlertOctagon, AlertTriangle, ArrowRight, CheckCircle2, Clock, Gauge, Info, Plus, Recycle, Truck, UserRound, Wallet, Weight, ClipboardList, Map as MapIcon } from 'lucide-react';
import { useData, useLookups } from '../store/DataStore';
import { useI18n } from '../i18n/I18nContext';
import { Button, Card, CardHeader, DataTable, DemoTag, KpiCard, PageHeader, StatusBadge, type Column } from '../components/ui';
import { Bars, Donut, TrendArea } from '../components/charts/Charts';
import { MapView } from '../components/map/MapView';
import { fmtCompactDZD, fmtDate, fmtDateLong, fmtNumber, fmtRelative, fmtTons, pct } from '../lib/format';
import { OPERATION_STATUS, PRIORITY, RECYCLABLE, VEHICLE_STATUS } from '../data/constants';
import { useAlerts } from '../lib/alerts';
import type { Operation, VehicleStatus } from '../types';

const DAY = 86_400_000;

export default function Dashboard() {
  const { state } = useData();
  const lk = useLookups();
  const { L, tl } = useI18n();
  const alerts = useAlerts();
  const navigate = useNavigate();

  const k = useMemo(() => {
    const now = Date.now();
    const inRange = (d: string, from: number, to: number) => {
      const t = new Date(d).getTime();
      return t >= now - from * DAY && t < now - to * DAY;
    };
    const last30 = state.wasteRecords.filter((w) => inRange(w.date, 30, 0));
    const prev30 = state.wasteRecords.filter((w) => inRange(w.date, 60, 30));
    const sum = (a: typeof last30) => a.reduce((s, w) => s + w.weightKg, 0);
    const recycled = (a: typeof last30) => sum(a.filter((w) => w.destination === 'recycling' || w.destination === 'composting'));
    const month = new Date().toISOString().slice(0, 7);
    const prevMonthDate = new Date();
    prevMonthDate.setDate(1);
    prevMonthDate.setMonth(prevMonthDate.getMonth() - 1);
    const prevMonth = prevMonthDate.toISOString().slice(0, 7);
    const costMonth = state.expenses.filter((e) => e.date.startsWith(month)).reduce((s, e) => s + e.amount, 0);
    // compare month-to-date with the same days of the previous month
    const dom = new Date().getDate();
    const costPrev = state.expenses.filter((e) => e.date.startsWith(prevMonth) && Number(e.date.slice(8, 10)) <= dom).reduce((s, e) => s + e.amount, 0);
    return {
      total: state.operations.length,
      completed: state.operations.filter((o) => o.status === 'completed').length,
      pending: state.operations.filter((o) => o.status === 'pending' || o.status === 'assigned').length,
      inProgress: state.operations.filter((o) => o.status === 'in_progress').length,
      activeVehicles: state.vehicles.filter((v) => v.status === 'in_operation').length,
      employees: state.employees.filter((e) => e.status !== 'inactive').length,
      present: state.employees.filter((e) => e.attendance[e.attendance.length - 1]?.status === 'present').length,
      tons30: sum(last30),
      tonsTrend: sum(prev30) ? ((sum(last30) - sum(prev30)) / sum(prev30)) * 100 : 0,
      recRate: pct(recycled(last30), sum(last30)),
      recTrend: pct(recycled(last30), sum(last30)) - pct(recycled(prev30), sum(prev30)),
      costMonth,
      costTrend: costPrev ? ((costMonth - costPrev) / costPrev) * 100 : 0,
    };
  }, [state]);

  const monthly = useMemo(() => {
    const months: { key: string; label: string; recyclable: number; landfill: number; organic: number }[] = [];
    for (let m = 5; m >= 0; m--) {
      const d = new Date();
      d.setDate(1);
      d.setMonth(d.getMonth() - m);
      months.push({ key: d.toISOString().slice(0, 7), label: d.toLocaleDateString(L('fr-FR', 'ar-DZ'), { month: 'short' }), recyclable: 0, landfill: 0, organic: 0 });
    }
    state.wasteRecords.forEach((w) => {
      const m = months.find((x) => w.date.startsWith(x.key));
      if (!m) return;
      if (w.category === 'organic') m.organic += w.weightKg / 1000;
      else if (RECYCLABLE.includes(w.category)) m.recyclable += w.weightKg / 1000;
      else m.landfill += w.weightKg / 1000;
    });
    return months.map((m) => ({ ...m, recyclable: Math.round(m.recyclable), landfill: Math.round(m.landfill), organic: Math.round(m.organic) }));
  }, [state.wasteRecords, L]);

  const daily = useMemo(() => {
    const days: { key: string; label: string; tonnes: number; ops: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * DAY);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      days.push({ key, label: d.toLocaleDateString(L('fr-FR', 'ar-DZ'), { day: '2-digit', month: '2-digit' }), tonnes: 0, ops: 0 });
    }
    state.wasteRecords.forEach((w) => {
      const d = new Date(w.date);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const day = days.find((x) => x.key === key);
      if (day) day.tonnes += w.weightKg / 1000;
    });
    state.operations.forEach((o) => {
      const day = days.find((x) => x.key === o.scheduledDate);
      if (day && o.status === 'completed') day.ops += 1;
    });
    return days.map((d) => ({ ...d, tonnes: Number(d.tonnes.toFixed(1)) }));
  }, [state, L]);

  const fleet = useMemo(() => {
    const colors: Record<VehicleStatus, string> = { available: '#16a34a', in_operation: '#0284c7', maintenance: '#f59e0b', out_of_service: '#dc2626' };
    return (Object.keys(VEHICLE_STATUS) as VehicleStatus[]).map((s) => ({ name: tl(VEHICLE_STATUS[s]), value: state.vehicles.filter((v) => v.status === s).length, color: colors[s] }));
  }, [state.vehicles, tl]);

  const recent = state.operations.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  const columns: Column<Operation>[] = [
    { key: 'ref', header: L('Référence', 'المرجع'), render: (o) => <span className="font-semibold text-slate-900">{o.reference}</span> },
    { key: 'title', header: L('Opération', 'العملية'), render: (o) => <span className="line-clamp-1 max-w-xs">{o.title}</span> },
    { key: 'team', header: L('Équipe', 'الفرقة'), hideOnMobile: true, render: (o) => lk.teams.get(o.teamId ?? '')?.name ?? <span className="text-slate-400">—</span> },
    { key: 'date', header: L('Date', 'التاريخ'), hideOnMobile: true, render: (o) => `${fmtDate(o.scheduledDate)} ${o.scheduledTime}` },
    { key: 'prio', header: L('Priorité', 'الأولوية'), hideOnMobile: true, render: (o) => <StatusBadge map={PRIORITY} value={o.priority} dot={false} /> },
    { key: 'status', header: L('Statut', 'الحالة'), render: (o) => <StatusBadge map={OPERATION_STATUS} value={o.status} /> },
  ];

  const alger = state.zones.filter((z) => z.wilaya === 'Alger');
  const levelIcon = { critical: AlertOctagon, warning: AlertTriangle, info: Info };
  const levelColor = { critical: 'text-red-600 bg-red-50', warning: 'text-amber-600 bg-amber-50', info: 'text-sky-600 bg-sky-50' };

  return (
    <>
      <PageHeader
        icon={Gauge}
        title={L('Tableau de bord', 'لوحة القيادة')}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="first-letter:uppercase">{fmtDateLong(new Date())}</span> · {state.settings.orgName} <DemoTag />
          </span>
        }
        actions={
          <>
            <Button variant="outline" icon={MapIcon} onClick={() => navigate('/map')}>
              {L('Carte en direct', 'الخريطة المباشرة')}
            </Button>
            <Button icon={Plus} onClick={() => navigate('/operations?new=1')}>
              {L('Nouvelle opération', 'عملية جديدة')}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard to="/operations" label={L('Total des collectes', 'إجمالي عمليات الجمع')} value={fmtNumber(k.total)} icon={ClipboardList} hint={L(`${k.inProgress} en cours`, `${k.inProgress} جارية`)} />
        <KpiCard to="/operations?status=completed" label={L('Opérations terminées', 'العمليات المنجزة')} value={fmtNumber(k.completed)} icon={CheckCircle2} accent="teal" hint={L(`${Math.round(pct(k.completed, k.total))}% du total`, `${Math.round(pct(k.completed, k.total))}% من الإجمالي`)} />
        <KpiCard to="/operations?status=pending" label={L('Opérations en attente', 'العمليات المعلقة')} value={fmtNumber(k.pending)} icon={Clock} accent="amber" hint={L('en attente ou assignées', 'معلقة أو مسندة')} />
        <KpiCard to="/fleet" label={L('Véhicules actifs', 'المركبات النشطة')} value={`${k.activeVehicles} / ${state.vehicles.length}`} icon={Truck} accent="blue" hint={L('en opération', 'في مهمة')} />
        <KpiCard to="/employees" label={L('Effectif total', 'إجمالي المستخدمين')} value={fmtNumber(k.employees)} icon={UserRound} accent="violet" hint={L(`${k.present} présents aujourd’hui`, `${k.present} حاضرون اليوم`)} />
        <KpiCard to="/waste" label={L('Déchets collectés (30 j)', 'النفايات المجمعة (30 يوما)')} value={fmtTons(k.tons30, 0)} icon={Weight} trend={k.tonsTrend} hint={L('vs 30 j précédents', 'مقارنة بالفترة السابقة')} />
        <KpiCard to="/recycling" label={L('Taux de valorisation', 'نسبة التثمين')} value={`${k.recRate.toFixed(1)}%`} icon={Recycle} accent="teal" trend={k.recTrend} hint={L('recyclage + compost', 'رسكلة + تسميد')} />
        <KpiCard to="/finance" label={L('Coûts opérationnels (mois)', 'التكاليف التشغيلية (الشهر)')} value={fmtCompactDZD(k.costMonth)} icon={Wallet} accent="red" trend={k.costTrend} trendInverted hint={L('vs même période M-1', 'مقارنة بنفس الفترة')} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader icon={Activity} title={L('Performance de collecte — 14 derniers jours', 'أداء الجمع — آخر 14 يوما')} subtitle={L('Tonnage collecté par jour (t)', 'الحمولة اليومية المجمعة (طن)')} />
          <TrendArea data={daily} xKey="label" series={[{ key: 'tonnes', name: L('Tonnes', 'طن'), color: '#1b5538' }]} height={250} />
        </Card>
        <Card>
          <CardHeader icon={Truck} title={L('État de la flotte', 'حالة الحظيرة')} subtitle={L(`${state.vehicles.length} véhicules`, `${state.vehicles.length} مركبة`)} actions={<Link to="/fleet" className="text-xs font-semibold text-forest-700 hover:underline">{L('Gérer', 'إدارة')}</Link>} />
          <Donut data={fleet} height={190} centerValue={`${Math.round(pct(k.activeVehicles + fleet[0].value, state.vehicles.length))}%`} centerLabel={L('disponibilité', 'الجاهزية')} />
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader icon={Weight} title={L('Statistiques mensuelles des déchets', 'الإحصائيات الشهرية للنفايات')} subtitle={L('Tonnes par filière — 6 derniers mois', 'طن حسب الفرع — آخر 6 أشهر')} />
          <Bars
            data={monthly}
            xKey="label"
            stacked
            height={260}
            series={[
              { key: 'landfill', name: L('Résiduels (CET)', 'نفايات متبقية'), color: '#94a3b8' },
              { key: 'organic', name: L('Organiques', 'عضوية'), color: '#65a30d' },
              { key: 'recyclable', name: L('Recyclables', 'قابلة للرسكلة'), color: '#1b5538' },
            ]}
          />
        </Card>
        <Card>
          <CardHeader icon={AlertTriangle} title={L('Alertes', 'التنبيهات')} subtitle={L(`${alerts.length} alertes actives`, `${alerts.length} تنبيه نشط`)} />
          <div className="scroll-thin -mx-2 max-h-[268px] space-y-1 overflow-y-auto px-2">
            {alerts.slice(0, 12).map((a) => {
              const Icon = levelIcon[a.level];
              return (
                <Link key={a.id} to={a.to} className="flex gap-3 rounded-lg p-2 hover:bg-slate-50">
                  <span className={`inline-flex size-8 shrink-0 items-center justify-center rounded-lg ${levelColor[a.level]}`}>
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-slate-900">{a.title}</span>
                    <span className="block truncate text-xs text-slate-500">{a.text}</span>
                  </span>
                </Link>
              );
            })}
            {alerts.length === 0 && <p className="py-8 text-center text-sm text-slate-500">{L('Aucune alerte active', 'لا توجد تنبيهات')}</p>}
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-5">
        <div className="xl:col-span-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">{L('Opérations récentes', 'العمليات الأخيرة')}</h3>
            <Link to="/operations" className="inline-flex items-center gap-1 text-xs font-semibold text-forest-700 hover:underline">
              {L('Toutes les opérations', 'كل العمليات')} <ArrowRight className="size-3 rtl:rotate-180" />
            </Link>
          </div>
          <DataTable rows={recent} columns={columns} rowKey={(o) => o.id} onRowClick={(o) => navigate(`/operations/${o.id}`)} pageSize={6} compact />
        </div>
        <Card className="xl:col-span-2" padded={false}>
          <div className="p-4 pb-3">
            <CardHeader
              className="!mb-0"
              icon={MapIcon}
              title={L('Aperçu cartographique — Alger', 'معاينة الخريطة — الجزائر')}
              subtitle={L('Zones, conteneurs et véhicules (positions simulées)', 'المناطق، الحاويات والمركبات (مواقع محاكاة)')}
              actions={<Link to="/map" className="text-xs font-semibold text-forest-700 hover:underline">{L('Ouvrir', 'فتح')}</Link>}
            />
          </div>
          <div className="px-4 pb-4">
            <MapView
              height={300}
              zones={alger}
              containers={state.containers.filter((c) => alger.some((z) => z.id === c.zoneId))}
              vehicles={state.vehicles.filter((v) => v.wilaya === 'Alger' && v.status === 'in_operation')}
              fitTo={alger.map((z) => [z.lat, z.lng] as [number, number])}
            />
          </div>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader icon={Activity} title={L('Journal d’activité', 'سجل النشاط')} subtitle={L('Dernières actions enregistrées dans la plateforme', 'آخر الإجراءات المسجلة')} />
        <ul className="grid gap-x-6 gap-y-2 md:grid-cols-2">
          {state.activities.slice(0, 10).map((a) => (
            <li key={a.id} className="flex items-start gap-2 text-xs">
              <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-forest-500" />
              <span className="flex-1 text-slate-700">{a.label}</span>
              <span className="shrink-0 text-slate-400">{fmtRelative(a.date)}</span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
