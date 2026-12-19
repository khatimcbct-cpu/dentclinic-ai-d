import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Plus, Send, Trash2, Weight, Recycle, Scale, Layers, CalendarDays } from 'lucide-react';
import { Badge, Button, Card, CardHeader, DataTable, Field, FilterSelect, FormGrid, IconButton, Input, KpiCard, Modal, PageHeader, SearchBar, Select, StatusBadge, Textarea, Toolbar, useFeedback, useForm, type Column } from '../../components/ui';
import { Bars, Donut } from '../../components/charts/Charts';
import { useI18n } from '../../i18n/I18nContext';
import { newId, useData, useLookups } from '../../store/DataStore';
import { enumOptions, useOptions } from '../../lib/options';
import { DESTINATION, FACILITY_TYPE, WASTE_CATEGORY } from '../../data/constants';
import { fmtDateTime, fmtKg, fmtNumber, fmtTons, fmtWeight, pct, ymdOffset, todayYmd } from '../../lib/format';
import { exportCsv } from '../../lib/csv';
import { nextReference, useWorkflows } from '../../lib/workflows';
import type { WasteCategory, WasteRecord } from '../../types';

function WasteForm({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (w: WasteRecord) => void }) {
  const { L, tl } = useI18n();
  const { state, create, log } = useData();
  const { toast } = useFeedback();
  const opts = useOptions();
  interface V { date: string; time: string; category: WasteCategory; weight: string; unit: 'kg' | 't'; zoneId: string; containerId: string; vehicleId: string; destination: WasteRecord['destination']; notes: string }
  const init = (): V => ({ date: todayYmd(), time: new Date().toTimeString().slice(0, 5), category: 'plastic', weight: '850', unit: 'kg', zoneId: '', containerId: '', vehicleId: '', destination: 'pending', notes: '' });
  const { values, set, errors, submit, reset } = useForm<V>(init(), (v) => ({
    weight: !(Number(v.weight) > 0) ? L('Poids invalide', 'وزن غير صالح') : (v.unit === 't' ? Number(v.weight) * 1000 : Number(v.weight)) > 60000 ? L('Maximum 60 t par pesée', 'الحد الأقصى 60 طن') : undefined,
    zoneId: !v.zoneId ? L('Zone requise', 'المنطقة مطلوبة') : undefined,
  }));
  useEffect(() => {
    if (open) reset(init());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const kg = values.unit === 't' ? Number(values.weight) * 1000 : Number(values.weight);
  const containers = state.containers.filter((c) => c.zoneId === values.zoneId);
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={L('Enregistrer des déchets collectés', 'تسجيل النفايات المجمعة')}
      subtitle={L('Étape 1 du circuit de valorisation : classification et pesée', 'المرحلة 1: التصنيف والوزن')}
      footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={() => submit((v) => {
        const team = state.teams.find((t) => t.zoneIds.includes(v.zoneId));
        const w: WasteRecord = { id: newId('wst'), reference: nextReference('PES-', state.wasteRecords.map((x) => x.reference)), date: new Date(`${v.date}T${v.time}`).toISOString(), category: v.category, weightKg: Math.round(kg), zoneId: v.zoneId, containerId: v.containerId || undefined, vehicleId: v.vehicleId || undefined, teamId: team?.id, destination: v.destination, notes: v.notes.trim() || undefined };
        create('wasteRecords', w);
        log({ module: 'waste', action: 'create', label: `${w.reference} — ${fmtKg(w.weightKg)} de ${WASTE_CATEGORY[w.category].fr}` });
        toast('success', L('Pesée enregistrée', 'تم تسجيل الوزن'), `${w.reference} · ${fmtWeight(w.weightKg)}`);
        onCreated(w);
        onClose();
      })}>{L('Enregistrer la pesée', 'تسجيل الوزن')}</Button></>}
    >
      <p className="label">{L('Catégorie de déchets', 'صنف النفايات')}</p>
      <div className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
        {(Object.keys(WASTE_CATEGORY) as WasteCategory[]).map((c) => (
          <button key={c} type="button" onClick={() => set('category', c)} className={`rounded-lg border p-2 text-center text-[11px] font-semibold transition ${values.category === c ? 'border-forest-500 bg-forest-50 ring-2 ring-forest-500/15' : 'border-slate-200 hover:bg-slate-50'}`}>
            <span className="mx-auto mb-1 block size-3 rounded-full" style={{ background: WASTE_CATEGORY[c].color }} />
            {tl(WASTE_CATEGORY[c])}
          </button>
        ))}
      </div>
      <FormGrid cols={3}>
        <Field label={L('Poids', 'الوزن')} required error={errors.weight}>
          <div className="flex gap-1">
            <Input type="number" step="any" value={values.weight} onChange={(e) => set('weight', e.target.value)} invalid={!!errors.weight} />
            <select value={values.unit} onChange={(e) => set('unit', e.target.value as 'kg' | 't')} className="input w-20"><option value="kg">kg</option><option value="t">t</option></select>
          </div>
        </Field>
        <Field label={L('Date', 'التاريخ')}><Input type="date" value={values.date} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field label={L('Heure', 'الساعة')}><Input type="time" value={values.time} onChange={(e) => set('time', e.target.value)} /></Field>
        <Field label={L('Zone de provenance', 'منطقة المصدر')} required error={errors.zoneId}><Select value={values.zoneId} onChange={(e) => { set('zoneId', e.target.value); set('containerId', ''); }} options={opts.zones} placeholder="—" invalid={!!errors.zoneId} /></Field>
        <Field label={L('Conteneur', 'الحاوية')}><Select value={values.containerId} onChange={(e) => set('containerId', e.target.value)} options={containers.map((c) => ({ value: c.id, label: `${c.code} — ${c.address}` }))} placeholder="—" /></Field>
        <Field label={L('Véhicule', 'المركبة')}><Select value={values.vehicleId} onChange={(e) => set('vehicleId', e.target.value)} options={opts.vehicles} placeholder="—" /></Field>
        <Field label={L('Destination', 'الوجهة')}><Select value={values.destination} onChange={(e) => set('destination', e.target.value as WasteRecord['destination'])} options={enumOptions(DESTINATION, tl)} /></Field>
        <Field label={L('Observations', 'ملاحظات')} className="sm:col-span-2"><Textarea value={values.notes} onChange={(e) => set('notes', e.target.value)} className="!min-h-[42px]" /></Field>
      </FormGrid>
      {kg > 0 && <p className="mt-3 text-xs text-slate-500">= <b>{fmtKg(kg)}</b> · <b>{fmtTons(kg, 3)}</b></p>}
    </Modal>
  );
}

export function SendToFacilityModal({ record, onClose }: { record: WasteRecord | null; onClose: () => void }) {
  const { L, tl } = useI18n();
  const { state } = useData();
  const { sendToFacility } = useWorkflows();
  const { toast } = useFeedback();
  const [facilityId, setFacilityId] = useState('');
  const compatible = record ? state.facilities.filter((f) => f.active && f.acceptedCategories.includes(record.category)) : [];
  useEffect(() => {
    if (record) setFacilityId(compatible.find((f) => f.type !== 'cet')?.id ?? compatible[0]?.id ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record?.id]);
  return (
    <Modal
      open={!!record}
      onClose={onClose}
      title={L('Envoyer vers une installation', 'إرسال إلى منشأة')}
      subtitle={record ? `${record.reference} · ${tl(WASTE_CATEGORY[record.category])} · ${fmtWeight(record.weightKg)}` : ''}
      footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button icon={Send} disabled={!facilityId} onClick={() => { sendToFacility(record!.id, facilityId); toast('success', L('Envoi enregistré', 'تم تسجيل الإرسال'), L('Une réception « en transit » a été créée dans le module Recyclage', 'تم إنشاء استلام « في الطريق » في وحدة الرسكلة')); onClose(); }}>{L('Confirmer l’envoi', 'تأكيد الإرسال')}</Button></>}
    >
      <p className="mb-3 text-sm text-slate-600">{L('Installations acceptant cette catégorie :', 'المنشآت التي تقبل هذا الصنف:')}</p>
      <div className="space-y-2">
        {compatible.map((f) => (
          <label key={f.id} className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 ${facilityId === f.id ? 'border-forest-500 bg-forest-50' : 'border-slate-200 hover:bg-slate-50'}`}>
            <input type="radio" className="accent-forest-700" checked={facilityId === f.id} onChange={() => setFacilityId(f.id)} />
            <div className="flex-1"><p className="text-sm font-semibold">{f.name}</p><p className="text-xs text-slate-500">{f.wilaya} · {f.capacityTonsPerDay} t/j</p></div>
            <StatusBadge map={FACILITY_TYPE} value={f.type} dot={false} />
          </label>
        ))}
        {compatible.length === 0 && <p className="text-sm text-red-600">{L('Aucune installation compatible', 'لا توجد منشأة متوافقة')}</p>}
      </div>
    </Modal>
  );
}

export default function WastePage() {
  const { L, tl } = useI18n();
  const { state, remove } = useData();
  const lk = useLookups();
  const opts = useOptions();
  const { confirm, toast } = useFeedback();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [dest, setDest] = useState('');
  const [zone, setZone] = useState('');
  const [from, setFrom] = useState(ymdOffset(-30));
  const [to, setTo] = useState(todayYmd());
  const [form, setForm] = useState(false);
  const [sending, setSending] = useState<WasteRecord | null>(null);

  const rows = useMemo(
    () =>
      state.wasteRecords.filter((w) => {
        const d = w.date.slice(0, 10);
        if (from && d < from) return false;
        if (to && d > to) return false;
        if (cat && w.category !== cat) return false;
        if (dest && w.destination !== dest) return false;
        if (zone && w.zoneId !== zone) return false;
        if (q && !`${w.reference} ${lk.zones.get(w.zoneId)?.commune}`.toLowerCase().includes(q.toLowerCase())) return false;
        return true;
      }),
    [state.wasteRecords, from, to, cat, dest, zone, q, lk],
  );
  const total = rows.reduce((s, w) => s + w.weightKg, 0);
  const valorized = rows.filter((w) => w.destination === 'recycling' || w.destination === 'composting').reduce((s, w) => s + w.weightKg, 0);
  const byCat = (Object.keys(WASTE_CATEGORY) as WasteCategory[]).map((c) => ({ key: c, name: tl(WASTE_CATEGORY[c]), color: WASTE_CATEGORY[c].color, value: Math.round(rows.filter((w) => w.category === c).reduce((s, w) => s + w.weightKg, 0) / 100) / 10 }));
  const byDest = (Object.keys(DESTINATION) as WasteRecord['destination'][]).map((d) => ({ name: tl(DESTINATION[d]), value: rows.filter((w) => w.destination === d).reduce((s, w) => s + w.weightKg, 0), color: { landfill: '#94a3b8', recycling: '#1b5538', composting: '#65a30d', pending: '#f59e0b' }[d] }));
  const pending = state.wasteRecords.filter((w) => w.destination === 'pending');

  const columns: Column<WasteRecord>[] = [
    { key: 'ref', header: L('Pesée', 'الوزن'), sortValue: (w) => w.reference, render: (w) => <span className="font-semibold">{w.reference}</span> },
    { key: 'date', header: L('Date', 'التاريخ'), sortValue: (w) => w.date, render: (w) => <span className="whitespace-nowrap text-xs">{fmtDateTime(w.date)}</span> },
    { key: 'cat', header: L('Catégorie', 'الصنف'), sortValue: (w) => w.category, render: (w) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span className="size-2.5 rounded-full" style={{ background: WASTE_CATEGORY[w.category].color }} />{tl(WASTE_CATEGORY[w.category])}</span> },
    { key: 'kg', header: L('Poids (kg)', 'الوزن (كغ)'), sortValue: (w) => w.weightKg, render: (w) => <span className="font-semibold tabular-nums">{fmtNumber(w.weightKg)}</span> },
    { key: 't', header: L('Tonnes', 'طن'), hideOnMobile: true, render: (w) => <span className="tabular-nums text-slate-500">{fmtNumber(w.weightKg / 1000, 3)}</span> },
    { key: 'zone', header: L('Provenance', 'المصدر'), hideOnMobile: true, render: (w) => <span className="text-xs">{lk.zones.get(w.zoneId)?.commune ?? '—'}{w.operationId && <Link to={`/operations/${w.operationId}`} className="ms-1 text-forest-700 hover:underline">({lk.operations.get(w.operationId)?.reference})</Link>}</span> },
    { key: 'dest', header: L('Destination', 'الوجهة'), render: (w) => <div><StatusBadge map={DESTINATION} value={w.destination} />{w.facilityId && <p className="mt-0.5 max-w-44 truncate text-[11px] text-slate-500">{lk.facilities.get(w.facilityId)?.name}</p>}</div> },
    {
      key: 'a',
      header: '',
      render: (w) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {w.destination === 'pending' && <Button size="xs" variant="secondary" icon={Send} onClick={() => setSending(w)}>{L('Orienter', 'توجيه')}</Button>}
          <IconButton icon={Trash2} label={L('Supprimer', 'حذف')} className="hover:!bg-red-50 hover:!text-red-600" onClick={async () => { if (await confirm({ title: L('Supprimer la pesée ?', 'حذف الوزن؟'), message: w.reference, danger: true, confirmLabel: L('Supprimer', 'حذف') })) { remove('wasteRecords', w.id); toast('success', L('Pesée supprimée', 'تم الحذف')); } }} />
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        icon={Weight}
        title={L('Gestion des déchets', 'تسيير النفايات')}
        subtitle={L('Enregistrements de collecte, quantités, catégories et orientation', 'سجلات الجمع، الكميات، الأصناف والتوجيه')}
        actions={
          <>
            <Button variant="outline" icon={Download} onClick={() => { exportCsv(`dechets_${from}_${to}`, rows, [{ header: 'Référence', value: (w) => w.reference }, { header: 'Date', value: (w) => w.date.slice(0, 16).replace('T', ' ') }, { header: 'Catégorie', value: (w) => WASTE_CATEGORY[w.category].fr }, { header: 'Poids (kg)', value: (w) => w.weightKg }, { header: 'Poids (t)', value: (w) => (w.weightKg / 1000).toFixed(3).replace('.', ',') }, { header: 'Zone', value: (w) => lk.zones.get(w.zoneId)?.name }, { header: 'Wilaya', value: (w) => lk.zones.get(w.zoneId)?.wilaya }, { header: 'Destination', value: (w) => DESTINATION[w.destination].fr }, { header: 'Installation', value: (w) => lk.facilities.get(w.facilityId ?? '')?.name }]); toast('success', L('Export CSV généré', 'تم التصدير'), L(`${rows.length} lignes`, `${rows.length} سطر`)); }}>CSV</Button>
            <Button icon={Plus} onClick={() => setForm(true)}>{L('Enregistrer une pesée', 'تسجيل وزن')}</Button>
          </>
        }
      />
      {pending.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <Send className="size-4" />
          <span className="flex-1">{L(`${pending.length} pesée(s) recyclable(s) en attente d’orientation vers une installation.`, `${pending.length} وزن(ات) في انتظار التوجيه.`)}</span>
          <Button size="sm" variant="outline" onClick={() => setDest('pending')}>{L('Afficher', 'عرض')}</Button>
        </div>
      )}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label={L('Tonnage de la période', 'حمولة الفترة')} value={fmtTons(total)} icon={Scale} hint={`${fmtNumber(total)} kg`} />
        <KpiCard label={L('Pesées', 'عدد الأوزان')} value={fmtNumber(rows.length)} icon={Layers} accent="blue" hint={L(`moy. ${fmtWeight(rows.length ? total / rows.length : 0)}`, `متوسط ${fmtWeight(rows.length ? total / rows.length : 0)}`)} />
        <KpiCard label={L('Valorisé', 'المثمن')} value={fmtTons(valorized)} icon={Recycle} accent="teal" hint={`${pct(valorized, total).toFixed(1)}%`} />
        <KpiCard label={L('Enfoui (CET)', 'المردوم')} value={fmtTons(rows.filter((w) => w.destination === 'landfill').reduce((s, w) => s + w.weightKg, 0))} icon={Trash2} accent="slate" />
      </div>
      <div className="mb-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title={L('Statistiques par catégorie', 'إحصائيات حسب الصنف')} subtitle={L('Tonnes sur la période sélectionnée', 'أطنان خلال الفترة المحددة')} />
          <Bars data={byCat} xKey="name" horizontal series={[{ key: 'value', name: L('Tonnes', 'طن'), color: '#226944' }]} height={300} />
        </Card>
        <Card>
          <CardHeader title={L('Répartition par destination', 'التوزيع حسب الوجهة')} />
          <Donut data={byDest} height={200} legend centerValue={`${pct(valorized, total).toFixed(0)}%`} centerLabel={L('valorisé', 'مثمن')} format={(v) => fmtWeight(v)} />
        </Card>
      </div>
      <Toolbar>
        <SearchBar value={q} onChange={setQ} placeholder={L('Référence, commune…', 'المرجع، البلدية…')} />
        <FilterSelect value={cat} onChange={setCat} allLabel={L('Toutes catégories', 'كل الأصناف')} options={enumOptions(WASTE_CATEGORY, tl)} />
        <FilterSelect value={dest} onChange={setDest} allLabel={L('Toutes destinations', 'كل الوجهات')} options={enumOptions(DESTINATION, tl)} />
        <FilterSelect value={zone} onChange={setZone} allLabel={L('Toutes zones', 'كل المناطق')} options={opts.zones} />
        <div className="flex items-center gap-1.5">
          <CalendarDays className="size-4 text-slate-400" />
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="input w-auto" />
          <span className="text-slate-400">→</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="input w-auto" />
        </div>
        <Badge tone="gray">{L('Historique disponible : 6 mois', 'السجل المتاح: 6 أشهر')}</Badge>
      </Toolbar>
      <DataTable rows={rows} columns={columns} rowKey={(w) => w.id} initialSort={{ key: 'date', dir: 'desc' }} />
      <WasteForm open={form} onClose={() => setForm(false)} onCreated={(w) => { if (w.destination === 'pending' && ['plastic', 'paper', 'cardboard', 'glass', 'metal', 'organic'].includes(w.category)) setSending(w); }} />
      <SendToFacilityModal record={sending} onClose={() => setSending(null)} />
    </>
  );
}
