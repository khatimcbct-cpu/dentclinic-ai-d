import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, MessageSquareWarning, Pencil, Phone, Play, Trash2, Users, XCircle, MapPin, Calendar, Radio, ImageOff, ClipboardList } from 'lucide-react';
import { Button, Card, CardHeader, DetailGrid, DetailItem, EmptyState, Field, Modal, PageHeader, Select, StatusBadge, Textarea, Timeline, useFeedback } from '../../components/ui';
import { MapView } from '../../components/map/MapView';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { useOptions } from '../../lib/options';
import { useWorkflows } from '../../lib/workflows';
import { COMPLAINT_CATEGORY, COMPLAINT_CHANNEL, COMPLAINT_STATUS, PRIORITY } from '../../data/constants';
import { fmtDateTime, fullName } from '../../lib/format';
import type { ComplaintStatus } from '../../types';
import { ComplaintForm } from './ComplaintForm';

export default function ComplaintDetail() {
  const { id } = useParams();
  const { L, tl } = useI18n();
  const { state, remove } = useData();
  const lk = useLookups();
  const opts = useOptions();
  const navigate = useNavigate();
  const { confirm, toast } = useFeedback();
  const { complaintUpdate, complaintStatus } = useWorkflows();
  const [edit, setEdit] = useState(false);
  const [assign, setAssign] = useState(false);
  const [teamId, setTeamId] = useState('');
  const [resolve, setResolve] = useState<ComplaintStatus | null>(null);
  const [note, setNote] = useState('');
  const c = state.complaints.find((x) => x.id === id);
  useEffect(() => {
    if (c) setTeamId(c.teamId ?? state.zones.find((z) => z.id === c.zoneId)?.teamIds[0] ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c?.id, assign]);
  if (!c) return <Card><EmptyState title={L('Réclamation introuvable', 'الشكوى غير موجودة')} action={<Button onClick={() => navigate('/complaints')}>{L('Retour', 'رجوع')}</Button>} /></Card>;
  const zone = lk.zones.get(c.zoneId);
  const team = lk.teams.get(c.teamId ?? '');
  const steps: ComplaintStatus[] = ['new', 'assigned', 'in_progress', 'resolved'];
  const idx = c.status === 'rejected' ? -1 : steps.indexOf(c.status);

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: L('Réclamations', 'الشكاوى'), to: '/complaints' }, { label: c.reference }]}
        icon={MessageSquareWarning}
        title={<span className="flex flex-wrap items-center gap-2">{tl(COMPLAINT_CATEGORY[c.category])} <StatusBadge map={COMPLAINT_STATUS} value={c.status} /></span>}
        subtitle={`${c.reference} · ${c.address}`}
        actions={
          <>
            {(c.status === 'new' || c.status === 'assigned') && <Button variant={c.status === 'new' ? 'primary' : 'outline'} icon={Users} onClick={() => setAssign(true)}>{c.status === 'new' ? L('Assigner une équipe', 'إسناد فرقة') : L('Réassigner', 'إعادة الإسناد')}</Button>}
            {c.status === 'assigned' && <Button icon={Play} onClick={() => { complaintStatus(c.id, 'in_progress', 'Équipe en route'); toast('info', L('Intervention démarrée', 'بدأ التدخل')); }}>{L('Démarrer l’intervention', 'بدء التدخل')}</Button>}
            {c.status === 'in_progress' && <Button variant="success" icon={CheckCircle2} onClick={() => { setNote(''); setResolve('resolved'); }}>{L('Marquer résolue', 'تعيين كمحلولة')}</Button>}
            {c.status === 'new' && <Button variant="ghost" icon={XCircle} onClick={() => { setNote(''); setResolve('rejected'); }}>{L('Rejeter', 'رفض')}</Button>}
            {(c.status === 'resolved' || c.status === 'rejected') && <Button variant="outline" onClick={() => { complaintUpdate(c.id, { status: 'new', teamId: undefined }, 'Réclamation réouverte'); toast('info', L('Réclamation réouverte', 'تمت إعادة فتح الشكوى')); }}>{L('Réouvrir', 'إعادة فتح')}</Button>}
            <Button variant="outline" icon={Pencil} onClick={() => setEdit(true)}>{L('Modifier', 'تعديل')}</Button>
            <Button variant="ghost" icon={Trash2} className="!text-red-600 hover:!bg-red-50" onClick={async () => { if (await confirm({ title: L('Supprimer la réclamation ?', 'حذف الشكوى؟'), message: c.reference, danger: true, confirmLabel: L('Supprimer', 'حذف') })) { remove('complaints', c.id); toast('success', L('Réclamation supprimée', 'تم الحذف')); navigate('/complaints'); } }} />
          </>
        }
      />
      <Card className="mb-4">
        {c.status === 'rejected' ? (
          <p className="text-sm font-medium text-slate-600">{L('Cette réclamation a été rejetée.', 'تم رفض هذه الشكوى.')}</p>
        ) : (
          <div className="flex items-center">
            {steps.map((s, i) => (
              <div key={s} className="flex flex-1 items-center last:flex-none">
                <div className="flex flex-col items-center gap-1">
                  <span className={`inline-flex size-8 items-center justify-center rounded-full text-xs font-bold ${i <= idx ? 'bg-forest-600 text-white' : 'bg-slate-100 text-slate-400'}`}>{i <= idx ? '✓' : i + 1}</span>
                  <span className={`text-[11px] font-semibold whitespace-nowrap ${i <= idx ? 'text-slate-800' : 'text-slate-400'}`}>{tl(COMPLAINT_STATUS[s])}</span>
                </div>
                {i < steps.length - 1 && <div className={`mx-2 mb-5 h-0.5 flex-1 ${i < idx ? 'bg-forest-500' : 'bg-slate-200'}`} />}
              </div>
            ))}
          </div>
        )}
      </Card>
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader title={L('Détails du signalement', 'تفاصيل البلاغ')} />
            <p className="mb-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">« {c.description} »</p>
            <DetailGrid cols={3}>
              <DetailItem icon={Users} label={L('Citoyen', 'المواطن')}>{c.citizenName}</DetailItem>
              <DetailItem icon={Phone} label={L('Téléphone', 'الهاتف')}><span dir="ltr">{c.citizenPhone}</span></DetailItem>
              <DetailItem icon={Radio} label={L('Canal', 'القناة')}>{tl(COMPLAINT_CHANNEL[c.channel])}</DetailItem>
              <DetailItem icon={Calendar} label={L('Reçue le', 'تاريخ الاستلام')}>{fmtDateTime(c.createdAt)}</DetailItem>
              <DetailItem label={L('Priorité', 'الأولوية')}><StatusBadge map={PRIORITY} value={c.priority} dot={false} /></DetailItem>
              <DetailItem label={L('Résolue le', 'تاريخ الحل')}>{fmtDateTime(c.resolvedAt)}</DetailItem>
              <DetailItem icon={MapPin} label={L('Zone', 'المنطقة')}>{zone ? <Link className="text-forest-700 hover:underline" to={`/zones/${zone.id}`}>{zone.code} — {zone.commune}</Link> : '—'}</DetailItem>
              <DetailItem label={L('Équipe responsable', 'الفرقة المسؤولة')}>{team ? <Link className="text-forest-700 hover:underline" to={`/teams/${team.id}`}>{team.name}</Link> : '—'}</DetailItem>
              <DetailItem label={L('Chef d’équipe', 'رئيس الفرقة')}>{team ? fullName(lk.employees.get(team.supervisorId ?? '')) : '—'}</DetailItem>
            </DetailGrid>
          </Card>
          <Card padded={false}>
            <div className="p-5"><MapView height={300} zones={zone ? [zone] : []} complaints={[c]} containers={state.containers.filter((x) => x.zoneId === c.zoneId)} fitTo={[[c.lat, c.lng]]} /></div>
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title={L('Photo jointe', 'الصورة المرفقة')} />
            {c.photo ? <img src={c.photo} alt="" className="w-full rounded-lg border border-slate-200 object-cover" /> : (
              <div className="flex flex-col items-center gap-2 rounded-lg bg-slate-50 py-8 text-sm text-slate-400"><ImageOff className="size-8" />{L('Aucune photo', 'لا توجد صورة')}<Button size="xs" variant="outline" onClick={() => setEdit(true)}>{L('Ajouter une photo', 'إضافة صورة')}</Button></div>
            )}
          </Card>
          <Card>
            <CardHeader icon={ClipboardList} title={L('Historique de résolution', 'سجل المعالجة')} />
            <Timeline items={c.history} />
          </Card>
        </div>
      </div>
      <Modal open={assign} onClose={() => setAssign(false)} size="sm" title={L('Assigner une équipe responsable', 'إسناد فرقة مسؤولة')} subtitle={c.reference} footer={<><Button variant="outline" onClick={() => setAssign(false)}>{L('Annuler', 'إلغاء')}</Button><Button disabled={!teamId} onClick={() => { const t = lk.teams.get(teamId)!; complaintUpdate(c.id, { teamId, status: 'assigned' }, `Assignée à ${t.name}`); toast('success', L('Équipe assignée', 'تم إسناد الفرقة'), t.name); setAssign(false); }}>{L('Assigner', 'إسناد')}</Button></>}>
        <Field label={L('Équipe', 'الفرقة')} hint={L('Suggestion : équipe de la zone', 'اقتراح: فرقة المنطقة')}><Select value={teamId} onChange={(e) => setTeamId(e.target.value)} options={opts.teams} placeholder="—" /></Field>
      </Modal>
      <Modal open={!!resolve} onClose={() => setResolve(null)} size="sm" title={resolve === 'resolved' ? L('Résoudre la réclamation', 'حل الشكوى') : L('Rejeter la réclamation', 'رفض الشكوى')} footer={<><Button variant="outline" onClick={() => setResolve(null)}>{L('Annuler', 'إلغاء')}</Button><Button variant={resolve === 'resolved' ? 'success' : 'danger'} onClick={() => { complaintStatus(c.id, resolve!, note.trim() || undefined); toast('success', resolve === 'resolved' ? L('Réclamation résolue', 'تم حل الشكوى') : L('Réclamation rejetée', 'تم رفض الشكوى'), L('Le citoyen sera notifié (SMS simulé)', 'سيتم إشعار المواطن (رسالة محاكاة)')); setResolve(null); }}>{L('Confirmer', 'تأكيد')}</Button></>}>
        <Field label={resolve === 'resolved' ? L('Compte rendu d’intervention', 'تقرير التدخل') : L('Motif du rejet', 'سبب الرفض')}><Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={resolve === 'resolved' ? L('Ex. Bac vidé et zone nettoyée', 'مثال: تم إفراغ الحاوية وتنظيف المكان') : ''} /></Field>
      </Modal>
      <ComplaintForm open={edit} onClose={() => setEdit(false)} complaint={c} />
    </>
  );
}
