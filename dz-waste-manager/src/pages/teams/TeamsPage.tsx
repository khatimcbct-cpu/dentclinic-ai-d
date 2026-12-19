import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Clock, MapPinned, Pencil, Plus, Trash2, Truck, Users, Download } from 'lucide-react';
import { Avatar, Badge, Button, Card, FilterSelect, IconButton, PageHeader, ProgressBar, SearchBar, Toolbar, useFeedback } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { enumOptions } from '../../lib/options';
import { DAYS, SHIFT } from '../../data/constants';
import { fmtTons, fullName } from '../../lib/format';
import { exportCsv } from '../../lib/csv';
import type { Team } from '../../types';
import { TeamForm } from './TeamForm';

export default function TeamsPage() {
  const { L, tl } = useI18n();
  const { state, mutate, log } = useData();
  const lk = useLookups();
  const navigate = useNavigate();
  const { confirm, toast } = useFeedback();
  const [q, setQ] = useState('');
  const [shift, setShift] = useState('');
  const [form, setForm] = useState(false);
  const [editing, setEditing] = useState<Team | undefined>();

  const tonnage = useMemo(() => {
    const m = new Map<string, number>();
    const since = Date.now() - 30 * 86400000;
    state.wasteRecords.forEach((w) => w.teamId && new Date(w.date).getTime() >= since && m.set(w.teamId, (m.get(w.teamId) ?? 0) + w.weightKg));
    return m;
  }, [state.wasteRecords]);

  const rows = state.teams.filter((t) => (!shift || t.shift === shift) && (!q || `${t.name} ${t.code}`.toLowerCase().includes(q.toLowerCase())));

  const del = async (t: Team) => {
    if (state.operations.some((o) => o.teamId === t.id && ['assigned', 'in_progress'].includes(o.status))) return toast('error', L('Suppression impossible', 'تعذر الحذف'), L('Cette équipe a des opérations en cours.', 'لهذه الفرقة عمليات جارية.'));
    if (await confirm({ title: L('Supprimer l’équipe ?', 'حذف الفرقة؟'), message: L(`${t.name} sera supprimée. Ses membres et véhicules seront libérés.`, `سيتم حذف ${t.name}.`), danger: true, confirmLabel: L('Supprimer', 'حذف') })) {
      mutate((s) => ({ ...s, teams: s.teams.filter((x) => x.id !== t.id), employees: s.employees.map((e) => (e.teamId === t.id ? { ...e, teamId: undefined } : e)), vehicles: s.vehicles.map((v) => (v.teamId === t.id ? { ...v, teamId: undefined } : v)), zones: s.zones.map((z) => ({ ...z, teamIds: z.teamIds.filter((x) => x !== t.id) })) }));
      log({ module: 'teams', action: 'delete', label: `${t.name} supprimée` });
      toast('success', L('Équipe supprimée', 'تم حذف الفرقة'));
    }
  };

  return (
    <>
      <PageHeader
        icon={Users}
        title={L('Gestion des équipes', 'تسيير الفرق')}
        subtitle={L('Composition, superviseurs, véhicules, plannings et performance', 'التشكيلة، المشرفون، المركبات، الجداول والأداء')}
        actions={
          <>
            <Button variant="outline" icon={Download} onClick={() => { exportCsv('equipes', rows, [{ header: 'Code', value: (t) => t.code }, { header: 'Nom', value: (t) => t.name }, { header: 'Chef', value: (t) => fullName(lk.employees.get(t.supervisorId ?? '')) }, { header: 'Membres', value: (t) => t.memberIds.length + 1 }, { header: 'Véhicules', value: (t) => t.vehicleIds.length }, { header: 'Zones', value: (t) => t.zoneIds.length }, { header: 'Horaire', value: (t) => SHIFT[t.shift].fr }, { header: 'Performance %', value: (t) => t.performance }, { header: 'Tonnage 30j (kg)', value: (t) => tonnage.get(t.id) ?? 0 }]); toast('success', L('Export CSV généré', 'تم التصدير')); }}>CSV</Button>
            <Button icon={Plus} onClick={() => { setEditing(undefined); setForm(true); }}>{L('Créer une équipe', 'إنشاء فرقة')}</Button>
          </>
        }
      />
      <Toolbar>
        <SearchBar value={q} onChange={setQ} />
        <FilterSelect value={shift} onChange={setShift} allLabel={L('Tous horaires', 'كل الفترات')} options={enumOptions(SHIFT, tl)} />
      </Toolbar>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((t) => {
          const sup = lk.employees.get(t.supervisorId ?? '');
          return (
            <Card key={t.id} className="group relative cursor-pointer overflow-hidden transition hover:shadow-md" padded={false}>
              <div className="h-1.5" style={{ background: t.color }} />
              <div className="p-5" onClick={() => navigate(`/teams/${t.id}`)}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold text-slate-400">{t.code}</p>
                    <h3 className="text-base font-bold text-slate-900">{t.name}</h3>
                  </div>
                  <div className="flex opacity-70 transition group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
                    <IconButton icon={Pencil} label={L('Modifier', 'تعديل')} onClick={() => { setEditing(t); setForm(true); }} />
                    <IconButton icon={Trash2} label={L('Supprimer', 'حذف')} className="hover:!bg-red-50 hover:!text-red-600" onClick={() => del(t)} />
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  {sup && <Avatar name={fullName(sup)} size="sm" color={t.color} />}
                  <div className="text-xs"><p className="font-semibold text-slate-800">{fullName(sup)}</p><p className="text-slate-500">{L('Chef d’équipe', 'رئيس الفرقة')}</p></div>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-slate-50 py-2"><Users className="mx-auto size-4 text-slate-400" /><p className="text-sm font-bold">{t.memberIds.length + (t.supervisorId ? 1 : 0)}</p><p className="text-[10px] text-slate-500">{L('membres', 'أعضاء')}</p></div>
                  <div className="rounded-lg bg-slate-50 py-2"><Truck className="mx-auto size-4 text-slate-400" /><p className="text-sm font-bold">{t.vehicleIds.length}</p><p className="text-[10px] text-slate-500">{L('véhicules', 'مركبات')}</p></div>
                  <div className="rounded-lg bg-slate-50 py-2"><MapPinned className="mx-auto size-4 text-slate-400" /><p className="text-sm font-bold">{t.zoneIds.length}</p><p className="text-[10px] text-slate-500">{L('zones', 'مناطق')}</p></div>
                </div>
                <div className="mt-4 space-y-2 text-xs">
                  <p className="flex items-center gap-1.5 text-slate-600"><Clock className="size-3.5" /> {tl(SHIFT[t.shift])} · {t.workDays.map((d) => tl(DAYS[d])).join(', ')}</p>
                  <div className="flex items-center justify-between"><span className="text-slate-500">{L('Tonnage 30 j', 'الحمولة 30 يوما')}</span><b>{fmtTons(tonnage.get(t.id) ?? 0)}</b></div>
                  <div><div className="mb-1 flex justify-between"><span className="text-slate-500">{L('Performance', 'الأداء')}</span><b>{t.performance}%</b></div><ProgressBar value={t.performance} tone="forest" /></div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1">{t.zoneIds.slice(0, 4).map((z) => <Badge key={z} tone="gray">{lk.zones.get(z)?.commune}</Badge>)}{t.zoneIds.length > 4 && <Badge>+{t.zoneIds.length - 4}</Badge>}</div>
              </div>
            </Card>
          );
        })}
        <button onClick={() => { setEditing(undefined); setForm(true); }} className="flex min-h-64 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 text-slate-500 transition hover:border-forest-400 hover:bg-forest-50/40 hover:text-forest-700">
          <Plus className="size-6" />
          <span className="text-sm font-semibold">{L('Nouvelle équipe', 'فرقة جديدة')}</span>
        </button>
      </div>
      {rows.length === 0 && <p className="mt-4 text-sm text-slate-500">{L('Aucune équipe ne correspond.', 'لا توجد فرق.')} <Link to="/teams" onClick={() => setQ('')} className="text-forest-700">{L('Réinitialiser', 'إعادة تعيين')}</Link></p>}
      <TeamForm open={form} onClose={() => setForm(false)} team={editing} onCreated={(t) => navigate(`/teams/${t.id}`)} />
    </>
  );
}
