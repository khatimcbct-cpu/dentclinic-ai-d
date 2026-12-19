import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MapPinned, Pencil, Plus, Users, Container as ContainerIcon, Weight, MessageSquareWarning, ClipboardList } from 'lucide-react';
import { Badge, Button, Card, CardHeader, DetailGrid, DetailItem, EmptyState, KpiCard, PageHeader, ProgressBar, StatusBadge } from '../../components/ui';
import { MapView } from '../../components/map/MapView';
import { Bars } from '../../components/charts/Charts';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { FREQUENCY, OPERATION_STATUS, COMPLAINT_STATUS } from '../../data/constants';
import { fmtDate, fmtNumber, fmtTons, fullName } from '../../lib/format';
import { ZoneForm } from './ZoneForm';

export default function ZoneDetail() {
  const { id } = useParams();
  const { L, tl } = useI18n();
  const { state } = useData();
  const lk = useLookups();
  const navigate = useNavigate();
  const [edit, setEdit] = useState(false);
  const zone = state.zones.find((z) => z.id === id);

  const stats = useMemo(() => {
    if (!zone) return null;
    const recs = state.wasteRecords.filter((w) => w.zoneId === zone.id);
    const months: { label: string; key: string; t: number }[] = [];
    for (let m = 5; m >= 0; m--) {
      const d = new Date();
      d.setDate(1);
      d.setMonth(d.getMonth() - m);
      months.push({ key: d.toISOString().slice(0, 7), label: d.toLocaleDateString(L('fr-FR', 'ar-DZ'), { month: 'short' }), t: 0 });
    }
    recs.forEach((r) => {
      const m = months.find((x) => r.date.startsWith(x.key));
      if (m) m.t += r.weightKg / 1000;
    });
    return { total: recs.reduce((s, r) => s + r.weightKg, 0), months: months.map((m) => ({ ...m, t: Number(m.t.toFixed(1)) })) };
  }, [zone, state.wasteRecords, L]);

  if (!zone || !stats) return <Card><EmptyState title={L('Zone introuvable', 'المنطقة غير موجودة')} action={<Button onClick={() => navigate('/zones')}>{L('Retour', 'رجوع')}</Button>} /></Card>;

  const containers = state.containers.filter((c) => c.zoneId === zone.id);
  const ops = state.operations.filter((o) => o.zoneId === zone.id);
  const complaints = state.complaints.filter((c) => c.zoneId === zone.id);
  const teams = zone.teamIds.map((t) => lk.teams.get(t)).filter(Boolean);
  const completedRate = ops.length ? Math.round((ops.filter((o) => o.status === 'completed').length / ops.filter((o) => ['completed', 'failed'].includes(o.status)).length || 0) * 100) : 0;

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: L('Zones', 'المناطق'), to: '/zones' }, { label: zone.code }]}
        icon={MapPinned}
        title={zone.name}
        subtitle={`${zone.code} · ${zone.commune} · Wilaya ${zone.wilaya}`}
        actions={
          <>
            <Button variant="outline" icon={Pencil} onClick={() => setEdit(true)}>{L('Modifier', 'تعديل')}</Button>
            <Button icon={Plus} onClick={() => navigate('/operations?new=1')}>{L('Planifier une opération', 'برمجة عملية')}</Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label={L('Conteneurs', 'الحاويات')} value={fmtNumber(containers.length)} icon={ContainerIcon} hint={L(`${containers.filter((c) => c.fillLevel >= 85).length} presque pleins`, `${containers.filter((c) => c.fillLevel >= 85).length} شبه ممتلئة`)} />
        <KpiCard label={L('Tonnage (6 mois)', 'الحمولة (6 أشهر)')} value={fmtTons(stats.total)} icon={Weight} accent="teal" />
        <KpiCard label={L('Opérations', 'العمليات')} value={fmtNumber(ops.length)} icon={ClipboardList} accent="blue" hint={L(`${completedRate}% de réussite`, `${completedRate}% نجاح`)} />
        <KpiCard label={L('Réclamations', 'الشكاوى')} value={fmtNumber(complaints.length)} icon={MessageSquareWarning} accent="amber" hint={L(`${complaints.filter((c) => c.status !== 'resolved' && c.status !== 'rejected').length} ouvertes`, `${complaints.filter((c) => c.status !== 'resolved').length} مفتوحة`)} />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card padded={false}>
            <div className="p-5"><MapView height={340} zones={[zone]} containers={containers} complaints={complaints.filter((c) => c.status !== 'resolved')} fitTo={[[zone.lat, zone.lng], ...containers.map((c) => [c.lat, c.lng] as [number, number])]} /></div>
          </Card>
          <Card>
            <CardHeader title={L('Performance de la zone', 'أداء المنطقة')} subtitle={L('Tonnage collecté par mois (t)', 'الحمولة الشهرية (طن)')} />
            <Bars data={stats.months} xKey="label" series={[{ key: 't', name: L('Tonnes', 'طن'), color: '#226944' }]} height={220} />
          </Card>
          <Card>
            <CardHeader icon={ClipboardList} title={L('Dernières opérations', 'آخر العمليات')} />
            <ul className="divide-y divide-slate-100">
              {ops.slice(0, 8).map((o) => (
                <li key={o.id}><Link to={`/operations/${o.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm hover:text-forest-700"><span className="font-semibold">{o.reference}</span><span className="flex-1 truncate text-slate-600">{o.title}</span><span className="text-xs text-slate-500">{fmtDate(o.scheduledDate)}</span><StatusBadge map={OPERATION_STATUS} value={o.status} /></Link></li>
              ))}
              {ops.length === 0 && <li className="py-4 text-sm text-slate-500">{L('Aucune opération', 'لا توجد عمليات')}</li>}
            </ul>
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title={L('Informations', 'معلومات')} />
            <DetailGrid>
              <DetailItem label={L('Population', 'السكان')}>{fmtNumber(zone.population)}</DetailItem>
              <DetailItem label={L('Superficie', 'المساحة')}>{zone.areaKm2} km²</DetailItem>
              <DetailItem label={L('Fréquence', 'التواتر')}>{tl(FREQUENCY[zone.frequency])}</DetailItem>
              <DetailItem label={L('Rayon de service', 'نصف القطر')}>{fmtNumber(zone.radius)} m</DetailItem>
              <DetailItem label={L('Coordonnées', 'الإحداثيات')}><span className="tabular-nums text-xs">{zone.lat.toFixed(4)}, {zone.lng.toFixed(4)}</span></DetailItem>
              <DetailItem label={L('Performance', 'الأداء')}><ProgressBar value={zone.performance} tone="forest" showLabel /></DetailItem>
            </DetailGrid>
            {zone.notes && <p className="mt-3 text-sm text-slate-600">{zone.notes}</p>}
          </Card>
          <Card>
            <CardHeader icon={Users} title={L('Équipes affectées', 'الفرق المخصصة')} />
            <div className="space-y-2">
              {teams.map((t) => t && (
                <Link key={t.id} to={`/teams/${t.id}`} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                  <span className="size-3 rounded-full" style={{ background: t.color }} />
                  <div className="flex-1"><p className="text-sm font-semibold">{t.name}</p><p className="text-xs text-slate-500">{L('Chef', 'الرئيس')} : {fullName(lk.employees.get(t.supervisorId ?? ''))}</p></div>
                  <Badge tone="green">{t.performance}%</Badge>
                </Link>
              ))}
              {teams.length === 0 && <p className="text-sm text-slate-500">{L('Aucune équipe affectée', 'لا توجد فرق')}</p>}
            </div>
          </Card>
          <Card>
            <CardHeader icon={MessageSquareWarning} title={L('Réclamations', 'الشكاوى')} />
            <ul className="space-y-1.5">
              {complaints.slice(0, 6).map((c) => <li key={c.id}><Link to={`/complaints/${c.id}`} className="flex items-center justify-between gap-2 text-xs hover:text-forest-700"><span className="truncate">{c.reference} · {c.address}</span><StatusBadge map={COMPLAINT_STATUS} value={c.status} dot={false} /></Link></li>)}
              {complaints.length === 0 && <li className="text-xs text-slate-500">{L('Aucune réclamation', 'لا توجد شكاوى')}</li>}
            </ul>
          </Card>
        </div>
      </div>
      <ZoneForm open={edit} onClose={() => setEdit(false)} zone={zone} />
    </>
  );
}
