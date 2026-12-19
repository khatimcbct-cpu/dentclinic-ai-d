import { useEffect, useState } from 'react';
import { Button, Field, FormGrid, Input, Modal, Select, useFeedback } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import { newId, useData } from '../../store/DataStore';
import { enumOptions, useOptions } from '../../lib/options';
import { DESTINATION, RECYCLABLE, WASTE_CATEGORY } from '../../data/constants';
import { nextReference } from '../../lib/workflows';
import { fmtKg } from '../../lib/format';
import type { Container, WasteCategory, WasteRecord } from '../../types';

/** Creates a collection record from a container (QR scan workflow C) */
export function CollectionRecordModal({ container, onClose, onDone }: { container: Container | null; onClose: () => void; onDone?: (w: WasteRecord) => void }) {
  const { L, tl } = useI18n();
  const { state, mutate } = useData();
  const { toast } = useFeedback();
  const opts = useOptions();
  const [kg, setKg] = useState('');
  const [category, setCategory] = useState<WasteCategory>('household');
  const [vehicleId, setVehicleId] = useState('');
  const [dest, setDest] = useState<WasteRecord['destination']>('landfill');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!container) return;
    // estimate: fill level × capacity × density (≈ 0.12 kg/L for household waste)
    setKg(String(Math.max(5, Math.round((container.fillLevel / 100) * container.capacityL * 0.12))));
    setCategory(container.wasteCategory);
    setDest(RECYCLABLE.includes(container.wasteCategory) ? 'pending' : 'landfill');
    const team = state.teams.find((t) => t.zoneIds.includes(container.zoneId));
    setVehicleId(team?.vehicleIds[0] ?? '');
    setErr('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [container?.id]);
  return (
    <Modal
      open={!!container}
      onClose={onClose}
      title={L('Créer un enregistrement de collecte', 'إنشاء سجل جمع')}
      subtitle={container ? `${container.code} · ${container.address}` : ''}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button>
          <Button
            variant="success"
            onClick={() => {
              const n = Number(kg);
              if (!(n > 0) || n > 20000) return setErr(L('Poids invalide', 'وزن غير صالح'));
              const c = container!;
              const team = state.teams.find((t) => t.zoneIds.includes(c.zoneId));
              let created: WasteRecord | undefined;
              mutate((s) => {
                const date = new Date().toISOString();
                created = { id: newId('wst'), reference: nextReference('PES-', s.wasteRecords.map((w) => w.reference)), date, category, weightKg: n, zoneId: c.zoneId, containerId: c.id, vehicleId: vehicleId || undefined, teamId: team?.id, destination: dest, notes: 'Collecte enregistrée par scan QR' };
                return {
                  ...s,
                  wasteRecords: [created, ...s.wasteRecords],
                  containers: s.containers.map((x) => (x.id === c.id ? { ...x, fillLevel: 0, lastCollection: date } : x)),
                  activities: [{ id: newId('act'), date, module: 'containers', action: 'collect', label: `${c.code} — collecte par scan QR (${fmtKg(n)})`, employeeIds: team ? [team.supervisorId!, ...team.memberIds] : [] }, ...s.activities],
                };
              });
              toast('success', L('Collecte enregistrée', 'تم تسجيل الجمع'), L(`${fmtKg(n)} · conteneur vidé (0 %)`, `${fmtKg(n)} · تم إفراغ الحاوية`));
              setTimeout(() => created && onDone?.(created), 0);
              onClose();
            }}
          >
            {L('Valider la collecte', 'اعتماد الجمع')}
          </Button>
        </>
      }
    >
      <FormGrid>
        <Field label={L('Poids collecté (kg)', 'الوزن المجمع (كغ)')} required error={err} hint={L('Estimation automatique selon remplissage', 'تقدير تلقائي حسب الامتلاء')}><Input type="number" value={kg} onChange={(e) => setKg(e.target.value)} invalid={!!err} /></Field>
        <Field label={L('Catégorie', 'الصنف')}><Select value={category} onChange={(e) => setCategory(e.target.value as WasteCategory)} options={enumOptions(WASTE_CATEGORY, tl)} /></Field>
        <Field label={L('Véhicule', 'المركبة')}><Select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} options={opts.vehicles} placeholder="—" /></Field>
        <Field label={L('Destination', 'الوجهة')}><Select value={dest} onChange={(e) => setDest(e.target.value as WasteRecord['destination'])} options={enumOptions(DESTINATION, tl)} /></Field>
      </FormGrid>
    </Modal>
  );
}
