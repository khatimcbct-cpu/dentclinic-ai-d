import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Ban, Calendar, CheckCircle2, ClipboardList, Clock, Flag, MapPin, Pencil, Play, RotateCcw, Trash2, Truck, UserPlus, Users, Weight, XCircle, Check, Printer } from 'lucide-react';
import { Badge, Button, Card, CardHeader, DetailGrid, DetailItem, EmptyState, PageHeader, StatusBadge, Timeline, useFeedback, Avatar } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { COLLECTION_TYPE, OPERATION_STATUS, PRIORITY, WASTE_CATEGORY, DESTINATION } from '../../data/constants';
import { fmtDate, fmtDateTime, fmtKg, fullName } from '../../lib/format';
import { useWorkflows } from '../../lib/workflows';
import { MapView } from '../../components/map/MapView';
import { OperationForm } from './OperationForm';
import { AssignModal, CompleteModal, ReasonModal } from './OperationActions';

export default function OperationDetail() {
  const { id } = useParams();
  const { L, tl } = useI18n();
  const { state, remove } = useData();
  const lk = useLookups();
  const navigate = useNavigate();
  const { confirm, toast } = useFeedback();
  const { opSetStatus } = useWorkflows();
  const [edit, setEdit] = useState(false);
  const [assign, setAssign] = useState(false);
  const [complete, setComplete] = useState(false);
  const [reason, setReason] = useState<'failed' | 'cancelled' | null>(null);

  const op = state.operations.find((o) => o.id === id);
  if (!op)
    return (
      <Card>
        <EmptyState title={L('Opération introuvable', 'العملية غير موجودة')} text={L('Elle a peut-être été supprimée.', 'ربما تم حذفها.')} action={<Button onClick={() => navigate('/operations')}>{L('Retour aux opérations', 'العودة إلى العمليات')}</Button>} />
      </Card>
    );

  const zone = lk.zones.get(op.zoneId);
  const team = lk.teams.get(op.teamId ?? '');
  const vehicle = lk.vehicles.get(op.vehicleId ?? '');
  const driver = lk.employees.get(op.driverId ?? '');
  const containers = state.containers.filter((c) => op.containerIds.includes(c.id));
  const records = state.wasteRecords.filter((w) => w.operationId === op.id);

  const steps: { key: string; label: string; done: boolean }[] = [
    { key: 'created', label: L('Créée', 'أنشئت'), done: true },
    { key: 'assigned', label: L('Assignée', 'أسندت'), done: ['assigned', 'in_progress', 'completed', 'failed'].includes(op.status) },
    { key: 'in_progress', label: L('En cours', 'جارية'), done: ['in_progress', 'completed', 'failed'].includes(op.status) },
    { key: 'completed', label: op.status === 'failed' ? L('Échouée', 'فشلت') : op.status === 'cancelled' ? L('Annulée', 'ألغيت') : L('Terminée', 'أنجزت'), done: ['completed', 'failed', 'cancelled'].includes(op.status) },
  ];
  const endTone = op.status === 'failed' ? 'bg-red-600' : op.status === 'cancelled' ? 'bg-slate-500' : 'bg-forest-600';

  const del = async () => {
    if (await confirm({ title: L('Supprimer l’opération ?', 'حذف العملية؟'), message: op.reference, danger: true, confirmLabel: L('Supprimer', 'حذف') })) {
      remove('operations', op.id);
      toast('success', L('Opération supprimée', 'تم حذف العملية'), op.reference);
      navigate('/operations');
    }
  };

  const route = containers.length > 1 ? [{ id: op.id, color: team?.color ?? '#16442e', label: op.reference, points: containers.map((c) => [c.lat, c.lng] as [number, number]) }] : [];

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: L('Opérations', 'العمليات'), to: '/operations' }, { label: op.reference }]}
        icon={ClipboardList}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {op.title} <StatusBadge map={OPERATION_STATUS} value={op.status} />
          </span>
        }
        subtitle={`${op.reference} · ${tl(COLLECTION_TYPE[op.type])} · ${zone?.wilaya}`}
        actions={
          <>
            {op.status === 'pending' && <Button icon={UserPlus} onClick={() => setAssign(true)}>{L('Assigner équipe & véhicule', 'إسناد الفرقة والمركبة')}</Button>}
            {op.status === 'assigned' && (
              <>
                <Button variant="outline" icon={Users} onClick={() => setAssign(true)}>{L('Réassigner', 'إعادة الإسناد')}</Button>
                <Button icon={Play} onClick={() => { opSetStatus(op.id, 'in_progress'); toast('info', L('Tournée démarrée', 'بدأت الجولة'), L('Le véhicule passe en opération', 'المركبة في مهمة')); }}>{L('Démarrer la tournée', 'بدء الجولة')}</Button>
              </>
            )}
            {op.status === 'in_progress' && (
              <>
                <Button variant="outline" icon={XCircle} onClick={() => setReason('failed')}>{L('Signaler un échec', 'الإبلاغ عن فشل')}</Button>
                <Button variant="success" icon={CheckCircle2} onClick={() => setComplete(true)}>{L('Marquer terminée', 'تعيين كمنجزة')}</Button>
              </>
            )}
            {['failed', 'cancelled'].includes(op.status) && (
              <Button variant="outline" icon={RotateCcw} onClick={() => { opSetStatus(op.id, op.teamId ? 'assigned' : 'pending', 'Opération reprogrammée'); toast('success', L('Opération reprogrammée', 'تمت إعادة البرمجة')); }}>
                {L('Reprogrammer', 'إعادة البرمجة')}
              </Button>
            )}
            {['pending', 'assigned'].includes(op.status) && <Button variant="ghost" icon={Ban} onClick={() => setReason('cancelled')}>{L('Annuler', 'إلغاء')}</Button>}
            <Button variant="outline" icon={Pencil} onClick={() => setEdit(true)}>{L('Modifier', 'تعديل')}</Button>
            <Button variant="ghost" icon={Printer} onClick={() => window.print()}>{L('Imprimer', 'طباعة')}</Button>
            <Button variant="ghost" icon={Trash2} className="!text-red-600 hover:!bg-red-50" onClick={del} />
          </>
        }
      />

      <Card className="mb-4">
        <div className="flex items-center">
          {steps.map((s, i) => (
            <div key={s.key} className="flex flex-1 items-center last:flex-none">
              <div className="flex flex-col items-center gap-1">
                <span className={`inline-flex size-8 items-center justify-center rounded-full text-xs font-bold ${s.done ? (i === 3 ? endTone : 'bg-forest-600') + ' text-white' : 'bg-slate-100 text-slate-400'}`}>
                  {s.done ? <Check className="size-4" /> : i + 1}
                </span>
                <span className={`text-[11px] font-semibold whitespace-nowrap ${s.done ? 'text-slate-800' : 'text-slate-400'}`}>{s.label}</span>
              </div>
              {i < steps.length - 1 && <div className={`mx-2 mb-5 h-0.5 flex-1 rounded ${steps[i + 1].done ? 'bg-forest-500' : 'bg-slate-200'}`} />}
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader title={L('Détails de l’opération', 'تفاصيل العملية')} />
            <DetailGrid cols={3}>
              <DetailItem icon={Calendar} label={L('Date planifiée', 'التاريخ المبرمج')}>{fmtDate(op.scheduledDate)}</DetailItem>
              <DetailItem icon={Clock} label={L('Heure', 'الساعة')}>{op.scheduledTime}</DetailItem>
              <DetailItem icon={Flag} label={L('Priorité', 'الأولوية')}><StatusBadge map={PRIORITY} value={op.priority} dot={false} /></DetailItem>
              <DetailItem icon={MapPin} label={L('Zone', 'المنطقة')}>
                {zone ? <Link className="text-forest-700 hover:underline" to={`/zones/${zone.id}`}>{zone.code} — {zone.name}</Link> : '—'}
              </DetailItem>
              <DetailItem icon={Weight} label={L('Quantité estimée', 'الكمية المقدرة')}>{fmtKg(op.estimatedKg)}</DetailItem>
              <DetailItem icon={Weight} label={L('Quantité collectée', 'الكمية المجمعة')}>{op.collectedKg ? <span className="text-forest-700">{fmtKg(op.collectedKg)}</span> : '—'}</DetailItem>
              <DetailItem label={L('Créée le', 'أنشئت في')}>{fmtDateTime(op.createdAt)}</DetailItem>
              <DetailItem label={L('Terminée le', 'أنجزت في')}>{fmtDateTime(op.completedAt)}</DetailItem>
              <DetailItem label={L('Conteneurs du circuit', 'حاويات المسار')}>{containers.length}</DetailItem>
            </DetailGrid>
            {op.notes && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">📝 {op.notes}</p>}
          </Card>

          <Card padded={false}>
            <div className="p-5 pb-3">
              <CardHeader className="!mb-0" icon={MapPin} title={L('Circuit de collecte', 'مسار الجمع')} subtitle={L('Itinéraire indicatif entre les conteneurs de la zone (démo)', 'مسار تقريبي بين حاويات المنطقة (عرض)')} />
            </div>
            <div className="px-5 pb-5">
              <MapView height={320} zones={zone ? [zone] : []} containers={containers} routes={route} vehicles={vehicle && op.status === 'in_progress' ? [{ ...vehicle, lat: containers[0]?.lat ?? vehicle.lat, lng: containers[0]?.lng ?? vehicle.lng, color: team?.color }] : []} fitTo={zone ? [[zone.lat, zone.lng], ...containers.map((c) => [c.lat, c.lng] as [number, number])] : undefined} />
            </div>
          </Card>

          <Card>
            <CardHeader icon={Weight} title={L('Pesées liées', 'الأوزان المرتبطة')} subtitle={L('Enregistrements créés dans le module Déchets', 'السجلات المنشأة في وحدة النفايات')} />
            {records.length === 0 ? (
              <p className="text-sm text-slate-500">{L('Aucune pesée pour le moment. Elle sera créée à la clôture de l’opération.', 'لا يوجد وزن حاليا. سيتم إنشاؤه عند إنهاء العملية.')}</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {records.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span className="font-semibold">{r.reference}</span>
                    <span>{tl(WASTE_CATEGORY[r.category])}</span>
                    <span className="tabular-nums">{fmtKg(r.weightKg)}</span>
                    <StatusBadge map={DESTINATION} value={r.destination} />
                    <Link to="/waste" className="text-xs font-semibold text-forest-700 hover:underline">{L('Voir', 'عرض')}</Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader icon={Users} title={L('Ressources affectées', 'الموارد المخصصة')} actions={op.status !== 'completed' && <Button size="xs" variant="secondary" onClick={() => setAssign(true)}>{L('Modifier', 'تعديل')}</Button>} />
            {team ? (
              <div className="space-y-3">
                <Link to={`/teams/${team.id}`} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                  <span className="size-3 rounded-full" style={{ background: team.color }} />
                  <div>
                    <p className="text-sm font-semibold">{team.name}</p>
                    <p className="text-xs text-slate-500">{team.code} · {team.memberIds.length + 1} {L('membres', 'أعضاء')}</p>
                  </div>
                </Link>
                {vehicle && (
                  <Link to={`/fleet/${vehicle.id}`} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                    <Truck className="size-5 text-forest-700" />
                    <div>
                      <p className="text-sm font-semibold">{vehicle.code} · {vehicle.registration}</p>
                      <p className="text-xs text-slate-500">{vehicle.brand} {vehicle.model}</p>
                    </div>
                  </Link>
                )}
                {driver && (
                  <Link to={`/employees/${driver.id}`} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                    <Avatar name={fullName(driver)} size="sm" />
                    <div>
                      <p className="text-sm font-semibold">{fullName(driver)}</p>
                      <p className="text-xs text-slate-500">{L('Chauffeur', 'سائق')} · {driver.phone}</p>
                    </div>
                  </Link>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 p-4 text-center">
                <p className="text-sm font-medium text-amber-900">{L('Aucune équipe assignée', 'لم يتم إسناد أي فرقة')}</p>
                <Button size="sm" className="mt-2" icon={UserPlus} onClick={() => setAssign(true)}>{L('Assigner', 'إسناد')}</Button>
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title={L('Conteneurs à collecter', 'الحاويات المعنية')} subtitle={`${containers.length}`} />
            <ul className="scroll-thin max-h-64 space-y-1.5 overflow-y-auto">
              {containers.map((c) => (
                <li key={c.id}>
                  <Link to={`/containers/${c.id}`} className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-slate-50">
                    <span className="font-semibold">{c.code}</span>
                    <span className="truncate text-slate-500">{c.address}</span>
                    <Badge tone={c.fillLevel >= 85 ? 'red' : c.fillLevel >= 60 ? 'amber' : 'green'}>{c.fillLevel}%</Badge>
                  </Link>
                </li>
              ))}
              {containers.length === 0 && <li className="text-xs text-slate-400">—</li>}
            </ul>
          </Card>

          <Card>
            <CardHeader title={L('Historique', 'السجل')} />
            <Timeline items={op.history} />
          </Card>
        </div>
      </div>

      <OperationForm open={edit} onClose={() => setEdit(false)} operation={op} />
      <AssignModal op={assign ? op : null} onClose={() => setAssign(false)} />
      <CompleteModal op={complete ? op : null} onClose={() => setComplete(false)} />
      <ReasonModal
        open={!!reason}
        onClose={() => setReason(null)}
        danger
        title={reason === 'failed' ? L('Signaler un échec', 'الإبلاغ عن فشل') : L('Annuler l’opération', 'إلغاء العملية')}
        label={L('Motif', 'السبب')}
        confirmLabel={L('Confirmer', 'تأكيد')}
        onConfirm={(r) => {
          opSetStatus(op.id, reason!, r);
          toast('warning', reason === 'failed' ? L('Opération marquée échouée', 'تم تعيين العملية كفاشلة') : L('Opération annulée', 'تم إلغاء العملية'), r);
        }}
      />
    </>
  );
}
