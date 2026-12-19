import { useMemo } from 'react';
import { useData } from '../store/DataStore';
import { useI18n, type Bilingual } from '../i18n/I18nContext';
import { fullName } from './format';
import { POSITION } from '../data/constants';

export const enumOptions = <K extends string>(map: Record<K, Bilingual>, tl: (b: Bilingual) => string) =>
  (Object.keys(map) as K[]).map((k) => ({ value: k, label: tl(map[k]) }));

/** Select options built from the centralized demo data */
export function useOptions() {
  const { state } = useData();
  const { tl } = useI18n();
  return useMemo(
    () => ({
      zones: state.zones.map((z) => ({ value: z.id, label: `${z.code} — ${z.name}` })),
      teams: state.teams.map((t) => ({ value: t.id, label: `${t.code} — ${t.name}` })),
      vehicles: state.vehicles.map((v) => ({ value: v.id, label: `${v.code} · ${v.registration} (${v.brand})` })),
      drivers: state.employees.filter((e) => e.position === 'driver').map((e) => ({ value: e.id, label: `${fullName(e)} — ${e.matricule}` })),
      supervisors: state.employees.filter((e) => e.position === 'supervisor' || e.position === 'operations_manager').map((e) => ({ value: e.id, label: fullName(e) })),
      employees: state.employees.map((e) => ({ value: e.id, label: `${fullName(e)} — ${tl(POSITION[e.position])}` })),
      facilities: state.facilities.map((f) => ({ value: f.id, label: f.name })),
      organizations: state.organizations.map((o) => ({ value: o.id, label: o.name })),
      wilayas: ['Alger', 'Blida', 'Oran', 'Constantine', 'Sétif', 'Béjaïa'].map((w) => ({ value: w, label: w })),
    }),
    [state, tl],
  );
}
