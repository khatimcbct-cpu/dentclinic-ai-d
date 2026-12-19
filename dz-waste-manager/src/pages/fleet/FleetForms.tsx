import { useEffect } from 'react';
import { Button, Field, FormGrid, FormSection, Input, Modal, Select, Textarea, useFeedback, useForm } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import { newId, useData } from '../../store/DataStore';
import { enumOptions, useOptions } from '../../lib/options';
import { FUEL_TYPE, MAINTENANCE_TYPE, VEHICLE_STATUS, VEHICLE_TYPE, WILAYAS } from '../../data/constants';
import { nextReference } from '../../lib/workflows';
import { todayYmd, ymdOffset, fullName } from '../../lib/format';
import type { FuelType, MaintenanceRecord, Vehicle, VehicleStatus, VehicleType, Wilaya } from '../../types';

interface VV {
  registration: string;
  type: VehicleType;
  brand: string;
  model: string;
  year: string;
  capacityKg: string;
  fuelType: FuelType;
  consumption: string;
  mileage: string;
  status: VehicleStatus;
  driverId: string;
  teamId: string;
  wilaya: Wilaya;
  nextMaintenance: string;
  insuranceExpiry: string;
}

export const PLATE_RE = /^\d{5}-\d{3}-\d{2}$/;

export function VehicleForm({ open, onClose, vehicle, onCreated }: { open: boolean; onClose: () => void; vehicle?: Vehicle; onCreated?: (v: Vehicle) => void }) {
  const { L, tl } = useI18n();
  const { state, create, mutate, log } = useData();
  const { toast } = useFeedback();
  const opts = useOptions();
  const init = (): VV => ({
    registration: vehicle?.registration ?? '',
    type: vehicle?.type ?? 'compactor',
    brand: vehicle?.brand ?? '',
    model: vehicle?.model ?? '',
    year: String(vehicle?.year ?? new Date().getFullYear()),
    capacityKg: String(vehicle?.capacityKg ?? 8000),
    fuelType: vehicle?.fuelType ?? 'diesel',
    consumption: String(vehicle?.consumption ?? 38),
    mileage: String(vehicle?.mileage ?? 0),
    status: vehicle?.status ?? 'available',
    driverId: vehicle?.driverId ?? '',
    teamId: vehicle?.teamId ?? '',
    wilaya: vehicle?.wilaya ?? 'Alger',
    nextMaintenance: vehicle?.nextMaintenance ?? ymdOffset(90),
    insuranceExpiry: vehicle?.insuranceExpiry ?? ymdOffset(365),
  });
  const { values, set, errors, submit, reset } = useForm<VV>(init(), (v) => ({
    registration: !PLATE_RE.test(v.registration.trim())
      ? L('Format attendu : 12345-319-16 (série-catégorie+année-wilaya)', 'الصيغة: 12345-319-16')
      : state.vehicles.some((x) => x.registration === v.registration.trim() && x.id !== vehicle?.id)
        ? L('Immatriculation déjà enregistrée', 'الترقيم مسجل مسبقا')
        : undefined,
    brand: !v.brand.trim() ? L('Marque requise', 'العلامة مطلوبة') : undefined,
    model: !v.model.trim() ? L('Modèle requis', 'الطراز مطلوب') : undefined,
    year: !(Number(v.year) >= 1990 && Number(v.year) <= new Date().getFullYear() + 1) ? L('Année invalide', 'سنة غير صالحة') : undefined,
    capacityKg: !(Number(v.capacityKg) > 0) ? L('Capacité invalide', 'سعة غير صالحة') : undefined,
    mileage: !(Number(v.mileage) >= 0) ? L('Kilométrage invalide', 'عدد كيلومترات غير صالح') : undefined,
  }));
  useEffect(() => {
    if (open) reset(init());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, vehicle?.id]);

  const save = () =>
    submit((v) => {
      const data = {
        registration: v.registration.trim(),
        type: v.type,
        brand: v.brand.trim(),
        model: v.model.trim(),
        year: Number(v.year),
        capacityKg: Number(v.capacityKg),
        fuelType: v.fuelType,
        consumption: Number(v.consumption),
        mileage: Number(v.mileage),
        status: v.status,
        driverId: v.driverId || undefined,
        teamId: v.teamId || undefined,
        wilaya: v.wilaya,
        nextMaintenance: v.nextMaintenance,
        insuranceExpiry: v.insuranceExpiry,
      };
      const syncTeam = (vid: string) => mutate((s) => ({ ...s, teams: s.teams.map((t) => ({ ...t, vehicleIds: t.id === data.teamId ? Array.from(new Set([...t.vehicleIds, vid])) : t.vehicleIds.filter((x) => x !== vid) })) }));
      if (vehicle) {
        mutate((s) => ({ ...s, vehicles: s.vehicles.map((x) => (x.id === vehicle.id ? { ...x, ...data } : x)) }));
        syncTeam(vehicle.id);
        toast('success', L('Véhicule mis à jour', 'تم تحديث المركبة'), data.registration);
      } else {
        const w = WILAYAS.find((x) => x.name === v.wilaya)!;
        const nv: Vehicle = { id: newId('veh'), code: `V-${String(state.vehicles.length + 1).padStart(2, '0')}`, ...data, fuelLevel: 100, lastMaintenance: todayYmd(), lat: w.lat + (Math.random() - 0.5) * 0.03, lng: w.lng + (Math.random() - 0.5) * 0.03, createdAt: new Date().toISOString() };
        create('vehicles', nv);
        syncTeam(nv.id);
        log({ module: 'fleet', action: 'create', label: `Véhicule ${nv.code} (${nv.registration}) enregistré` });
        toast('success', L('Véhicule enregistré', 'تم تسجيل المركبة'), `${nv.code} · ${nv.registration}`);
        onCreated?.(nv);
      }
      onClose();
    });

  return (
    <Modal open={open} onClose={onClose} size="lg" title={vehicle ? L(`Modifier ${vehicle.code}`, `تعديل ${vehicle.code}`) : L('Enregistrer un véhicule', 'تسجيل مركبة')} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={save}>{L('Enregistrer', 'حفظ')}</Button></>}>
      <FormSection title={L('Identification', 'التعريف')}>
        <FormGrid cols={3}>
          <Field label={L('Immatriculation', 'رقم التسجيل')} required error={errors.registration} hint="12345-319-16">
            <Input value={values.registration} onChange={(e) => set('registration', e.target.value)} invalid={!!errors.registration} placeholder="00000-000-16" dir="ltr" />
          </Field>
          <Field label={L('Type de véhicule', 'نوع المركبة')} required>
            <Select value={values.type} onChange={(e) => set('type', e.target.value as VehicleType)} options={enumOptions(VEHICLE_TYPE, tl)} />
          </Field>
          <Field label="Wilaya">
            <Select value={values.wilaya} onChange={(e) => set('wilaya', e.target.value as Wilaya)} options={WILAYAS.map((w) => ({ value: w.name, label: L(w.name, w.ar) }))} />
          </Field>
          <Field label={L('Marque', 'العلامة')} required error={errors.brand}>
            <Input value={values.brand} onChange={(e) => set('brand', e.target.value)} invalid={!!errors.brand} placeholder="Mercedes-Benz, SNVI, Renault…" />
          </Field>
          <Field label={L('Modèle', 'الطراز')} required error={errors.model}>
            <Input value={values.model} onChange={(e) => set('model', e.target.value)} invalid={!!errors.model} />
          </Field>
          <Field label={L('Année', 'السنة')} required error={errors.year}>
            <Input type="number" value={values.year} onChange={(e) => set('year', e.target.value)} invalid={!!errors.year} />
          </Field>
        </FormGrid>
      </FormSection>
      <FormSection title={L('Caractéristiques & carburant', 'الخصائص والوقود')}>
        <FormGrid cols={3}>
          <Field label={L('Capacité (kg)', 'السعة (كغ)')} required error={errors.capacityKg}>
            <Input type="number" value={values.capacityKg} onChange={(e) => set('capacityKg', e.target.value)} invalid={!!errors.capacityKg} />
          </Field>
          <Field label={L('Carburant', 'الوقود')}>
            <Select value={values.fuelType} onChange={(e) => set('fuelType', e.target.value as FuelType)} options={enumOptions(FUEL_TYPE, tl)} />
          </Field>
          <Field label={L('Consommation (L/100 km)', 'الاستهلاك (ل/100 كم)')}>
            <Input type="number" step="0.1" value={values.consumption} onChange={(e) => set('consumption', e.target.value)} />
          </Field>
          <Field label={L('Kilométrage', 'عدد الكيلومترات')} error={errors.mileage}>
            <Input type="number" value={values.mileage} onChange={(e) => set('mileage', e.target.value)} />
          </Field>
          <Field label={L('Prochaine maintenance', 'الصيانة القادمة')}>
            <Input type="date" value={values.nextMaintenance} onChange={(e) => set('nextMaintenance', e.target.value)} />
          </Field>
          <Field label={L('Fin d’assurance', 'انتهاء التأمين')}>
            <Input type="date" value={values.insuranceExpiry} onChange={(e) => set('insuranceExpiry', e.target.value)} />
          </Field>
        </FormGrid>
      </FormSection>
      <FormSection title={L('Affectation', 'التخصيص')}>
        <FormGrid cols={3}>
          <Field label={L('Chauffeur attitré', 'السائق المعين')}>
            <Select value={values.driverId} onChange={(e) => set('driverId', e.target.value)} options={opts.drivers} placeholder="—" />
          </Field>
          <Field label={L('Équipe', 'الفرقة')}>
            <Select value={values.teamId} onChange={(e) => set('teamId', e.target.value)} options={opts.teams} placeholder="—" />
          </Field>
          <Field label={L('Disponibilité', 'الجاهزية')}>
            <Select value={values.status} onChange={(e) => set('status', e.target.value as VehicleStatus)} options={enumOptions(VEHICLE_STATUS, tl)} />
          </Field>
        </FormGrid>
      </FormSection>
    </Modal>
  );
}

export function MaintenanceForm({ open, onClose, vehicle }: { open: boolean; onClose: () => void; vehicle: Vehicle }) {
  const { L, tl } = useI18n();
  const { mutate } = useData();
  const { toast } = useFeedback();
  interface MV { date: string; type: MaintenanceRecord['type']; description: string; cost: string; garage: string; status: MaintenanceRecord['status']; setMaintenance: boolean; next: string }
  const init = (): MV => ({ date: todayYmd(), type: 'preventive', description: '', cost: '25000', garage: 'Garage central DZW (atelier interne)', status: 'done', setMaintenance: false, next: ymdOffset(90) });
  const { values, set, errors, submit, reset } = useForm<MV>(init(), (v) => ({
    description: v.description.trim().length < 4 ? L('Description requise', 'الوصف مطلوب') : undefined,
    cost: !(Number(v.cost) >= 0) ? L('Montant invalide', 'مبلغ غير صالح') : undefined,
    date: !v.date ? L('Date requise', 'التاريخ مطلوب') : undefined,
  }));
  useEffect(() => {
    if (open) reset(init());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = () =>
    submit((v) => {
      mutate((s) => {
        const rec: MaintenanceRecord = { id: newId('mnt'), vehicleId: vehicle.id, date: v.date, type: v.type, description: v.description.trim(), cost: Number(v.cost), mileage: vehicle.mileage, garage: v.garage.trim(), status: v.status };
        const expenses =
          v.status === 'done' && rec.cost > 0
            ? [{ id: newId('exp'), reference: nextReference('DEP-', s.expenses.map((e) => e.reference)), date: v.date, category: 'maintenance' as const, description: `${rec.description} — ${vehicle.registration}`, amount: rec.cost, vehicleId: vehicle.id, supplier: rec.garage, paymentMethod: 'transfer' as const }, ...s.expenses]
            : s.expenses;
        return {
          ...s,
          maintenance: [rec, ...s.maintenance],
          expenses,
          vehicles: s.vehicles.map((x) =>
            x.id === vehicle.id
              ? { ...x, status: v.setMaintenance ? 'maintenance' : x.status, lastMaintenance: v.status === 'done' ? v.date : x.lastMaintenance, nextMaintenance: v.status === 'done' ? v.next : x.nextMaintenance }
              : x,
          ),
          activities: [{ id: newId('act'), date: new Date().toISOString(), module: 'fleet', action: 'maintenance', label: `${vehicle.code} — ${MAINTENANCE_TYPE[v.type].fr} : ${rec.description}` }, ...s.activities],
        };
      });
      toast('success', L('Maintenance enregistrée', 'تم تسجيل الصيانة'), v.status === 'done' && Number(v.cost) > 0 ? L('Dépense ajoutée automatiquement au module Finances', 'تمت إضافة المصروف تلقائيا إلى المالية') : undefined);
      onClose();
    });

  return (
    <Modal open={open} onClose={onClose} title={L('Enregistrer une maintenance', 'تسجيل صيانة')} subtitle={`${vehicle.code} · ${vehicle.registration}`} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={save}>{L('Enregistrer', 'حفظ')}</Button></>}>
      <FormGrid>
        <Field label={L('Date', 'التاريخ')} required error={errors.date}><Input type="date" value={values.date} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field label={L('Type d’intervention', 'نوع التدخل')}><Select value={values.type} onChange={(e) => set('type', e.target.value as MaintenanceRecord['type'])} options={enumOptions(MAINTENANCE_TYPE, tl)} /></Field>
        <Field label={L('Description', 'الوصف')} required error={errors.description} className="sm:col-span-2"><Textarea value={values.description} onChange={(e) => set('description', e.target.value)} invalid={!!errors.description} placeholder={L('Ex. Remplacement des plaquettes de frein', 'مثال: تغيير وسائد الفرامل')} /></Field>
        <Field label={L('Coût (DZD)', 'التكلفة (دج)')} required error={errors.cost}><Input type="number" value={values.cost} onChange={(e) => set('cost', e.target.value)} /></Field>
        <Field label={L('Garage / atelier', 'الورشة')}><Input value={values.garage} onChange={(e) => set('garage', e.target.value)} /></Field>
        <Field label={L('État', 'الحالة')}><Select value={values.status} onChange={(e) => set('status', e.target.value as MaintenanceRecord['status'])} options={[{ value: 'done', label: L('Réalisée', 'منجزة') }, { value: 'scheduled', label: L('Planifiée', 'مبرمجة') }]} /></Field>
        {values.status === 'done' && <Field label={L('Prochaine maintenance', 'الصيانة القادمة')}><Input type="date" value={values.next} onChange={(e) => set('next', e.target.value)} /></Field>}
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" className="accent-forest-700" checked={values.setMaintenance} onChange={(e) => set('setMaintenance', e.target.checked)} />
          {L('Immobiliser le véhicule (statut « Maintenance »)', 'إيقاف المركبة (حالة « صيانة »)')}
        </label>
      </FormGrid>
    </Modal>
  );
}

export function FuelForm({ open, onClose, vehicle }: { open: boolean; onClose: () => void; vehicle: Vehicle }) {
  const { L } = useI18n();
  const { mutate } = useData();
  const { toast } = useFeedback();
  interface FV { date: string; liters: string; price: string; station: string; mileage: string }
  const init = (): FV => ({ date: todayYmd(), liters: '120', price: vehicle.fuelType === 'gpl' ? '9' : vehicle.fuelType === 'gasoline' ? '45.62' : '29.01', station: 'Naftal — station urbaine', mileage: String(vehicle.mileage) });
  const { values, set, errors, submit, reset } = useForm<FV>(init(), (v) => ({
    liters: !(Number(v.liters) > 0 && Number(v.liters) <= 600) ? L('Volume invalide', 'حجم غير صالح') : undefined,
    price: !(Number(v.price) > 0) ? L('Prix invalide', 'سعر غير صالح') : undefined,
    mileage: Number(v.mileage) < vehicle.mileage ? L('Kilométrage inférieur au compteur actuel', 'أقل من العداد الحالي') : undefined,
  }));
  useEffect(() => {
    if (open) reset(init());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const total = Number(values.liters) * Number(values.price) || 0;
  const save = () =>
    submit((v) => {
      mutate((s) => ({
        ...s,
        fuelLogs: [{ id: newId('fuel'), vehicleId: vehicle.id, date: v.date, liters: Number(v.liters), pricePerLiter: Number(v.price), station: v.station, mileage: Number(v.mileage) }, ...s.fuelLogs],
        expenses: [{ id: newId('exp'), reference: nextReference('DEP-', s.expenses.map((e) => e.reference)), date: v.date, category: 'fuel', description: `Carburant ${v.liters} L — ${vehicle.registration}`, amount: Math.round(total), vehicleId: vehicle.id, supplier: v.station, paymentMethod: 'card' }, ...s.expenses],
        vehicles: s.vehicles.map((x) => (x.id === vehicle.id ? { ...x, mileage: Number(v.mileage), fuelLevel: Math.min(100, x.fuelLevel + Math.round((Number(v.liters) / (x.type === 'utility' ? 70 : 300)) * 100)) } : x)),
      }));
      toast('success', L('Plein enregistré', 'تم تسجيل التزود'), `${Math.round(total).toLocaleString('fr-FR')} DZD`);
      onClose();
    });
  return (
    <Modal open={open} onClose={onClose} size="sm" title={L('Enregistrer un plein de carburant', 'تسجيل تزود بالوقود')} subtitle={`${vehicle.code} · ${vehicle.registration}`} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={save}>{L('Enregistrer', 'حفظ')}</Button></>}>
      <FormGrid>
        <Field label={L('Date', 'التاريخ')}><Input type="date" value={values.date} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field label={L('Litres', 'لتر')} required error={errors.liters}><Input type="number" value={values.liters} onChange={(e) => set('liters', e.target.value)} invalid={!!errors.liters} /></Field>
        <Field label={L('Prix / litre (DZD)', 'السعر / لتر (دج)')} required error={errors.price}><Input type="number" step="0.01" value={values.price} onChange={(e) => set('price', e.target.value)} /></Field>
        <Field label={L('Compteur (km)', 'العداد (كم)')} error={errors.mileage}><Input type="number" value={values.mileage} onChange={(e) => set('mileage', e.target.value)} invalid={!!errors.mileage} /></Field>
        <Field label={L('Station', 'المحطة')} className="sm:col-span-2"><Input value={values.station} onChange={(e) => set('station', e.target.value)} /></Field>
      </FormGrid>
      <p className="mt-4 rounded-lg bg-forest-50 p-3 text-sm text-forest-900">{L('Montant total', 'المبلغ الإجمالي')} : <b>{Math.round(total).toLocaleString('fr-FR')} DZD</b></p>
    </Modal>
  );
}

export function AssignDriverModal({ open, onClose, vehicle }: { open: boolean; onClose: () => void; vehicle: Vehicle }) {
  const { L } = useI18n();
  const { state, mutate } = useData();
  const { toast } = useFeedback();
  const opts = useOptions();
  const { values, set, submit, reset } = useForm({ driverId: vehicle.driverId ?? '' }, () => ({}));
  useEffect(() => {
    if (open) reset({ driverId: vehicle.driverId ?? '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const other = state.vehicles.find((v) => v.driverId === values.driverId && v.id !== vehicle.id);
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={L('Affecter un chauffeur', 'تعيين سائق')}
      subtitle={`${vehicle.code} · ${vehicle.registration}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button>
          <Button
            onClick={() =>
              submit((v) => {
                mutate((s) => ({ ...s, vehicles: s.vehicles.map((x) => (x.id === vehicle.id ? { ...x, driverId: v.driverId || undefined } : x.driverId === v.driverId && v.driverId ? { ...x, driverId: undefined } : x)) }));
                const d = state.employees.find((e) => e.id === v.driverId);
                toast('success', L('Chauffeur affecté', 'تم تعيين السائق'), d ? fullName(d) : L('Aucun chauffeur', 'بدون سائق'));
                onClose();
              })
            }
          >
            {L('Confirmer', 'تأكيد')}
          </Button>
        </>
      }
    >
      <Field label={L('Chauffeur', 'السائق')}>
        <Select value={values.driverId} onChange={(e) => set('driverId', e.target.value)} options={opts.drivers} placeholder={L('— Aucun —', '— لا أحد —')} />
      </Field>
      {other && <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900">{L(`Ce chauffeur est actuellement affecté à ${other.code}. Il en sera détaché.`, `هذا السائق معين حاليا على ${other.code}، سيتم فصله.`)}</p>}
    </Modal>
  );
}
