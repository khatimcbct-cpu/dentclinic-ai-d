import { useEffect } from 'react';
import { Button, CheckboxGroup, Field, FormGrid, FormSection, Input, Modal, Select, Textarea, useFeedback, useForm } from '../../components/ui';
import { MapView } from '../../components/map/MapView';
import { useI18n } from '../../i18n/I18nContext';
import { newId, useData } from '../../store/DataStore';
import { enumOptions, useOptions } from '../../lib/options';
import { FREQUENCY, WILAYAS } from '../../data/constants';
import type { Frequency, Wilaya, Zone } from '../../types';

interface V {
  name: string;
  commune: string;
  wilaya: Wilaya;
  lat: number;
  lng: number;
  radius: string;
  population: string;
  areaKm2: string;
  frequency: Frequency;
  teamIds: string[];
  notes: string;
}

export function ZoneForm({ open, onClose, zone }: { open: boolean; onClose: () => void; zone?: Zone }) {
  const { L, tl } = useI18n();
  const { state, create, mutate, log } = useData();
  const { toast } = useFeedback();
  const opts = useOptions();
  const init = (): V => ({
    name: zone?.name ?? '',
    commune: zone?.commune ?? '',
    wilaya: zone?.wilaya ?? 'Alger',
    lat: zone?.lat ?? 36.7538,
    lng: zone?.lng ?? 3.0588,
    radius: String(zone?.radius ?? 1200),
    population: String(zone?.population ?? 30000),
    areaKm2: String(zone?.areaKm2 ?? 5),
    frequency: zone?.frequency ?? 'daily',
    teamIds: zone?.teamIds ?? [],
    notes: zone?.notes ?? '',
  });
  const { values, set, errors, submit, reset } = useForm<V>(init(), (v) => ({
    name: v.name.trim().length < 3 ? L('Nom requis', 'الاسم مطلوب') : undefined,
    commune: v.commune.trim().length < 2 ? L('Commune requise', 'البلدية مطلوبة') : undefined,
    radius: !(Number(v.radius) >= 200 && Number(v.radius) <= 10000) ? L('Rayon entre 200 et 10 000 m', 'نصف القطر بين 200 و10000 م') : undefined,
    population: !(Number(v.population) >= 0) ? L('Valeur invalide', 'قيمة غير صالحة') : undefined,
  }));
  useEffect(() => {
    if (open) reset(init());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, zone?.id]);

  const save = () =>
    submit((v) => {
      const data = { name: v.name.trim(), commune: v.commune.trim(), wilaya: v.wilaya, lat: v.lat, lng: v.lng, radius: Number(v.radius), population: Number(v.population), areaKm2: Number(v.areaKm2), frequency: v.frequency, teamIds: v.teamIds, notes: v.notes.trim() || undefined };
      const syncTeams = (zoneId: string) =>
        mutate((s) => ({ ...s, teams: s.teams.map((t) => ({ ...t, zoneIds: v.teamIds.includes(t.id) ? Array.from(new Set([...t.zoneIds, zoneId])) : t.zoneIds.filter((z) => z !== zoneId) })) }));
      if (zone) {
        mutate((s) => ({ ...s, zones: s.zones.map((z) => (z.id === zone.id ? { ...z, ...data } : z)) }));
        syncTeams(zone.id);
        toast('success', L('Zone mise à jour', 'تم تحديث المنطقة'), zone.code);
      } else {
        const code = `Z-${WILAYAS.find((w) => w.name === v.wilaya)!.code}-${String(state.zones.length + 1).padStart(2, '0')}`;
        const z: Zone = { id: newId('zone'), code, ...data, performance: 100, createdAt: new Date().toISOString() };
        create('zones', z);
        syncTeams(z.id);
        log({ module: 'zones', action: 'create', label: `Zone ${code} créée (${z.commune})`, entityId: z.id });
        toast('success', L('Zone créée', 'تم إنشاء المنطقة'), `${code} — ${z.name}`);
      }
      onClose();
    });

  return (
    <Modal open={open} onClose={onClose} size="xl" title={zone ? L(`Modifier la zone ${zone.code}`, `تعديل المنطقة ${zone.code}`) : L('Nouvelle zone de collecte', 'منطقة جمع جديدة')} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={save}>{L('Enregistrer', 'حفظ')}</Button></>}>
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <FormSection title={L('Identification', 'التعريف')}>
            <FormGrid>
              <Field label={L('Nom de la zone', 'اسم المنطقة')} required error={errors.name} className="sm:col-span-2">
                <Input value={values.name} onChange={(e) => set('name', e.target.value)} invalid={!!errors.name} placeholder="Ex. Kouba — Secteur Nord" />
              </Field>
              <Field label={L('Commune', 'البلدية')} required error={errors.commune}>
                <Input value={values.commune} onChange={(e) => set('commune', e.target.value)} invalid={!!errors.commune} />
              </Field>
              <Field label="Wilaya" required>
                <Select
                  value={values.wilaya}
                  onChange={(e) => {
                    const w = WILAYAS.find((x) => x.name === e.target.value)!;
                    set('wilaya', w.name);
                    set('lat', w.lat);
                    set('lng', w.lng);
                  }}
                  options={WILAYAS.map((w) => ({ value: w.name, label: `${w.code} — ${L(w.name, w.ar)}` }))}
                />
              </Field>
              <Field label={L('Population desservie', 'السكان المخدومون')} error={errors.population}>
                <Input type="number" value={values.population} onChange={(e) => set('population', e.target.value)} />
              </Field>
              <Field label={L('Superficie (km²)', 'المساحة (كم²)')}>
                <Input type="number" step="0.1" value={values.areaKm2} onChange={(e) => set('areaKm2', e.target.value)} />
              </Field>
            </FormGrid>
          </FormSection>
          <FormSection title={L('Organisation de la collecte', 'تنظيم الجمع')}>
            <FormGrid>
              <Field label={L('Fréquence de collecte', 'تواتر الجمع')}>
                <Select value={values.frequency} onChange={(e) => set('frequency', e.target.value as Frequency)} options={enumOptions(FREQUENCY, tl)} />
              </Field>
              <Field label={L('Rayon de service (m)', 'نصف قطر الخدمة (م)')} error={errors.radius}>
                <Input type="number" step="100" value={values.radius} onChange={(e) => set('radius', e.target.value)} invalid={!!errors.radius} />
              </Field>
            </FormGrid>
            <p className="label mt-4">{L('Équipes affectées', 'الفرق المخصصة')}</p>
            <CheckboxGroup options={opts.teams} value={values.teamIds} onChange={(v) => set('teamIds', v)} />
          </FormSection>
          <Field label={L('Remarques', 'ملاحظات')}>
            <Textarea value={values.notes} onChange={(e) => set('notes', e.target.value)} />
          </Field>
        </div>
        <div>
          <p className="label">{L('Localisation géographique — cliquez sur la carte pour placer le centre', 'الموقع الجغرافي — انقر على الخريطة لتحديد المركز')}</p>
          <MapView height={420} picked={{ lat: values.lat, lng: values.lng }} onPick={(lat, lng) => { set('lat', lat); set('lng', lng); }} zones={[{ ...(zone ?? ({} as Zone)), id: 'preview', code: 'NEW', name: values.name, commune: values.commune, wilaya: values.wilaya, lat: values.lat, lng: values.lng, radius: Number(values.radius) || 1000 } as Zone]} />
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {L('Coordonnées', 'الإحداثيات')} : {values.lat.toFixed(5)}, {values.lng.toFixed(5)}
          </p>
        </div>
      </div>
    </Modal>
  );
}
