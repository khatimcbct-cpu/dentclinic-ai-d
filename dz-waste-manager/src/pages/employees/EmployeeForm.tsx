import { useEffect } from 'react';
import { Button, Field, FormGrid, FormSection, Input, Modal, Select, useFeedback, useForm } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import { newId, useData } from '../../store/DataStore';
import { enumOptions, useOptions } from '../../lib/options';
import { DAYS, EMPLOYEE_STATUS, POSITION, SHIFT, WILAYAS } from '../../data/constants';
import { todayYmd } from '../../lib/format';
import type { Employee, EmployeeStatus, Position, Shift, Wilaya } from '../../types';

export const PHONE_RE = /^0[5-7]\d{8}$/;
export const formatPhone = (p: string) => {
  const d = p.replace(/\D/g, '');
  return d.length === 10 ? `${d.slice(0, 4)} ${d.slice(4, 6)} ${d.slice(6, 8)} ${d.slice(8)}` : p;
};

interface V {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  position: Position;
  teamId: string;
  wilaya: Wilaya;
  hireDate: string;
  salary: string;
  status: EmployeeStatus;
  shift: Shift;
  workDays: number[];
  licenseCategory: string;
}

export function EmployeeForm({ open, onClose, employee, onCreated }: { open: boolean; onClose: () => void; employee?: Employee; onCreated?: (e: Employee) => void }) {
  const { L, tl } = useI18n();
  const { state, create, mutate, log } = useData();
  const { toast } = useFeedback();
  const opts = useOptions();
  const init = (): V => ({
    firstName: employee?.firstName ?? '',
    lastName: employee?.lastName ?? '',
    phone: employee?.phone ?? '',
    email: employee?.email ?? '',
    position: employee?.position ?? 'worker',
    teamId: employee?.teamId ?? '',
    wilaya: employee?.wilaya ?? 'Alger',
    hireDate: employee?.hireDate ?? todayYmd(),
    salary: String(employee?.salary ?? 38000),
    status: employee?.status ?? 'active',
    shift: employee?.shift ?? 'morning',
    workDays: employee?.workDays ?? [0, 1, 2, 3, 4, 6],
    licenseCategory: employee?.licenseCategory ?? '',
  });
  const { values, set, errors, submit, reset } = useForm<V>(init(), (v) => ({
    firstName: v.firstName.trim().length < 2 ? L('Prénom requis', 'الاسم مطلوب') : undefined,
    lastName: v.lastName.trim().length < 2 ? L('Nom requis', 'اللقب مطلوب') : undefined,
    phone: !PHONE_RE.test(v.phone.replace(/\s/g, '')) ? L('Numéro mobile algérien invalide (05/06/07 + 8 chiffres)', 'رقم هاتف غير صالح (05/06/07 + 8 أرقام)') : undefined,
    email: v.email && !/^\S+@\S+\.\S+$/.test(v.email) ? L('E-mail invalide', 'بريد غير صالح') : undefined,
    salary: !(Number(v.salary) >= 20000) ? L('Salaire ≥ 20 000 DZD (SNMG)', 'الأجر ≥ 20000 دج') : undefined,
    licenseCategory: v.position === 'driver' && !v.licenseCategory ? L('Catégorie de permis requise pour un chauffeur', 'صنف الرخصة مطلوب للسائق') : undefined,
    workDays: v.workDays.length === 0 ? L('Au moins un jour', 'يوم واحد على الأقل') : undefined,
  }));
  useEffect(() => {
    if (open) reset(init());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, employee?.id]);

  const save = () =>
    submit((v) => {
      const data = {
        firstName: v.firstName.trim(),
        lastName: v.lastName.trim(),
        phone: formatPhone(v.phone),
        email: v.email.trim() || undefined,
        position: v.position,
        teamId: v.teamId || undefined,
        wilaya: v.wilaya,
        hireDate: v.hireDate,
        salary: Number(v.salary),
        status: v.status,
        shift: v.shift,
        workDays: v.workDays,
        licenseCategory: v.licenseCategory || undefined,
      };
      const syncTeam = (eid: string) =>
        mutate((s) => ({
          ...s,
          teams: s.teams.map((t) => {
            const memberIds = t.memberIds.filter((m) => m !== eid);
            let supervisorId = t.supervisorId === eid && t.id !== data.teamId ? undefined : t.supervisorId;
            if (t.id === data.teamId) {
              if (data.position === 'supervisor' && (!supervisorId || supervisorId === eid)) supervisorId = eid;
              else if (supervisorId !== eid) memberIds.push(eid);
            }
            return { ...t, memberIds, supervisorId };
          }),
        }));
      if (employee) {
        mutate((s) => ({ ...s, employees: s.employees.map((e) => (e.id === employee.id ? { ...e, ...data } : e)) }));
        syncTeam(employee.id);
        toast('success', L('Fiche employé mise à jour', 'تم تحديث بطاقة الموظف'), `${data.firstName} ${data.lastName}`);
      } else {
        const e: Employee = { id: newId('emp'), matricule: `DZW-${String(1000 + state.employees.length * 7 + 3).padStart(4, '0')}`, ...data, attendance: [{ date: todayYmd(), status: 'present' }], createdAt: new Date().toISOString() };
        create('employees', e);
        syncTeam(e.id);
        log({ module: 'employees', action: 'create', label: `Employé ${data.firstName} ${data.lastName} ajouté (${POSITION[data.position].fr})`, employeeIds: [e.id] });
        toast('success', L('Employé ajouté', 'تمت إضافة الموظف'), `${e.matricule} — ${data.firstName} ${data.lastName}`);
        onCreated?.(e);
      }
      onClose();
    });

  return (
    <Modal open={open} onClose={onClose} size="lg" title={employee ? L('Modifier l’employé', 'تعديل الموظف') : L('Ajouter un employé', 'إضافة موظف')} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={save}>{L('Enregistrer', 'حفظ')}</Button></>}>
      <FormSection title={L('Identité & contact', 'الهوية والاتصال')}>
        <FormGrid cols={3}>
          <Field label={L('Prénom', 'الاسم')} required error={errors.firstName}><Input value={values.firstName} onChange={(e) => set('firstName', e.target.value)} invalid={!!errors.firstName} /></Field>
          <Field label={L('Nom', 'اللقب')} required error={errors.lastName}><Input value={values.lastName} onChange={(e) => set('lastName', e.target.value)} invalid={!!errors.lastName} /></Field>
          <Field label={L('Téléphone', 'الهاتف')} required error={errors.phone}><Input value={values.phone} onChange={(e) => set('phone', e.target.value)} invalid={!!errors.phone} placeholder="0550 12 34 56" dir="ltr" /></Field>
          <Field label="E-mail" error={errors.email}><Input type="email" value={values.email} onChange={(e) => set('email', e.target.value)} dir="ltr" /></Field>
          <Field label="Wilaya"><Select value={values.wilaya} onChange={(e) => set('wilaya', e.target.value as Wilaya)} options={WILAYAS.map((w) => ({ value: w.name, label: L(w.name, w.ar) }))} /></Field>
          <Field label={L('Date d’embauche', 'تاريخ التوظيف')}><Input type="date" value={values.hireDate} onChange={(e) => set('hireDate', e.target.value)} /></Field>
        </FormGrid>
      </FormSection>
      <FormSection title={L('Poste & affectation', 'المنصب والتخصيص')}>
        <FormGrid cols={3}>
          <Field label={L('Poste', 'المنصب')} required><Select value={values.position} onChange={(e) => set('position', e.target.value as Position)} options={enumOptions(POSITION, tl)} /></Field>
          <Field label={L('Équipe', 'الفرقة')}><Select value={values.teamId} onChange={(e) => set('teamId', e.target.value)} options={opts.teams} placeholder={L('— Sans équipe —', '— بدون فرقة —')} /></Field>
          <Field label={L('Statut', 'الحالة')}><Select value={values.status} onChange={(e) => set('status', e.target.value as EmployeeStatus)} options={enumOptions(EMPLOYEE_STATUS, tl)} /></Field>
          <Field label={L('Salaire mensuel (DZD)', 'الأجر الشهري (دج)')} error={errors.salary}><Input type="number" value={values.salary} onChange={(e) => set('salary', e.target.value)} invalid={!!errors.salary} /></Field>
          {values.position === 'driver' && (
            <Field label={L('Catégorie de permis', 'صنف الرخصة')} required error={errors.licenseCategory}>
              <Select value={values.licenseCategory} onChange={(e) => set('licenseCategory', e.target.value)} options={['B', 'C1', 'C', 'CE'].map((x) => ({ value: x, label: x }))} placeholder="—" invalid={!!errors.licenseCategory} />
            </Field>
          )}
        </FormGrid>
      </FormSection>
      <FormSection title={L('Horaires de travail', 'أوقات العمل')}>
        <FormGrid>
          <Field label={L('Équipe horaire', 'الفترة')}><Select value={values.shift} onChange={(e) => set('shift', e.target.value as Shift)} options={enumOptions(SHIFT, tl)} /></Field>
          <Field label={L('Jours travaillés', 'أيام العمل')} error={errors.workDays}>
            <div className="flex flex-wrap gap-1">
              {DAYS.map((d, i) => {
                const on = values.workDays.includes(i);
                return (
                  <button key={i} type="button" onClick={() => set('workDays', on ? values.workDays.filter((x) => x !== i) : [...values.workDays, i].sort())} className={`rounded-md px-2 py-1.5 text-xs font-semibold ${on ? 'bg-forest-700 text-white' : 'bg-slate-100 text-slate-500'}`}>
                    {tl(d)}
                  </button>
                );
              })}
            </div>
          </Field>
        </FormGrid>
      </FormSection>
    </Modal>
  );
}
