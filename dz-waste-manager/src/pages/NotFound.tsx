import { Link } from 'react-router-dom';
import { Compass, Home } from 'lucide-react';
import { Button } from '../components/ui';
import { useI18n } from '../i18n/I18nContext';

export default function NotFound() {
  const { L } = useI18n();
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <span className="inline-flex size-16 items-center justify-center rounded-2xl bg-forest-50 text-forest-700"><Compass className="size-8" /></span>
      <p className="mt-6 text-5xl font-bold text-forest-800">404</p>
      <h1 className="mt-2 text-xl font-semibold">{L('Page introuvable', 'الصفحة غير موجودة')}</h1>
      <p className="mt-2 max-w-md text-sm text-slate-500">{L('La page demandée n’existe pas ou a été déplacée. Revenez au tableau de bord pour continuer la démo.', 'الصفحة المطلوبة غير موجودة. عد إلى لوحة القيادة لمواصلة العرض.')}</p>
      <div className="mt-6 flex gap-2">
        <Link to="/"><Button icon={Home}>{L('Tableau de bord', 'لوحة القيادة')}</Button></Link>
        <Link to="/guide"><Button variant="outline">{L('Guide de la démo', 'دليل العرض')}</Button></Link>
      </div>
    </div>
  );
}
