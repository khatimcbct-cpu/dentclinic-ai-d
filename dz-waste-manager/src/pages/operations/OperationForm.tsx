import { useEffect, useMemo } from 'react';
import { Button, Field, FormGrid, FormSection, Input, Modal, Select, Textarea, useFeedback, useForm } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import { newId, useData } from '../../store/DataStore';
import { enumOptions, useOptions } from '../../lib/options';
import { COLLECTION_TYPE, OPERATION_STATUS, PRIORITY } from '../../data/constants';
import { nextReference } from '../../lib/workflows';
import { fullName, todayYmd } from '../../lib/format';
import type { CollectionType, Operation, OperationStatus, Priority } from '../../types';

interface Values {
  title: string;
  type: CollectionType;
  zoneId: string;
  scheduledDate: string;
  scheduledTime: string;
  priority: Priority;
  status: OperationStatus;
  estimatedKg: string;
  teamId: string;
  vehicleId: string;
  driverId: string;
  notes: string;
}

export function OperationForm({ open, onClose, operation, onSaved }: { open: boolean; onClose: () => void; operation?: Operation; onSaved?: (op: Operation) => void }) {
  const { L, tl } = useI18n();
  const { state, create, update, log } = useData();
  const { toast } = useFeedback();
  const opts = useOptions();

  const initial = (): Values => ({
    title: operation?.title ?? '',
    type: operation?.type ?? 'household',
    zoneId: operation?.zoneId ?? '',
    scheduledDate: operation?.scheduledDate ?? todayYmd(),
    scheduledTime: operation?.scheduledTime ?? '06:00',
    priority: operation?.priority ?? 'normal',
    status: operation?.status ?? 'pending',
    estimatedKg: String(operation?.estimatedKg ?? 5000),
    teamId: operation?.teamId ?? '',
    vehicleId: operation?.vehicleId ?? '',
    driverId: operation?.driverId ?? '',
    notes: operation?.notes ?? '',
  });

  const { values, set, errors, submit, reset } = useForm<Values>(initial(), (v) => ({
    title: v.title.trim().length < 4 ? L('Intitulé requis (4 caractères min.)', 'العنوان مطلوب (4 أحرف على الأقل)') : undefined,
    zoneId: !v.zoneId ? L('Sélectionnez une zone', 'اختر منطقة') : undefined,
    scheduledDate: !v.scheduledDate ? L('Date requise', 'التاريخ مطلوب') : undefined,
    scheduledTime: !v.scheduledTime ? L('Heure requise', 'الساعة مطلوبة') : undefined,
    estimatedKg: !(Number(v.estimatedKg) > 0) ? L('Quantité estimée invalide', 'كمية غير صالحة') : undefined,
    teamId: v.status !== 'pending' && v.status !== 'cancelled' && !v.teamId ? L('Une équipe est requise pour ce statut', 'الفرقة مطلوبة لهذه الحالة') : undefined,
  }));

  useEffect(() => {
    if (open) reset(initial());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, operation?.id]);

  // When a zone is picked, suggest its team
  const onZone = (zoneId: string) => {
    set('zoneId', zoneId);
    const z = state.zones.find((x) => x.id === zoneId);
    if (z && !values.teamId && z.teamIds[0]) onTeam(z.teamIds[0]);
    if (z && !values.title) set('title', `${tl(COLLECTION_TYPE[values.type])} — ${z.commune}`);
  };
  const onTeam = (teamId: string) => {
    set('teamId', teamId);
    const t = state.teams.find((x) => x.id === teamId);
    const v = state.vehicles.find((x) => t?.vehicleIds.includes(x.id) && x.status !== 'out_of_service' && x.status !== 'maintenance');
    set('vehicleId', v?.id ?? '');
    set('driverId', v?.driverId ?? t?.memberIds.find((m) => state.employees.find((e) => e.id === m)?.position === 'driver') ?? '');
  };

  const vehicleOptions = useMemo(
    () =>
      state.vehicles
        .filter((v) => v.status !== 'out_of_service')
        .sort((a, b) => Number(b.teamId === values.teamId) - Number(a.teamId === values.teamId))
        .map((v) => ({ value: v.id, label: `${v.code} · ${v.registration}${v.status === 'maintenance' ? ' (maintenance)' : ''}${v.teamId === values.teamId ? ' ★' : ''}` })),
    [state.vehicles, values.teamId],
  );
  const driverOptions = useMemo(() => state.employees.filter((e) => e.position === 'driver').map((e) => ({ value: e.id, label: `${fullName(e)}${e.teamId === values.teamId ? ' ★' : ''}` })), [state.employees, values.teamId]);

  const save = () =>
    submit((v) => {
      const zone = state.zones.find((z) => z.id === v.zoneId)!;
      const base = {
        title: v.title.trim(),
        type: v.type,
        zoneId: v.zoneId,
        scheduledDate: v.scheduledDate,
        scheduledTime: v.scheduledTime,
        priority: v.priority,
        estimatedKg: Number(v.estimatedKg),
        teamId: v.teamId || undefined,
        vehicleId: v.vehicleId || undefined,
        driverId: v.driverId || undefined,
        notes: v.notes.trim() || undefined,
      };
      if (operation) {
        const changed = operation.status !== v.status;
        update('operations', operation.id, (o) => ({
          ...base,
          status: v.status,
          containerIds: o.zoneId === v.zoneId ? o.containerIds : state.containers.filter((c) => c.zoneId === v.zoneId).map((c) => c.id),
          history: [...o.history, { date: new Date().toISOString(), label: changed ? `Statut modifié : ${OPERATION_STATUS[v.status].fr}` : 'Opération modifiée', by: 'Admin Démo' }],
        }));
        log({ module: 'operations', action: 'update', label: `${operation.reference} — modifiée`, entityId: operation.id });
        toast('success', L('Opération mise à jour', 'تم تحديث العملية'), operation.reference);
        onSaved?.({ ...operation, ...base, status: v.status });
      } else {
        const status: OperationStatus = v.teamId && v.status === 'pending' ? 'assigned' : v.status;
        const op: Operation = {
          id: newId('op'),
          reference: nextReference(`OP-${new Date().getFullYear()}-`, state.operations.map((o) => o.reference)),
          ...base,
          status,
          containerIds: state.containers.filter((c) => c.zoneId === zone.id).map((c) => c.id),
          history: [
            { date: new Date().toISOString(), label: 'Opération créée', by: 'Admin Démo' },
            ...(v.teamId ? [{ date: new Date().toISOString(), label: `Assignée à ${state.teams.find((t) => t.id === v.teamId)?.name}`, by: 'Admin Démo' }] : []),
          ],
          createdAt: new Date().toISOString(),
        };
        create('operations', op);
        log({ module: 'operations', action: 'create', label: `${op.reference} — créée (${zone.commune})`, entityId: op.id });
        toast('success', L('Opération créée', 'تم إنشاء العملية'), `${op.reference} — ${op.title}`);
        onSaved?.(op);
      }
      onClose();
    });

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={operation ? L(`Modifier ${operation.reference}`, `تعديل ${operation.reference}`) : L('Nouvelle opération de collecte', 'عملية جمع جديدة')}
      subtitle={L('Les champs marqués * sont obligatoires', 'الحقول المعلمة بـ * إجبارية')}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {L('Annuler', 'إلغاء')}
          </Button>
          <Button onClick={save}>{operation ? L('Enregistrer', 'حفظ') : L('Créer l’opération', 'إنشاء العملية')}</Button>
        </>
      }
    >
      <FormSection title={L('Informations générales', 'معلومات عامة')}>
        <FormGrid>
          <Field label={L('Type de collecte', 'نوع الجمع')} required>
            <Select value={values.type} onChange={(e) => set('type', e.target.value as CollectionType)} options={enumOptions(COLLECTION_TYPE, tl)} />
          </Field>
          <Field label={L('Zone de collecte', 'منطقة الجمع')} required error={errors.zoneId}>
            <Select value={values.zoneId} onChange={(e) => onZone(e.target.value)} options={opts.zones} placeholder={L('— Sélectionner —', '— اختر —')} invalid={!!errors.zoneId} />
          </Field>
          <Field label={L('Intitulé', 'العنوان')} required error={errors.title} className="sm:col-span-2">
            <Input value={values.title} onChange={(e) => set('title', e.target.value)} invalid={!!errors.title} placeholder={L('Ex. Collecte OM — Bab El Oued', 'مثال: جمع النفايات — باب الواد')} />
          </Field>
        </FormGrid>
      </FormSection>
      <FormSection title={L('Planification', 'التخطيط')}>
        <FormGrid cols={3}>
          <Field label={L('Date', 'التاريخ')} required error={errors.scheduledDate}>
            <Input type="date" value={values.scheduledDate} onChange={(e) => set('scheduledDate', e.target.value)} invalid={!!errors.scheduledDate} />
          </Field>
          <Field label={L('Heure', 'الساعة')} required error={errors.scheduledTime}>
            <Input type="time" value={values.scheduledTime} onChange={(e) => set('scheduledTime', e.target.value)} />
          </Field>
          <Field label={L('Priorité', 'الأولوية')}>
            <Select value={values.priority} onChange={(e) => set('priority', e.target.value as Priority)} options={enumOptions(PRIORITY, tl)} />
          </Field>
          <Field label={L('Quantité estimée (kg)', 'الكمية المقدرة (كغ)')} required error={errors.estimatedKg}>
            <Input type="number" min={0} step={100} value={values.estimatedKg} onChange={(e) => set('estimatedKg', e.target.value)} invalid={!!errors.estimatedKg} />
          </Field>
          {operation && (
            <Field label={L('Statut', 'الحالة')}>
              <Select value={values.status} onChange={(e) => set('status', e.target.value as OperationStatus)} options={enumOptions(OPERATION_STATUS, tl)} />
            </Field>
          )}
        </FormGrid>
      </FormSection>
      <FormSection title={L('Affectation des ressources', 'تخصيص الموارد')}>
        <FormGrid cols={3}>
          <Field label={L('Équipe de collecte', 'فرقة الجمع')} error={errors.teamId} hint={L('Suggérée selon la zone', 'مقترحة حسب المنطقة')}>
            <Select value={values.teamId} onChange={(e) => onTeam(e.target.value)} options={opts.teams} placeholder={L('— Non assignée —', '— غير مسندة —')} invalid={!!errors.teamId} />
          </Field>
          <Field label={L('Véhicule', 'المركبة')} hint={L('★ = véhicule de l’équipe', '★ = مركبة الفرقة')}>
            <Select value={values.vehicleId} onChange={(e) => set('vehicleId', e.target.value)} options={vehicleOptions} placeholder="—" />
          </Field>
          <Field label={L('Chauffeur', 'السائق')}>
            <Select value={values.driverId} onChange={(e) => set('driverId', e.target.value)} options={driverOptions} placeholder="—" />
          </Field>
        </FormGrid>
      </FormSection>
      <Field label={L('Instructions / remarques', 'تعليمات / ملاحظات')}>
        <Textarea value={values.notes} onChange={(e) => set('notes', e.target.value)} placeholder={L('Consignes particulières pour l’équipe…', 'تعليمات خاصة للفرقة…')} />
      </Field>
    </Modal>
  );
}
