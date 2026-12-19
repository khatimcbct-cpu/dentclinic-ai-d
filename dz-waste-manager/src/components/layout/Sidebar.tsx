import { NavLink } from 'react-router-dom';
import { X, FlaskConical } from 'lucide-react';
import { NAV, GUIDE_ITEM } from './navigation';
import { LogoMark } from './Logo';
import { useI18n } from '../../i18n/I18nContext';
import { useData } from '../../store/DataStore';

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tl, L } = useI18n();
  const { state } = useData();
  const counts: Record<string, number> = {
    '/operations': state.operations.filter((o) => o.status === 'pending').length,
    '/complaints': state.complaints.filter((c) => c.status === 'new').length,
  };
  const link = (to: string) =>
    ({ isActive }: { isActive: boolean }) =>
      `group flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition ${isActive ? 'bg-white/12 text-white shadow-inner ring-1 ring-white/10' : 'text-forest-100/75 hover:bg-white/6 hover:text-white'} ${to === '/guide' ? 'mt-1' : ''}`;

  return (
    <>
      <div className={`fixed inset-0 z-40 bg-slate-900/50 transition lg:hidden ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`} onClick={onClose} />
      <aside
        className={`fixed inset-y-0 start-0 z-50 flex w-[264px] flex-col bg-gradient-to-b from-forest-900 to-forest-950 text-white transition-transform duration-300 ${open ? 'translate-x-0' : 'max-lg:-translate-x-full max-lg:rtl:translate-x-full'}`}
      >
        <div className="flex h-16 items-center justify-between gap-2 border-b border-white/8 px-4">
          <NavLink to="/" className="flex items-center gap-2.5" onClick={onClose}>
            {state.settings.logo ? <img src={state.settings.logo} alt="" className="size-9 rounded-lg bg-white object-contain p-0.5" /> : <LogoMark />}
            <div className="leading-tight">
              <p className="text-[15px] font-bold tracking-tight">DZ Waste Manager</p>
              <p className="text-[10px] font-medium text-leaf-300">{L('Gestion intelligente des déchets', 'التسيير الذكي للنفايات')}</p>
            </div>
          </NavLink>
          <button className="rounded-md p-1 text-white/70 hover:bg-white/10 lg:hidden" onClick={onClose} aria-label="Fermer">
            <X className="size-5" />
          </button>
        </div>
        <nav className="sidebar-scroll flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {NAV.map((g) => (
            <div key={g.fr}>
              <p className="mb-1.5 px-3 text-[10px] font-bold tracking-[0.12em] text-forest-300/70 uppercase">{tl(g)}</p>
              <div className="space-y-0.5">
                {g.items.map((it) => (
                  <NavLink key={it.to} to={it.to} end={it.to === '/'} className={link(it.to)} onClick={onClose}>
                    <it.icon className="size-[18px] shrink-0 opacity-90" />
                    <span className="flex-1 truncate">{tl(it)}</span>
                    {counts[it.to] ? <span className="rounded-full bg-leaf-400 px-1.5 text-[10px] font-bold text-forest-950">{counts[it.to]}</span> : null}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
          <div className="border-t border-white/8 pt-3">
            <NavLink to={GUIDE_ITEM.to} className={link(GUIDE_ITEM.to)} onClick={onClose}>
              <GUIDE_ITEM.icon className="size-[18px] shrink-0" />
              <span className="flex-1">{tl(GUIDE_ITEM)}</span>
            </NavLink>
          </div>
        </nav>
        <div className="m-3 rounded-xl border border-amber-300/20 bg-amber-300/10 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
            <FlaskConical className="size-3.5" /> {L('Mode démonstration', 'وضع العرض')}
          </p>
          <p className="mt-1 text-[11px] leading-snug text-amber-100/70">
            {L('Toutes les données sont fictives et enregistrées uniquement dans ce navigateur.', 'جميع البيانات وهمية ومحفوظة في هذا المتصفح فقط.')}
          </p>
        </div>
      </aside>
    </>
  );
}
