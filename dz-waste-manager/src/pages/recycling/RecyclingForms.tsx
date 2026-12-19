import { useEffect, useState } from 'react';
import { Button, CheckboxGroup, Field, FormGrid, Input, Modal, Select, useFeedback, useForm } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import { newId, useData } from '../../store/DataStore';
import { enumOptions, useOptions } from '../../lib/options';
import { FACILITY_TYPE, RECYCLABLE, WASTE_CATEGORY, WILAYAS } from '../../data/constants';
import { fmtKg, fmtDZD } from '../../lib/format';
import { nextReference } from '../../lib/workflows';
import type { DemoState, Facility, InventoryItem, Reception, WasteCategory, Wilaya } from '../../types';

export function FacilityForm({ open, onClose, facility }: { open: boolean; onClose: () => void; facility?: Facility }) {
  const { L, tl } = useI18n();
  const { create, update } = useData();
  const { toast } = useFeedback();
  interface V { name: string; type: Facility['type']; wilaya: Wilaya; address: string; capacity: string; manager: string; phone: string; accepted: string[]; active: boolean }
  const init = (): V => ({ name: facility?.name ?? '', type: facility?.type ?? 'sorting_center', wilaya: facility?.wilaya ?? 'Alger', address: facility?.address ?? '', capacity: String(facility?.capacityTonsPerDay ?? 50), manager: facility?.manager ?? '', phone: facility?.phone ?? '', accepted: facility?.acceptedCategories ?? ['plastic', 'paper', 'cardboard'], active: facility?.active ?? true });
  const { values, set, errors, submit, reset } = useForm<V>(init(), (v) => ({
    name: v.name.trim().length < 4 ? L('Nom requis', 'الاسم مطلوب') : undefined,
    address: !v.address.trim() ? L('Adresse requise', 'العنوان مطلوب') : undefined,
    capacity: !(Number(v.capacity) > 0) ? L('Capacité invalide', 'سعة غير صالحة') : undefined,
    accepted: v.accepted.length === 0 ? L('Sélectionnez au moins une catégorie', 'اختر صنفا واحدا على الأقل') : undefined,
  }));
  useEffect(() => {
    if (open) reset(init());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, facility?.id]);
  const save = () =>
    submit((v) => {
      const w = WILAYAS.find((x) => x.name === v.wilaya)!;
      const data = { name: v.name.trim(), type: v.type, wilaya: v.wilaya, address: v.address.trim(), capacityTonsPerDay: Number(v.capacity), manager: v.manager.trim(), phone: v.phone.trim(), acceptedCategories: v.accepted as WasteCategory[], active: v.active };
      if (facility) update('facilities', facility.id, data);
      else create('facilities', { id: newId('fac'), ...data, lat: w.lat + (Math.random() - 0.5) * 0.05, lng: w.lng + (Math.random() - 0.5) * 0.05 });
      toast('success', facility ? L('Installation mise à jour', 'تم التحديث') : L('Installation ajoutée', 'تمت إضافة المنشأة'), data.name);
      onClose();
    });
  return (
    <Modal open={open} onClose={onClose} size="lg" title={facility ? L('Modifier l’installation', 'تعديل المنشأة') : L('Nouvelle installation de valorisation', 'منشأة تثمين جديدة')} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={save}>{L('Enregistrer', 'حفظ')}</Button></>}>
      <FormGrid>
        <Field label={L('Nom', 'الاسم')} required error={errors.name} className="sm:col-span-2"><Input value={values.name} onChange={(e) => set('name', e.target.value)} invalid={!!errors.name} /></Field>
        <Field label={L('Type', 'النوع')}><Select value={values.type} onChange={(e) => set('type', e.target.value as Facility['type'])} options={enumOptions(FACILITY_TYPE, tl)} /></Field>
        <Field label="Wilaya"><Select value={values.wilaya} onChange={(e) => set('wilaya', e.target.value as Wilaya)} options={WILAYAS.map((w) => ({ value: w.name, label: L(w.name, w.ar) }))} /></Field>
        <Field label={L('Adresse', 'العنوان')} required error={errors.address} className="sm:col-span-2"><Input value={values.address} onChange={(e) => set('address', e.target.value)} invalid={!!errors.address} /></Field>
        <Field label={L('Capacité (t/jour)', 'السعة (طن/يوم)')} error={errors.capacity}><Input type="number" value={values.capacity} onChange={(e) => set('capacity', e.target.value)} /></Field>
        <Field label={L('Responsable', 'المسؤول')}><Input value={values.manager} onChange={(e) => set('manager', e.target.value)} /></Field>
        <Field label={L('Téléphone', 'الهاتف')}><Input value={values.phone} onChange={(e) => set('phone', e.target.value)} dir="ltr" /></Field>
        <Field label={L('État', 'الحالة')}><Select value={values.active ? '1' : '0'} onChange={(e) => set('active', e.target.value === '1')} options={[{ value: '1', label: L('Active', 'نشطة') }, { value: '0', label: L('Inactive', 'غير نشطة') }]} /></Field>
      </FormGrid>
      <p className="label mt-4">{L('Catégories acceptées', 'الأصناف المقبولة')}</p>
      {errors.accepted && <p className="mb-1 text-xs text-red-600">{errors.accepted}</p>}
      <CheckboxGroup columns={3} options={enumOptions(WASTE_CATEGORY, tl)} value={values.accepted} onChange={(v) => set('accepted', v)} />
    </Modal>
  );
}

export function ReceptionForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { L, tl } = useI18n();
  const { state, create } = useData();
  const { toast } = useFeedback();
  const opts = useOptions();
  interface V { facilityId: string; category: WasteCategory; declared: string; vehicleId: string }
  const { values, set, errors, submit, reset } = useForm<V>({ facilityId: state.facilities[0]?.id ?? '', category: 'plastic', declared: '1200', vehicleId: '' }, (v) => ({
    facilityId: !v.facilityId ? L('Installation requise', 'المنشأة مطلوبة') : undefined,
    declared: !(Number(v.declared) > 0) ? L('Poids invalide', 'وزن غير صالح') : undefined,
  }));
  useEffect(() => {
    if (open) reset({ facilityId: state.facilities[0]?.id ?? '', category: 'plastic', declared: '1200', vehicleId: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return (
    <Modal open={open} onClose={onClose} title={L('Nouvelle réception de déchets', 'استلام نفايات جديد')} subtitle={L('Apport externe ou livraison hors circuit', 'إيداع خارجي')} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={() => submit((v) => {
      const r: Reception = { id: newId('rec'), reference: nextReference('REC-', state.receptions.map((x) => x.reference)), facilityId: v.facilityId, date: new Date().toISOString(), category: v.category, declaredKg: Number(v.declared), vehicleId: v.vehicleId || undefined, status: 'in_transit' };
      create('receptions', r);
      toast('success', L('Réception créée', 'تم إنشاء الاستلام'), r.reference);
      onClose();
    })}>{L('Créer', 'إنشاء')}</Button></>}>
      <FormGrid>
        <Field label={L('Installation', 'المنشأة')} required error={errors.facilityId} className="sm:col-span-2"><Select value={values.facilityId} onChange={(e) => set('facilityId', e.target.value)} options={opts.facilities} /></Field>
        <Field label={L('Catégorie', 'الصنف')}><Select value={values.category} onChange={(e) => set('category', e.target.value as WasteCategory)} options={enumOptions(WASTE_CATEGORY, tl)} /></Field>
        <Field label={L('Poids déclaré (kg)', 'الوزن المصرح (كغ)')} required error={errors.declared}><Input type="number" value={values.declared} onChange={(e) => set('declared', e.target.value)} /></Field>
        <Field label={L('Véhicule', 'المركبة')} className="sm:col-span-2"><Select value={values.vehicleId} onChange={(e) => set('vehicleId', e.target.value)} options={opts.vehicles} placeholder={L('— Apport externe —', '— إيداع خارجي —')} /></Field>
      </FormGrid>
    </Modal>
  );
}

export function WeighModal({ reception, onClose }: { reception: Reception | null; onClose: () => void }) {
  const { L, tl } = useI18n();
  const { update } = useData();
  const { toast } = useFeedback();
  const [gross, setGross] = useState('');
  const [tare, setTare] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (reception) {
      setTare('9500');
      setGross(String(reception.declaredKg + 9500));
      setErr('');
    }
  }, [reception]);
  const net = Number(gross) - Number(tare);
  return (
    <Modal open={!!reception} onClose={onClose} size="sm" title={L('Pesée à la réception', 'الوزن عند الاستلام')} subtitle={reception ? `${reception.reference} · ${tl(WASTE_CATEGORY[reception.category])} · ${L('déclaré', 'مصرح')} ${fmtKg(reception.declaredKg)}` : ''} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={() => {
      if (!(Number(gross) > 0 && Number(tare) >= 0) || net <= 0) return setErr(L('Poids brut doit être supérieur à la tare', 'الوزن الإجمالي يجب أن يكون أكبر من الفارغ'));
      update('receptions', reception!.id, { grossKg: Number(gross), tareKg: Number(tare), netKg: net, status: 'received' });
      toast('success', L('Pesée validée', 'تم اعتماد الوزن'), `${L('Net', 'الصافي')} : ${fmtKg(net)}`);
      onClose();
    }}>{L('Valider la pesée', 'اعتماد الوزن')}</Button></>}>
      <FormGrid>
        <Field label={L('Poids brut (kg)', 'الوزن الإجمالي (كغ)')}><Input type="number" value={gross} onChange={(e) => setGross(e.target.value)} /></Field>
        <Field label={L('Tare véhicule (kg)', 'وزن المركبة فارغة (كغ)')}><Input type="number" value={tare} onChange={(e) => setTare(e.target.value)} /></Field>
      </FormGrid>
      <div className="mt-4 rounded-lg bg-forest-50 p-4 text-center">
        <p className="text-xs text-forest-800">{L('Poids net', 'الوزن الصافي')}</p>
        <p className="text-2xl font-bold text-forest-900 tabular-nums">{fmtKg(Math.max(0, net))}</p>
        {reception && net > 0 && <p className="text-xs text-slate-500">{L('Écart vs déclaré', 'الفرق مع المصرح')} : {(((net - reception.declaredKg) / reception.declaredKg) * 100).toFixed(1)}%</p>}
      </div>
      {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
    </Modal>
  );
}

export const DEFAULT_PRICES: Record<WasteCategory, number> = { plastic: 32, paper: 12, cardboard: 14, glass: 6, metal: 55, organic: 3, household: 0, construction: 0, industrial: 0 };

export function addToInventory(s: DemoState, facilityId: string, material: WasteCategory, kg: number): InventoryItem[] {
  const existing = s.inventory.find((i) => i.facilityId === facilityId && i.material === material);
  if (existing) return s.inventory.map((i) => (i === existing ? { ...i, quantityKg: Math.max(0, i.quantityKg + kg), updatedAt: new Date().toISOString() } : i));
  return [...s.inventory, { id: newId('inv'), facilityId, material, quantityKg: Math.max(0, kg), pricePerKg: DEFAULT_PRICES[material], updatedAt: new Date().toISOString() }];
}

export function SortModal({ reception, onClose }: { reception: Reception | null; onClose: () => void }) {
  const { L, tl } = useI18n();
  const { mutate } = useData();
  const { toast } = useFeedback();
  const [qty, setQty] = useState<Partial<Record<WasteCategory, string>>>({});
  const [err, setErr] = useState('');
  const net = reception?.netKg ?? 0;
  useEffect(() => {
    if (!reception) return;
    const main = reception.category === 'household' ? 'plastic' : RECYCLABLE.includes(reception.category) ? reception.category : 'metal';
    const init: Partial<Record<WasteCategory, string>> = { [main]: String(Math.round(net * (reception.category === 'household' ? 0.15 : 0.82))) };
    if (reception.category === 'household') {
      init.cardboard = String(Math.round(net * 0.08));
      init.metal = String(Math.round(net * 0.03));
      init.organic = String(Math.round(net * 0.06));
    }
    setQty(init);
    setErr('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reception?.id]);
  const recovered = RECYCLABLE.reduce((s, m) => s + (Number(qty[m]) || 0), 0);
  const rejects = net - recovered;
  return (
    <Modal open={!!reception} onClose={onClose} size="md" title={L('Opération de tri', 'عملية الفرز')} subtitle={reception ? `${reception.reference} · ${tl(WASTE_CATEGORY[reception.category])} · ${L('net', 'صافي')} ${fmtKg(net)}` : ''} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button variant="success" onClick={() => {
      if (recovered <= 0) return setErr(L('Indiquez au moins une matière récupérée', 'أدخل مادة مسترجعة واحدة على الأقل'));
      if (rejects < 0) return setErr(L('Les quantités triées dépassent le poids net', 'الكميات المفرزة تتجاوز الوزن الصافي'));
      const r = reception!;
      const out = RECYCLABLE.filter((m) => Number(qty[m]) > 0).map((m) => ({ material: m, kg: Number(qty[m]) }));
      mutate((s) => {
        let inventory = s.inventory;
        out.forEach((o) => (inventory = addToInventory({ ...s, inventory }, r.facilityId, o.material, o.kg)));
        const date = new Date().toISOString();
        return {
          ...s,
          inventory,
          receptions: s.receptions.map((x) => (x.id === r.id ? { ...x, status: 'sorted', sortedAt: date, recovered: out, rejectsKg: rejects } : x)),
          movements: [...out.map((o) => ({ id: newId('mov'), date, facilityId: r.facilityId, material: o.material, kg: o.kg, kind: 'sorting' as const, reference: r.reference })), ...s.movements],
          activities: [{ id: newId('act'), date, module: 'recycling', action: 'sort', label: `${r.reference} — tri terminé : ${fmtKg(recovered)} récupérés` }, ...s.activities],
        };
      });
      toast('success', L('Tri enregistré', 'تم تسجيل الفرز'), L(`${fmtKg(recovered)} ajoutés à l’inventaire`, `تمت إضافة ${fmtKg(recovered)} إلى المخزون`));
      onClose();
    }}>{L('Valider le tri', 'اعتماد الفرز')}</Button></>}>
      <p className="mb-3 text-sm text-slate-600">{L('Saisissez les quantités de matières récupérées (kg) :', 'أدخل كميات المواد المسترجعة (كغ):')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {RECYCLABLE.map((m) => (
          <Field key={m} label={tl(WASTE_CATEGORY[m])}>
            <div className="flex items-center gap-2"><span className="size-3 shrink-0 rounded-full" style={{ background: WASTE_CATEGORY[m].color }} /><Input type="number" min={0} value={qty[m] ?? ''} onChange={(e) => setQty((q) => ({ ...q, [m]: e.target.value }))} placeholder="0" /></div>
          </Field>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
        <div className="rounded-lg bg-slate-50 p-2"><p className="text-slate-500">{L('Net entrant', 'الصافي الداخل')}</p><p className="font-bold">{fmtKg(net)}</p></div>
        <div className="rounded-lg bg-forest-50 p-2"><p className="text-forest-800">{L('Récupéré', 'المسترجع')}</p><p className="font-bold text-forest-900">{fmtKg(recovered)} ({net ? Math.round((recovered / net) * 100) : 0}%)</p></div>
        <div className={`rounded-lg p-2 ${rejects < 0 ? 'bg-red-50 text-red-700' : 'bg-slate-50'}`}><p className="text-slate-500">{L('Refus / CET', 'المرفوض')}</p><p className="font-bold">{fmtKg(rejects)}</p></div>
      </div>
      {err && <p className="mt-2 text-xs font-medium text-red-600">{err}</p>}
    </Modal>
  );
}

export function SaleModal({ item, onClose }: { item: InventoryItem | null; onClose: () => void }) {
  const { L, tl } = useI18n();
  const { state, mutate } = useData();
  const { toast } = useFeedback();
  const [kg, setKg] = useState('');
  const [price, setPrice] = useState('');
  const [buyer, setBuyer] = useState('');
  const [kind, setKind] = useState<'sale' | 'transfer'>('sale');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (item) {
      setKg(String(Math.round(item.quantityKg / 2)));
      setPrice(String(item.pricePerKg));
      setBuyer('Plasti-Recup SARL (fictif)');
      setKind('sale');
      setErr('');
    }
  }, [item]);
  const amount = (Number(kg) || 0) * (Number(price) || 0);
  return (
    <Modal open={!!item} onClose={onClose} size="sm" title={L('Sortie de stock', 'إخراج من المخزون')} subtitle={item ? `${tl(WASTE_CATEGORY[item.material])} · ${state.facilities.find((f) => f.id === item.facilityId)?.name} · ${L('stock', 'المخزون')} ${fmtKg(item.quantityKg)}` : ''} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={() => {
      const n = Number(kg);
      if (!(n > 0) || n > item!.quantityKg) return setErr(L('Quantité invalide ou supérieure au stock', 'كمية غير صالحة أو أكبر من المخزون'));
      const it = item!;
      mutate((s) => ({
        ...s,
        inventory: addToInventory(s, it.facilityId, it.material, -n),
        movements: [{ id: newId('mov'), date: new Date().toISOString(), facilityId: it.facilityId, material: it.material, kg: -n, kind, reference: nextReference(kind === 'sale' ? 'VTE-' : 'TRF-', s.movements.map((m) => m.reference)), buyer: buyer || undefined, amount: kind === 'sale' ? Math.round(amount) : undefined }, ...s.movements],
      }));
      toast('success', kind === 'sale' ? L('Vente enregistrée', 'تم تسجيل البيع') : L('Transfert enregistré', 'تم تسجيل التحويل'), kind === 'sale' ? fmtDZD(amount) : fmtKg(n));
      onClose();
    }}>{L('Valider', 'اعتماد')}</Button></>}>
      <FormGrid>
        <Field label={L('Type de sortie', 'نوع الإخراج')} className="sm:col-span-2"><Select value={kind} onChange={(e) => setKind(e.target.value as 'sale' | 'transfer')} options={[{ value: 'sale', label: L('Vente à un recycleur', 'بيع لمرسكل') }, { value: 'transfer', label: L('Transfert vers une autre installation', 'تحويل إلى منشأة أخرى') }]} /></Field>
        <Field label={L('Quantité (kg)', 'الكمية (كغ)')} error={err}><Input type="number" value={kg} onChange={(e) => setKg(e.target.value)} invalid={!!err} /></Field>
        {kind === 'sale' && <Field label={L('Prix (DZD/kg)', 'السعر (دج/كغ)')}><Input type="number" step="0.5" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>}
        <Field label={kind === 'sale' ? L('Acheteur', 'المشتري') : L('Destination', 'الوجهة')} className="sm:col-span-2"><Input value={buyer} onChange={(e) => setBuyer(e.target.value)} /></Field>
      </FormGrid>
      {kind === 'sale' && <p className="mt-3 rounded-lg bg-forest-50 p-3 text-sm text-forest-900">{L('Montant', 'المبلغ')} : <b>{fmtDZD(amount)}</b></p>}
    </Modal>
  );
}
