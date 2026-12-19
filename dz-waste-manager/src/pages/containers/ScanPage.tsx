import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, CheckCircle2, Keyboard, MapPin, ScanLine, ShieldAlert, Sparkles, Weight, RotateCcw } from 'lucide-react';
import { Badge, Button, Card, CardHeader, Input, PageHeader, ProgressBar, Select, StatusBadge, useFeedback } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import { useData, useLookups } from '../../store/DataStore';
import { CONTAINER_STATUS, CONTAINER_TYPE, WASTE_CATEGORY } from '../../data/constants';
import { fmtDateTime, fmtKg } from '../../lib/format';
import type { Container, WasteRecord } from '../../types';
import { CollectionRecordModal } from './CollectionRecordModal';
import { qrPayload } from './ContainerForms';
import { QRCodeSVG } from 'qrcode.react';

/** QR scanning SIMULATION — no camera access; decodes a chosen demo QR payload */
export default function ScanPage() {
  const { L, tl } = useI18n();
  const { state, update } = useData();
  const lk = useLookups();
  const { toast } = useFeedback();
  const [scanning, setScanning] = useState(false);
  const [found, setFound] = useState<Container | null>(null);
  const [manual, setManual] = useState('');
  const [pick, setPick] = useState('');
  const [collect, setCollect] = useState(false);
  const [last, setLast] = useState<WasteRecord | null>(null);
  const [error, setError] = useState('');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const decode = (payload: string) => {
    const code = payload.replace(/^DZWM:/i, '').trim().toUpperCase();
    const c = state.containers.find((x) => x.code === code);
    if (!c) {
      setError(L(`QR non reconnu : « ${payload} »`, `رمز غير معروف: « ${payload} »`));
      setFound(null);
      toast('error', L('QR non reconnu', 'رمز غير معروف'));
      return;
    }
    setError('');
    setFound(c);
    setLast(null);
    toast('success', L('QR code décodé', 'تم فك الرمز'), c.code);
  };

  const simulate = (payload?: string) => {
    setScanning(true);
    setFound(null);
    setError('');
    const target = payload ?? qrPayload(state.containers.filter((c) => c.qrGenerated)[Math.floor(Math.random() * state.containers.filter((c) => c.qrGenerated).length)] ?? state.containers[0]);
    timer.current = window.setTimeout(() => {
      setScanning(false);
      decode(target);
    }, 1600);
  };

  const live = found ? state.containers.find((c) => c.id === found.id) ?? found : null;
  const zone = live ? lk.zones.get(live.zoneId) : undefined;

  return (
    <>
      <PageHeader breadcrumbs={[{ label: L('Conteneurs', 'الحاويات'), to: '/containers' }, { label: L('Scan QR', 'مسح QR') }]} icon={ScanLine} title={L('Scan de conteneur (simulation)', 'مسح الحاوية (محاكاة)')} subtitle={L('Interface agent terrain : scannez le QR collé sur le conteneur pour enregistrer une collecte', 'واجهة العون الميداني: امسح رمز QR الملصق على الحاوية لتسجيل الجمع')} />
      <div className="grid gap-4 xl:grid-cols-[420px_1fr]">
        <div className="space-y-4">
          <div className="mx-auto w-full max-w-[380px] rounded-[2.2rem] border-[10px] border-slate-900 bg-slate-900 shadow-2xl">
            <div className="relative aspect-[9/14] overflow-hidden rounded-[1.6rem] bg-gradient-to-b from-slate-800 to-slate-950">
              <div className="absolute inset-x-0 top-0 flex items-center justify-between px-5 py-3 text-[10px] font-semibold text-white/80"><span>DZ Waste — Agent</span><span>{L('Mode démo', 'وضع العرض')}</span></div>
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="relative size-56">
                  <div className="absolute inset-0 rounded-2xl border-2 border-white/15" />
                  {['top-0 start-0 border-t-4 border-s-4 rounded-ss-2xl', 'top-0 end-0 border-t-4 border-e-4 rounded-se-2xl', 'bottom-0 start-0 border-b-4 border-s-4 rounded-es-2xl', 'bottom-0 end-0 border-b-4 border-e-4 rounded-ee-2xl'].map((k) => <span key={k} className={`absolute size-10 border-leaf-400 ${k}`} />)}
                  {scanning && <span className="absolute inset-x-3 h-0.5 animate-scan bg-leaf-400 shadow-[0_0_14px_4px_rgba(127,203,59,0.7)]" />}
                  <div className="absolute inset-6 flex items-center justify-center">
                    {live && !scanning ? (
                      <div className="flex flex-col items-center text-center text-white animate-fade-in"><CheckCircle2 className="size-14 text-leaf-400" /><p className="mt-2 font-mono text-sm font-bold">{live.code}</p></div>
                    ) : scanning ? (
                      <p className="text-xs font-medium text-white/80">{L('Recherche du QR code…', 'جاري البحث عن الرمز…')}</p>
                    ) : (
                      <Camera className="size-12 text-white/25" />
                    )}
                  </div>
                </div>
              </div>
              <div className="absolute inset-x-0 bottom-0 space-y-2 p-5">
                <p className="text-center text-[11px] text-white/60">{L('Aucun accès caméra : le scan est simulé localement', 'لا يتم استعمال الكاميرا: المسح محاكى محليا')}</p>
                <button disabled={scanning} onClick={() => simulate()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-leaf-400 py-3 text-sm font-bold text-forest-950 transition hover:bg-leaf-300 disabled:opacity-60">
                  <ScanLine className="size-5" /> {scanning ? L('Scan en cours…', 'جاري المسح…') : L('Simuler un scan', 'محاكاة المسح')}
                </button>
              </div>
            </div>
          </div>
          <Card>
            <CardHeader icon={Keyboard} title={L('Autres méthodes', 'طرق أخرى')} />
            <div className="space-y-3">
              <div className="flex gap-2">
                <Select value={pick} onChange={(e) => setPick(e.target.value)} options={state.containers.map((c) => ({ value: c.id, label: `${c.code} — ${c.address}` }))} placeholder={L('Choisir le QR d’un conteneur…', 'اختر رمز حاوية…')} />
                <Button variant="secondary" disabled={!pick || scanning} onClick={() => { const c = state.containers.find((x) => x.id === pick)!; simulate(qrPayload(c)); }}>{L('Scanner', 'مسح')}</Button>
              </div>
              <div className="flex gap-2">
                <Input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="DZWM:CNT-16-0001" dir="ltr" onKeyDown={(e) => e.key === 'Enter' && manual && decode(manual)} />
                <Button variant="outline" disabled={!manual} onClick={() => decode(manual)}>{L('Décoder', 'فك')}</Button>
              </div>
              {error && <p className="text-xs font-medium text-red-600">{error}</p>}
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          {!live ? (
            <Card className="flex min-h-80 flex-col items-center justify-center text-center">
              <Sparkles className="size-10 text-forest-300" />
              <p className="mt-3 font-semibold text-slate-800">{L('En attente d’un scan', 'في انتظار المسح')}</p>
              <p className="mt-1 max-w-md text-sm text-slate-500">{L('Lancez une simulation : la fiche du conteneur s’affiche et l’agent peut enregistrer la collecte en un clic. Le conteneur est automatiquement vidé et l’historique mis à jour.', 'ابدأ المحاكاة: تظهر بطاقة الحاوية ويمكن للعون تسجيل الجمع بنقرة واحدة.')}</p>
              <div className="mt-6 flex gap-4 opacity-80">
                {state.containers.filter((c) => c.qrGenerated).slice(0, 3).map((c) => (
                  <button key={c.id} onClick={() => simulate(qrPayload(c))} className="rounded-lg border border-slate-200 bg-white p-2 hover:border-forest-400" title={c.code}>
                    <QRCodeSVG value={qrPayload(c)} size={64} />
                    <p className="mt-1 font-mono text-[9px]">{c.code}</p>
                  </button>
                ))}
              </div>
            </Card>
          ) : (
            <Card className="animate-fade-in">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-emerald-700">✓ {L('Conteneur identifié', 'تم التعرف على الحاوية')}</p>
                  <h2 className="mt-1 font-mono text-2xl font-bold">{live.code}</h2>
                  <p className="text-sm text-slate-500">{tl(CONTAINER_TYPE[live.type])} · {tl(WASTE_CATEGORY[live.wasteCategory])}</p>
                </div>
                <StatusBadge map={CONTAINER_STATUS} value={live.status} />
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg bg-slate-50 p-3"><p className="flex items-center gap-1.5 text-xs text-slate-500"><MapPin className="size-3.5" /> {L('Emplacement', 'الموقع')}</p><p className="mt-1 text-sm font-medium">{live.address}</p><p className="text-xs text-slate-500">{zone?.code} · {zone?.wilaya}</p></div>
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">{L('Remplissage déclaré', 'الامتلاء المصرح')}</p><div className="mt-2"><ProgressBar value={live.fillLevel} showLabel /></div><p className="mt-1 text-xs text-slate-500">{L('Dernière collecte', 'آخر جمع')} : {fmtDateTime(live.lastCollection)}</p></div>
              </div>
              {last && (
                <div className="mt-4 flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                  <CheckCircle2 className="size-5" />
                  <span className="flex-1">{L(`Collecte ${last.reference} enregistrée — ${fmtKg(last.weightKg)}`, `تم تسجيل الجمع ${last.reference} — ${fmtKg(last.weightKg)}`)}</span>
                  <Link to="/waste" className="text-xs font-semibold underline">{L('Voir dans Déchets', 'عرض في النفايات')}</Link>
                </div>
              )}
              <div className="mt-5 flex flex-wrap gap-2">
                <Button variant="success" icon={Weight} onClick={() => setCollect(true)}>{L('Créer l’enregistrement de collecte', 'إنشاء سجل الجمع')}</Button>
                <Button variant="outline" icon={ShieldAlert} onClick={() => { update('containers', live.id, { status: 'damaged' }); toast('warning', L('Anomalie signalée', 'تم الإبلاغ عن عطب'), L('Conteneur marqué « Endommagé »', 'الحاوية معلمة « متضررة »')); }}>{L('Signaler une anomalie', 'الإبلاغ عن عطب')}</Button>
                <Link to={`/containers/${live.id}`}><Button variant="ghost">{L('Fiche complète', 'البطاقة الكاملة')}</Button></Link>
                <Button variant="ghost" icon={RotateCcw} onClick={() => { setFound(null); setLast(null); }}>{L('Nouveau scan', 'مسح جديد')}</Button>
              </div>
              <div className="mt-5 border-t border-slate-100 pt-4">
                <p className="mb-2 text-xs font-semibold text-slate-600">{L('Dernières collectes de ce conteneur', 'آخر عمليات الجمع لهذه الحاوية')}</p>
                <ul className="space-y-1">
                  {state.wasteRecords.filter((w) => w.containerId === live.id).slice(0, 5).map((w) => <li key={w.id} className="flex justify-between text-xs"><span>{fmtDateTime(w.date)} · {w.reference}</span><Badge tone="gray">{fmtKg(w.weightKg)}</Badge></li>)}
                </ul>
              </div>
            </Card>
          )}
        </div>
      </div>
      <CollectionRecordModal container={collect ? live : null} onClose={() => setCollect(false)} onDone={(w) => setLast(w)} />
    </>
  );
}
