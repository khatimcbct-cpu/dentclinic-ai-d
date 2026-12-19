import { useEffect } from 'react';
import { Button, CheckboxGroup, Field, FormGrid, FormSection, Input, Modal, Select, useFeedback, useForm } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import { newId, useData } from '../../store/DataStore';
import { enumOptions } from '../../lib/options';
import { DAYS, POSITION, SHIFT, TEAM_COLORS } from '../../data/constants';
import { fullName } from '../../lib/format';
import type { DemoState, Shift, Team } from '../../types';

interface V {
  name: string;
  supervisorId: string;
  memberIds: string[];
  vehicleIds: string[];
  zoneIds: string[];
  shift: Shift;
  workDays: number[];
  color: string;
}

/** Apply a team's composition to employees, vehicles and zones (single source of truth) */
export function applyTeam(s: DemoState, team: Team): DemoState {
  const people = new Set([team.supervisorId, ...team.memberIds].filter(Boolean) as string[]);
  return {
    ...s,
    teams: s.teams.map((t) =>
      t.id === team.id
        ? team
        : {
            ...t,
            memberIds: t.memberIds.filter((m) => !people.has(m)),
            supervisorId: t.supervisorId && people.has(t.supervisorId) ? undefined : t.supervisorId,
            vehicleIds: t.vehicleIds.filter((v) => !team.vehicleIds.includes(v)),
          },
    ),
    employees: s.employees.map((e) => (people.has(e.id) ? { ...e, teamId: team.id, shift: team.shift, workDays: team.workDays } : e.teamId === team.id ? { ...e, teamId: undefined } : e)),
    vehicles: s.vehicles.map((v) => (team.vehicleIds.includes(v.id) ? { ...v, teamId: team.id } : v.teamId === team.id ? { ...v, teamId: undefined } : v)),
    zones: s.zones.map((z) => ({ ...z, teamIds: team.zoneIds.includes(z.id) ? Array.from(new Set([...z.teamIds, team.id])) : z.teamIds.filter((t) => t !== team.id) })),
  };
}

export function TeamForm({ open, onClose, team, onCreated }: { open: boolean; onClose: () => void; team?: Team; onCreated?: (t: Team) => void }) {
  const { L, tl } = useI18n();
  const { state, mutate, log } = useData();
  const { toast } = useFeedback();
  const init = (): V => ({
    name: team?.name ?? 'Équipe ',
    supervisorId: team?.supervisorId ?? '',
    memberIds: team?.memberIds ?? [],
    vehicleIds: team?.vehicleIds ?? [],
    zoneIds: team?.zoneIds ?? [],
    shift: team?.shift ?? 'morning',
    workDays: team?.workDays ?? [0, 1, 2, 3, 4, 6],
    color: team?.color ?? TEAM_COLORS[state.teams.length % TEAM_COLORS.length],
  });
  const { values, set, errors, submit, reset } = useForm<V>(init(), (v) => ({
    name: v.name.trim().length < 4 ? L('Nom requis', 'الاسم مطلوب') : state.teams.some((t) => t.name.toLowerCase() === v.name.trim().toLowerCase() && t.id !== team?.id) ? L('Ce nom existe déjà', 'الاسم موجود') : undefined,
    supervisorId: !v.supervisorId ? L('Un chef d’équipe est requis', 'رئيس الفرقة مطلوب') : undefined,
    memberIds: v.memberIds.length === 0 ? L('Ajoutez au moins un membre', 'أضف عضوا واحدا على الأقل') : undefined,
  }));
  useEffect(() => {
    if (open) reset(init());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, team?.id]);

  const supervisors = state.employees.filter((e) => e.position === 'supervisor' || e.position === 'operations_manager');
  const members = state.employees.filter((e) => ['driver', 'worker', 'sorting_agent', 'mechanic'].includes(e.position));
  const label = (id: string) => {
    const e = state.employees.find((x) => x.id === id)!;
    const other = e.teamId && e.teamId !== team?.id ? state.teams.find((t) => t.id === e.teamId)?.name.replace('Équipe ', '') : '';
    return `${fullName(e)} · ${tl(POSITION[e.position])}${other ? ` (${other})` : ''}`;
  };

  const save = () =>
    submit((v) => {
      const t: Team = {
        id: team?.id ?? newId('team'),
        code: team?.code ?? `EQ-${String(state.teams.length + 1).padStart(2, '0')}`,
        name: v.name.trim(),
        supervisorId: v.supervisorId,
        memberIds: v.memberIds.filter((m) => m !== v.supervisorId),
        vehicleIds: v.vehicleIds,
        zoneIds: v.zoneIds,
        shift: v.shift,
        workDays: v.workDays,
        color: v.color,
        performance: team?.performance ?? 90,
        createdAt: team?.createdAt ?? new Date().toISOString(),
      };
      mutate((s) => applyTeam(team ? s : { ...s, teams: [...s.teams, t] }, t));
      if (!team) {
        log({ module: 'teams', action: 'create', label: `${t.name} créée (${t.memberIds.length + 1} membres)`, employeeIds: [t.supervisorId!, ...t.memberIds] });
        onCreated?.(t);
      }
      toast('success', team ? L('Équipe mise à jour', 'تم تحديث الفرقة') : L('Équipe créée', 'تم إنشاء الفرقة'), t.name);
      onClose();
    });

  return (
    <Modal open={open} onClose={onClose} size="xl" title={team ? L(`Modifier ${team.name}`, `تعديل ${team.name}`) : L('Créer une équipe', 'إنشاء فرقة')} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={save}>{L('Enregistrer', 'حفظ')}</Button></>}>
      <FormSection title={L('Identité de l’équipe', 'هوية الفرقة')}>
        <FormGrid cols={3}>
          <Field label={L('Nom', 'الاسم')} required error={errors.name}><Input value={values.name} onChange={(e) => set('name', e.target.value)} invalid={!!errors.name} /></Field>
          <Field label={L('Chef d’équipe / superviseur', 'رئيس الفرقة / المشرف')} required error={errors.supervisorId}>
            <Select value={values.supervisorId} onChange={(e) => set('supervisorId', e.target.value)} options={supervisors.map((s) => ({ value: s.id, label: label(s.id) }))} placeholder="—" invalid={!!errors.supervisorId} />
          </Field>
          <Field label={L('Couleur', 'اللون')}>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {TEAM_COLORS.map((c) => <button key={c} type="button" onClick={() => set('color', c)} className={`size-7 rounded-full ${values.color === c ? 'ring-2 ring-slate-900 ring-offset-2' : ''}`} style={{ background: c }} aria-label={c} />)}
            </div>
          </Field>
          <Field label={L('Horaire', 'الفترة')}><Select value={values.shift} onChange={(e) => set('shift', e.target.value as Shift)} options={enumOptions(SHIFT, tl)} /></Field>
          <Field label={L('Jours de travail', 'أيام العمل')} className="sm:col-span-2">
            <div className="flex flex-wrap gap-1">
              {DAYS.map((d, i) => { const on = values.workDays.includes(i); return <button key={i} type="button" onClick={() => set('workDays', on ? values.workDays.filter((x) => x !== i) : [...values.workDays, i].sort())} className={`rounded-md px-2.5 py-1.5 text-xs font-semibold ${on ? 'bg-forest-700 text-white' : 'bg-slate-100 text-slate-500'}`}>{tl(d)}</button>; })}
            </div>
          </Field>
        </FormGrid>
      </FormSection>
      <FormSection title={L('Membres', 'الأعضاء')}>
        {errors.memberIds && <p className="mb-2 text-xs font-medium text-red-600">{errors.memberIds}</p>}
        <div className="scroll-thin max-h-56 overflow-y-auto pe-1"><CheckboxGroup columns={3} options={members.map((m) => ({ value: m.id, label: label(m.id) }))} value={values.memberIds} onChange={(v) => set('memberIds', v)} /></div>
        <p className="mt-1 text-[11px] text-slate-400">{L('Un employé ne peut appartenir qu’à une seule équipe : il sera retiré de son équipe actuelle.', 'لا يمكن للموظف الانتماء لأكثر من فرقة.')}</p>
      </FormSection>
      <div className="grid gap-5 lg:grid-cols-2">
        <FormSection title={L('Véhicules affectés', 'المركبات المخصصة')}>
          <div className="scroll-thin max-h-48 overflow-y-auto pe-1"><CheckboxGroup columns={1} options={state.vehicles.map((v) => ({ value: v.id, label: `${v.code} · ${v.registration} — ${v.brand}` }))} value={values.vehicleIds} onChange={(v) => set('vehicleIds', v)} /></div>
        </FormSection>
        <FormSection title={L('Zones de collecte', 'مناطق الجمع')}>
          <div className="scroll-thin max-h-48 overflow-y-auto pe-1"><CheckboxGroup columns={1} options={state.zones.map((z) => ({ value: z.id, label: `${z.code} — ${z.commune}` }))} value={values.zoneIds} onChange={(v) => set('zoneIds', v)} /></div>
        </FormSection>
      </div>
    </Modal>
  );
}
