import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, Languages, LogOut, Menu, RotateCcw, Search, Settings, AlertTriangle, Info, AlertOctagon, Presentation } from 'lucide-react';
import { DEMO_USER_ID } from '../../data/seed';
import { useI18n } from '../../i18n/I18nContext';
import { useData } from '../../store/DataStore';
import { useAlerts } from '../../lib/alerts';
import { useFeedback } from '../ui';
import { Avatar } from '../ui/Misc';
import { fullName } from '../../lib/format';
import { ROLE } from '../../data/constants';

function useClickOutside(ref: React.RefObject<HTMLElement | null>, cb: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && cb();
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [ref, cb]);
}

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { L, lang, setLang, tl } = useI18n();
  const { state, resetDemo } = useData();
  const { confirm, toast } = useFeedback();
  const alerts = useAlerts();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [openSearch, setOpenSearch] = useState(false);
  const [openBell, setOpenBell] = useState(false);
  const [openUser, setOpenUser] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);
  useClickOutside(searchRef, () => setOpenSearch(false));
  useClickOutside(bellRef, () => setOpenBell(false));
  useClickOutside(userRef, () => setOpenUser(false));

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    const r: { label: string; sub: string; to: string; kind: string }[] = [];
    state.operations.forEach((o) => (o.reference + o.title).toLowerCase().includes(s) && r.push({ label: o.reference, sub: o.title, to: `/operations/${o.id}`, kind: L('Opération', 'عملية') }));
    state.vehicles.forEach((v) => (v.code + v.registration + v.brand).toLowerCase().includes(s) && r.push({ label: `${v.code} · ${v.registration}`, sub: `${v.brand} ${v.model}`, to: `/fleet/${v.id}`, kind: L('Véhicule', 'مركبة') }));
    state.employees.forEach((e) => (fullName(e) + e.matricule).toLowerCase().includes(s) && r.push({ label: fullName(e), sub: e.matricule, to: `/employees/${e.id}`, kind: L('Employé', 'موظف') }));
    state.containers.forEach((c) => (c.code + c.address).toLowerCase().includes(s) && r.push({ label: c.code, sub: c.address, to: `/containers/${c.id}`, kind: L('Conteneur', 'حاوية') }));
    state.zones.forEach((z) => (z.code + z.name).toLowerCase().includes(s) && r.push({ label: z.code, sub: z.name, to: `/zones/${z.id}`, kind: L('Zone', 'منطقة') }));
    state.complaints.forEach((c) => (c.reference + c.citizenName + c.address).toLowerCase().includes(s) && r.push({ label: c.reference, sub: c.address, to: `/complaints/${c.id}`, kind: L('Réclamation', 'شكوى') }));
    state.teams.forEach((t) => t.name.toLowerCase().includes(s) && r.push({ label: t.name, sub: t.code, to: `/teams/${t.id}`, kind: L('Équipe', 'فرقة') }));
    return r.slice(0, 9);
  }, [q, state, L]);

  const me = state.users.find((u) => u.id === DEMO_USER_ID) ?? state.users[0];
  const levelIcon = { critical: AlertOctagon, warning: AlertTriangle, info: Info };
  const levelColor = { critical: 'text-red-600 bg-red-50', warning: 'text-amber-600 bg-amber-50', info: 'text-sky-600 bg-sky-50' };

  const doReset = async () => {
    setOpenUser(false);
    if (
      await confirm({
        title: L('Réinitialiser la démonstration ?', 'إعادة تعيين العرض؟'),
        message: L('Toutes les modifications effectuées seront perdues et les données fictives initiales seront rechargées.', 'ستفقد جميع التعديلات وسيتم إعادة تحميل البيانات الوهمية الأصلية.'),
        danger: true,
        confirmLabel: L('Réinitialiser', 'إعادة تعيين'),
      })
    ) {
      resetDemo();
      toast('success', L('Démo réinitialisée', 'تمت إعادة التعيين'), L('Les données fictives initiales ont été restaurées.', 'تمت استعادة البيانات الأصلية.'));
      navigate('/');
    }
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:px-6">
      <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={onMenu} aria-label="Menu">
        <Menu className="size-5" />
      </button>

      <div ref={searchRef} className="relative max-w-md flex-1">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpenSearch(true);
          }}
          onFocus={() => setOpenSearch(true)}
          placeholder={L('Recherche globale : opération, véhicule, employé, conteneur…', 'بحث شامل: عملية، مركبة، موظف، حاوية…')}
          className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 ps-9 pe-3 text-sm outline-none transition focus:border-forest-400 focus:bg-white focus:ring-3 focus:ring-forest-500/10"
        />
        {openSearch && q.trim().length >= 2 && (
          <div className="absolute inset-x-0 top-12 z-50 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl animate-fade-in">
            {results.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-slate-500">{L('Aucun résultat', 'لا توجد نتائج')}</p>
            ) : (
              results.map((r, i) => (
                <button
                  key={i}
                  onClick={() => {
                    navigate(r.to);
                    setQ('');
                    setOpenSearch(false);
                  }}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-start hover:bg-forest-50"
                >
                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">{r.kind}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-900">{r.label}</span>
                    <span className="block truncate text-xs text-slate-500">{r.sub}</span>
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div className="ms-auto flex items-center gap-1.5">
        <Link to="/guide" className="hidden items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-forest-700 hover:bg-forest-50 xl:inline-flex">
          <Presentation className="size-4" /> {L('Guide démo', 'دليل العرض')}
        </Link>
        <button onClick={() => setLang(lang === 'fr' ? 'ar' : 'fr')} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50" title={L('Changer de langue', 'تغيير اللغة')}>
          <Languages className="size-4" />
          {lang === 'fr' ? 'العربية' : 'Français'}
        </button>

        <div ref={bellRef} className="relative">
          <button onClick={() => setOpenBell((v) => !v)} className="relative inline-flex size-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100" aria-label="Notifications">
            <Bell className="size-5" />
            {alerts.length > 0 && <span className="absolute -end-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">{alerts.length > 99 ? '99+' : alerts.length}</span>}
          </button>
          {openBell && (
            <div className="absolute end-0 top-11 z-50 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl animate-fade-in">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <p className="text-sm font-semibold">{L('Alertes & notifications', 'التنبيهات والإشعارات')}</p>
                <span className="text-xs text-slate-500">{alerts.length}</span>
              </div>
              <div className="scroll-thin max-h-96 overflow-y-auto">
                {alerts.length === 0 && <p className="px-4 py-8 text-center text-sm text-slate-500">{L('Aucune alerte 🎉', 'لا توجد تنبيهات')}</p>}
                {alerts.slice(0, 25).map((a) => {
                  const Icon = levelIcon[a.level];
                  return (
                    <Link key={a.id} to={a.to} onClick={() => setOpenBell(false)} className="flex gap-3 border-b border-slate-50 px-4 py-2.5 hover:bg-slate-50">
                      <span className={`mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-lg ${levelColor[a.level]}`}>
                        <Icon className="size-3.5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-slate-900">{a.title}</span>
                        <span className="block truncate text-xs text-slate-500">{a.text}</span>
                      </span>
                    </Link>
                  );
                })}
              </div>
              <Link to="/" onClick={() => setOpenBell(false)} className="block border-t border-slate-100 py-2.5 text-center text-xs font-semibold text-forest-700 hover:bg-forest-50">
                {L('Voir le tableau de bord', 'عرض لوحة القيادة')}
              </Link>
            </div>
          )}
        </div>

        <div ref={userRef} className="relative">
          <button onClick={() => setOpenUser((v) => !v)} className="flex items-center gap-2 rounded-lg p-1 pe-2 hover:bg-slate-100">
            <Avatar name={me?.fullName ?? 'Admin Démo'} size="sm" />
            <span className="hidden text-start leading-tight md:block">
              <span className="block text-xs font-semibold text-slate-900">{me?.fullName ?? 'Admin Démo'}</span>
              <span className="block text-[10px] text-slate-500">{me ? tl(ROLE[me.role]) : ''}</span>
            </span>
            <ChevronDown className="hidden size-3.5 text-slate-400 md:block" />
          </button>
          {openUser && (
            <div className="absolute end-0 top-11 z-50 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl animate-fade-in">
              <div className="border-b border-slate-100 px-4 py-3">
                <p className="text-sm font-semibold">{me?.fullName}</p>
                <p className="text-xs text-slate-500">{me?.email}</p>
                <p className="mt-1 text-[11px] text-amber-700">{L('Compte de démonstration', 'حساب تجريبي')}</p>
              </div>
              <Link to="/settings" onClick={() => setOpenUser(false)} className="flex items-center gap-2 px-4 py-2 text-sm hover:bg-slate-50">
                <Settings className="size-4 text-slate-400" /> {L('Paramètres', 'الإعدادات')}
              </Link>
              <button onClick={doReset} className="flex w-full items-center gap-2 px-4 py-2 text-sm hover:bg-slate-50">
                <RotateCcw className="size-4 text-slate-400" /> {L('Réinitialiser la démo', 'إعادة تعيين العرض')}
              </button>
              <button
                onClick={() => {
                  setOpenUser(false);
                  toast('info', L('Mode démonstration', 'وضع العرض'), L('La déconnexion est désactivée dans la démo : aucune authentification réelle.', 'تسجيل الخروج معطل في العرض: لا توجد مصادقة حقيقية.'));
                }}
                className="flex w-full items-center gap-2 px-4 py-2 text-sm text-slate-500 hover:bg-slate-50"
              >
                <LogOut className="size-4 text-slate-400" /> {L('Déconnexion', 'تسجيل الخروج')}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
