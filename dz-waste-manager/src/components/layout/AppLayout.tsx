import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { FlaskConical, X } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { useI18n } from '../../i18n/I18nContext';
import { useData } from '../../store/DataStore';
import { setFormatPrefs } from '../../lib/format';

export function AppLayout() {
  const [menu, setMenu] = useState(false);
  const [banner, setBanner] = useState(() => sessionStorage.getItem('dzwm-banner') !== 'off');
  const [progress, setProgress] = useState(false);
  const location = useLocation();
  const { L } = useI18n();
  const { state } = useData();
  setFormatPrefs({ dateFormat: state.settings.dateFormat, weightUnit: state.settings.weightUnit });

  useEffect(() => {
    document.documentElement.dataset.accent = state.settings.accent;
  }, [state.settings.accent]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    setProgress(true);
    const t = setTimeout(() => setProgress(false), 450);
    return () => clearTimeout(t);
  }, [location.pathname]);

  return (
    <div className="min-h-screen">
      <Sidebar open={menu} onClose={() => setMenu(false)} />
      <div className="lg:ps-[264px]">
        {progress && <div className="fixed inset-x-0 top-0 z-[60] h-0.5 origin-left animate-[progress_0.45s_ease-out] bg-gradient-to-r from-leaf-400 to-forest-600 rtl:origin-right" />}
        {banner && (
          <div className="no-print flex items-center gap-2 bg-gradient-to-r from-amber-50 to-amber-100/70 px-4 py-2 text-xs text-amber-900 lg:px-6">
            <FlaskConical className="size-4 shrink-0" />
            <p className="flex-1">
              <b>{L('Démonstration interactive', 'عرض تفاعلي')}</b> —{' '}
              {L(
                'toutes les données (noms, véhicules, positions, montants) sont fictives et stockées localement dans votre navigateur. Aucune donnée n’est envoyée à un serveur.',
                'جميع البيانات (الأسماء، المركبات، المواقع، المبالغ) وهمية ومخزنة محليا في متصفحك. لا يتم إرسال أي بيانات إلى خادم.',
              )}{' '}
              <Link to="/guide" className="font-semibold underline">
                {L('Parcours de démo', 'مسارات العرض')}
              </Link>
            </p>
            <button
              onClick={() => {
                setBanner(false);
                sessionStorage.setItem('dzwm-banner', 'off');
              }}
              className="rounded p-0.5 hover:bg-amber-200/60"
              aria-label="Fermer"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}
        <Topbar onMenu={() => setMenu(true)} />
        <main key={location.pathname} className="mx-auto max-w-[1600px] animate-fade-in p-4 lg:p-6">
          <Outlet />
        </main>
        <footer className="no-print border-t border-slate-200 px-6 py-4 text-center text-[11px] text-slate-400">
          DZ Waste Manager · {L('Démonstration commerciale — données fictives', 'نسخة عرض تجارية — بيانات وهمية')} · © {new Date().getFullYear()}
        </footer>
      </div>
    </div>
  );
}
