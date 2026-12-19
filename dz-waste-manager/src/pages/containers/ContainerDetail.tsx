import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Container as ContainerIcon, MapPin, Pencil, QrCode, Calendar, Gauge, Plus, History, Weight } from 'lucide-react';
import { Button, Card, CardHeader, DetailGrid, DetailItem, EmptyState, PageHeader, ProgressBar, StatusBadge, useFeedback } from '../../components/ui';
import { MapView } from '../../components/map/MapView';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { CONTAINER_STATUS, CONTAINER_TYPE, DESTINATION, OPERATION_STATUS, WASTE_CATEGORY } from '../../data/constants';
import { fmtDate, fmtDateTime, fmtKg, fmtNumber } from '../../lib/format';
import { ContainerForm, QrLabel, QrModal } from './ContainerForms';
import { CollectionRecordModal } from './CollectionRecordModal';

export default function ContainerDetail() {
  const { id } = useParams();
  const { L, tl } = useI18n();
  const { state, update } = useData();
  const lk = useLookups();
  const navigate = useNavigate();
  const { toast } = useFeedback();
  const [edit, setEdit] = useState(false);
  const [qr, setQr] = useState(false);
  const [collect, setCollect] = useState(false);
  const c = state.containers.find((x) => x.id === id);
  if (!c) return <Card><EmptyState title={L('Conteneur introuvable', 'الحاوية غير موجودة')} action={<Button onClick={() => navigate('/containers')}>{L('Retour', 'رجوع')}</Button>} /></Card>;
  const zone = lk.zones.get(c.zoneId);
  const records = state.wasteRecords.filter((w) => w.containerId === c.id).slice(0, 20);
  const ops = state.operations.filter((o) => o.containerIds.includes(c.id)).slice(0, 10);

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: L('Conteneurs', 'الحاويات'), to: '/containers' }, { label: c.code }]}
        icon={ContainerIcon}
        title={<span className="flex flex-wrap items-center gap-2 font-mono">{c.code} <StatusBadge map={CONTAINER_STATUS} value={c.status} /></span>}
        subtitle={`${tl(CONTAINER_TYPE[c.type])} · ${c.address}`}
        actions={
          <>
            <Button variant="outline" icon={QrCode} onClick={() => setQr(true)}>{c.qrGenerated ? L('Voir le QR', 'عرض QR') : L('Générer le QR', 'إنشاء QR')}</Button>
            <Button variant="outline" icon={Pencil} onClick={() => setEdit(true)}>{L('Modifier', 'تعديل')}</Button>
            <Button icon={Plus} onClick={() => setCollect(true)}>{L('Enregistrer une collecte', 'تسجيل جمع')}</Button>
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader title={L('Informations', 'معلومات')} />
            <DetailGrid cols={3}>
              <DetailItem icon={ContainerIcon} label={L('Type', 'النوع')}>{tl(CONTAINER_TYPE[c.type])}</DetailItem>
              <DetailItem label={L('Capacité', 'السعة')}>{fmtNumber(c.capacityL)} L</DetailItem>
              <DetailItem label={L('Flux', 'نوع النفايات')}>{tl(WASTE_CATEGORY[c.wasteCategory])}</DetailItem>
              <DetailItem icon={MapPin} label={L('Zone', 'المنطقة')}>{zone ? <Link to={`/zones/${zone.id}`} className="text-forest-700 hover:underline">{zone.code} — {zone.commune}</Link> : '—'}</DetailItem>
              <DetailItem icon={Calendar} label={L('Installé le', 'تاريخ التركيب')}>{fmtDate(c.installedAt)}</DetailItem>
              <DetailItem icon={History} label={L('Dernière collecte', 'آخر جمع')}>{fmtDateTime(c.lastCollection)}</DetailItem>
              <DetailItem label={L('Coordonnées GPS (référence)', 'الإحداثيات')}><span className="text-xs tabular-nums">{c.lat.toFixed(5)}, {c.lng.toFixed(5)}</span></DetailItem>
            </DetailGrid>
          </Card>
          <Card>
            <CardHeader icon={Gauge} title={L('Niveau de remplissage', 'مستوى الامتلاء')} subtitle={L('Mise à jour manuelle (capteurs IoT disponibles en option en production)', 'تحديث يدوي (أجهزة استشعار متاحة كخيار)')} />
            <div className="flex flex-wrap items-center gap-4">
              <div className="min-w-48 flex-1"><ProgressBar value={c.fillLevel} showLabel /></div>
              <div className="flex gap-1">
                {[0, 25, 50, 75, 100].map((v) => <Button key={v} size="xs" variant={c.fillLevel === v ? 'primary' : 'outline'} onClick={() => { update('containers', c.id, { fillLevel: v }); toast('info', L('Remplissage mis à jour', 'تم تحديث الامتلاء'), `${v}%`); }}>{v}%</Button>)}
              </div>
            </div>
          </Card>
          <Card>
            <CardHeader icon={Weight} title={L('Historique des collectes', 'سجل الجمع')} />
            <ul className="divide-y divide-slate-100">
              {records.map((r) => <li key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-sm"><span className="w-36 text-xs text-slate-500">{fmtDateTime(r.date)}</span><span className="font-semibold">{r.reference}</span><span className="flex-1">{tl(WASTE_CATEGORY[r.category])}</span><span className="tabular-nums">{fmtKg(r.weightKg)}</span><StatusBadge map={DESTINATION} value={r.destination} /></li>)}
              {records.length === 0 && <li className="py-3 text-sm text-slate-500">{L('Aucune collecte enregistrée pour ce conteneur', 'لا يوجد جمع مسجل')}</li>}
            </ul>
          </Card>
          <Card>
            <CardHeader title={L('Opérations incluant ce conteneur', 'العمليات التي تشمل هذه الحاوية')} />
            <ul className="space-y-1.5">{ops.map((o) => <li key={o.id}><Link to={`/operations/${o.id}`} className="flex items-center justify-between gap-2 text-sm hover:text-forest-700"><span className="truncate">{o.reference} · {fmtDate(o.scheduledDate)} · {o.title}</span><StatusBadge map={OPERATION_STATUS} value={o.status} dot={false} /></Link></li>)}</ul>
          </Card>
        </div>
        <div className="space-y-4">
          <Card className="text-center">
            {c.qrGenerated ? <QrLabel container={c} /> : <div className="py-8"><QrCode className="mx-auto size-12 text-slate-300" /><p className="mt-2 text-sm text-slate-500">{L('QR code non généré', 'لم يتم إنشاء رمز QR')}</p></div>}
            <div className="mt-3"><Button size="sm" variant="secondary" icon={QrCode} onClick={() => setQr(true)}>{c.qrGenerated ? L('Télécharger / imprimer', 'تنزيل / طباعة') : L('Générer le QR code', 'إنشاء رمز QR')}</Button></div>
          </Card>
          <Card padded={false}>
            <div className="p-4"><MapView height={260} zones={zone ? [zone] : []} containers={[c]} fitTo={[[c.lat, c.lng]]} /></div>
          </Card>
        </div>
      </div>
      <ContainerForm open={edit} onClose={() => setEdit(false)} container={c} />
      <QrModal container={qr ? c : null} onClose={() => setQr(false)} />
      <CollectionRecordModal container={collect ? c : null} onClose={() => setCollect(false)} />
    </>
  );
}
