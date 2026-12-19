import { useEffect, useState } from 'react';
import { Button, Field, FormGrid, Input, Modal, Select, Textarea, useFeedback } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import { useData } from '../../store/DataStore';
import { useOptions, enumOptions } from '../../lib/options';
import { useWorkflows } from '../../lib/workflows';
import { DESTINATION, WASTE_CATEGORY, RECYCLABLE } from '../../data/constants';
import { fullName } from '../../lib/format';
import type { Operation, WasteCategory, WasteRecord } from '../../types';

export function AssignModal({ op, onClose }: { op: Operation | null; onClose: () => void }) {
  const { L } = useI18n();
  const { state } = useData();
  const opts = useOptions();
  const { opAssign } = useWorkflows();
  const { toast } = useFeedback();
  const [teamId, setTeamId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!op) return;
    const zoneTeam = state.zones.find((z) => z.id === op.zoneId)?.teamIds[0] ?? '';
    pickTeam(op.teamId ?? zoneTeam, op);
    setErr('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [op?.id]);

  const pickTeam = (id: string, o = op) => {
    setTeamId(id);
    const t = state.teams.find((x) => x.id === id);
    const v = state.vehicles.find((x) => t?.vehicleIds.includes(x.id) && (x.status === 'available' || x.status === 'in_operation'));
    setVehicleId(o?.teamId === id && o.vehicleId ? o.vehicleId : v?.id ?? '');
    setDriverId(o?.teamId === id && o.driverId ? o.driverId : v?.driverId ?? t?.memberIds.find((m) => state.employees.find((e) => e.id === m)?.position === 'driver') ?? '');
  };

  const team = state.teams.find((t) => t.id === teamId);
  const vehicle = state.vehicles.find((v) => v.id === vehicleId);

  return (
    <Modal
      open={!!op}
      onClose={onClose}
      title={L('Assigner l’opération', 'إسناد العملية')}
      subtitle={op ? `${op.reference} — ${op.title}` : ''}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {L('Annuler', 'إلغاء')}
          </Button>
          <Button
            onClick={() => {
              if (!teamId) return setErr(L('Sélectionnez une équipe', 'اختر فرقة'));
              if (!vehicleId) return setErr(L('Sélectionnez un véhicule', 'اختر مركبة'));
              opAssign(op!.id, { teamId, vehicleId, driverId: driverId || undefined });
              toast('success', L('Opération assignée', 'تم إسناد العملية'), `${team?.name} · ${vehicle?.code}`);
              onClose();
            }}
          >
            {L('Confirmer l’affectation', 'تأكيد الإسناد')}
          </Button>
        </>
      }
    >
      <FormGrid cols={1}>
        <Field label={L('Équipe de collecte', 'فرقة الجمع')} required>
          <Select value={teamId} onChange={(e) => pickTeam(e.target.value)} options={opts.teams} placeholder="—" />
        </Field>
        <Field label={L('Véhicule', 'المركبة')} required hint={vehicle && vehicle.status === 'maintenance' ? L('⚠ Ce véhicule est en maintenance', '⚠ هذه المركبة في الصيانة') : undefined}>
          <Select
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
            options={state.vehicles
              .filter((v) => v.status !== 'out_of_service')
              .map((v) => ({ value: v.id, label: `${v.code} · ${v.registration} — ${v.status === 'available' ? L('disponible', 'متاحة') : v.status === 'in_operation' ? L('en opération', 'في مهمة') : L('maintenance', 'صيانة')}${team?.vehicleIds.includes(v.id) ? ' ★' : ''}` }))}
            placeholder="—"
          />
        </Field>
        <Field label={L('Chauffeur', 'السائق')}>
          <Select value={driverId} onChange={(e) => setDriverId(e.target.value)} options={opts.drivers} placeholder="—" />
        </Field>
        {team && (
          <div className="rounded-lg bg-forest-50 p-3 text-xs text-forest-900">
            <p className="font-semibold">{L('Composition de l’équipe', 'تشكيلة الفرقة')}</p>
            <p className="mt-1">
              {[team.supervisorId, ...team.memberIds]
                .map((id) => fullName(state.employees.find((e) => e.id === id)))
                .join(' · ')}
            </p>
          </div>
        )}
        {err && <p className="text-xs font-medium text-red-600">{err}</p>}
      </FormGrid>
    </Modal>
  );
}

export function CompleteModal({ op, onClose }: { op: Operation | null; onClose: () => void }) {
  const { L, tl } = useI18n();
  const { state } = useData();
  const { opComplete } = useWorkflows();
  const { toast } = useFeedback();
  const opts = useOptions();
  const [kg, setKg] = useState('');
  const [category, setCategory] = useState<WasteCategory>('household');
  const [destination, setDestination] = useState<WasteRecord['destination']>('landfill');
  const [facilityId, setFacilityId] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!op) return;
    setKg(String(op.estimatedKg));
    const cat: WasteCategory = op.type === 'green' ? 'organic' : op.type === 'construction' ? 'construction' : op.type === 'industrial' ? 'industrial' : op.type === 'selective' ? 'plastic' : 'household';
    setCategory(cat);
    setDestination(RECYCLABLE.includes(cat) ? (cat === 'organic' ? 'composting' : 'pending') : 'landfill');
    const w = state.zones.find((z) => z.id === op.zoneId)?.wilaya;
    setFacilityId(state.facilities.find((f) => f.wilaya === w)?.id ?? state.facilities[0].id);
    setNote('');
    setErr('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [op?.id]);

  return (
    <Modal
      open={!!op}
      onClose={onClose}
      title={L('Clôturer l’opération', 'إنهاء العملية')}
      subtitle={L('La pesée crée automatiquement un enregistrement dans le module Déchets', 'يُنشئ الوزن تلقائيا سجلا في وحدة النفايات')}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {L('Annuler', 'إلغاء')}
          </Button>
          <Button
            variant="success"
            onClick={() => {
              const n = Number(kg);
              if (!(n > 0) || n > 50000) return setErr(L('Poids invalide (1 à 50 000 kg)', 'وزن غير صالح (1 إلى 50000 كغ)'));
              opComplete(op!.id, n, category, destination, destination === 'pending' ? undefined : facilityId, note.trim() || undefined);
              toast('success', L('Opération terminée', 'تمت العملية'), L(`${n.toLocaleString('fr-FR')} kg enregistrés · conteneurs vidés`, `تم تسجيل ${n} كغ · تم إفراغ الحاويات`));
              onClose();
            }}
          >
            {L('Marquer comme terminée', 'تعيين كمنجزة')}
          </Button>
        </>
      }
    >
      <FormGrid>
        <Field label={L('Poids collecté (kg)', 'الوزن المجمع (كغ)')} required error={err}>
          <Input type="number" min={1} value={kg} onChange={(e) => setKg(e.target.value)} invalid={!!err} />
        </Field>
        <Field label={L('Catégorie de déchets', 'صنف النفايات')}>
          <Select value={category} onChange={(e) => setCategory(e.target.value as WasteCategory)} options={enumOptions(WASTE_CATEGORY, tl)} />
        </Field>
        <Field label={L('Destination', 'الوجهة')}>
          <Select value={destination} onChange={(e) => setDestination(e.target.value as WasteRecord['destination'])} options={enumOptions(DESTINATION, tl)} />
        </Field>
        {destination !== 'pending' && (
          <Field label={L('Installation', 'المنشأة')}>
            <Select value={facilityId} onChange={(e) => setFacilityId(e.target.value)} options={opts.facilities} />
          </Field>
        )}
        <Field label={L('Observation', 'ملاحظة')} className="sm:col-span-2">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={L('Ex. 2 bacs endommagés signalés', 'مثال: حاويتان متضررتان')} />
        </Field>
      </FormGrid>
    </Modal>
  );
}

export function ReasonModal({ open, title, label, confirmLabel, danger, onClose, onConfirm }: { open: boolean; title: string; label: string; confirmLabel: string; danger?: boolean; onClose: () => void; onConfirm: (reason: string) => void }) {
  const { L } = useI18n();
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (open) {
      setReason('');
      setErr('');
    }
  }, [open]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={title}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {L('Annuler', 'إلغاء')}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={() => {
              if (reason.trim().length < 3) return setErr(L('Veuillez préciser le motif', 'يرجى تحديد السبب'));
              onConfirm(reason.trim());
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <Field label={label} required error={err}>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} invalid={!!err} />
      </Field>
    </Modal>
  );
}
