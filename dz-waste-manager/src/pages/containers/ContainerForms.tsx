import { useEffect, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Button, Field, FormGrid, Input, Modal, Select, useFeedback, useForm } from '../../components/ui';
import { MapView } from '../../components/map/MapView';
import { useI18n } from '../../i18n/I18nContext';
import { newId, useData } from '../../store/DataStore';
import { enumOptions, useOptions } from '../../lib/options';
import { CONTAINER_STATUS, CONTAINER_TYPE, WASTE_CATEGORY, WILAYAS } from '../../data/constants';
import { downloadBlob } from '../../lib/csv';
import { todayYmd } from '../../lib/format';
import type { Container, ContainerStatus, ContainerType, WasteCategory } from '../../types';

export const qrPayload = (c: Pick<Container, 'code'>) => `DZWM:${c.code}`;

export function ContainerForm({ open, onClose, container, onCreated }: { open: boolean; onClose: () => void; container?: Container; onCreated?: (c: Container) => void }) {
  const { L, tl } = useI18n();
  const { state, create, update, log } = useData();
  const { toast } = useFeedback();
  const opts = useOptions();
  interface V { type: ContainerType; zoneId: string; address: string; wasteCategory: WasteCategory; status: ContainerStatus; lat: number; lng: number; fillLevel: string }
  const init = (): V => ({ type: container?.type ?? 'bin_660', zoneId: container?.zoneId ?? '', address: container?.address ?? '', wasteCategory: container?.wasteCategory ?? 'household', status: container?.status ?? 'active', lat: container?.lat ?? 36.7538, lng: container?.lng ?? 3.0588, fillLevel: String(container?.fillLevel ?? 0) });
  const { values, set, errors, submit, reset } = useForm<V>(init(), (v) => ({
    zoneId: !v.zoneId ? L('Zone requise', 'المنطقة مطلوبة') : undefined,
    address: v.address.trim().length < 4 ? L('Adresse requise', 'العنوان مطلوب') : undefined,
    fillLevel: !(Number(v.fillLevel) >= 0 && Number(v.fillLevel) <= 100) ? '0–100' : undefined,
  }));
  useEffect(() => {
    if (open) reset(init());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, container?.id]);
  const zone = state.zones.find((z) => z.id === values.zoneId);
  const save = () =>
    submit((v) => {
      const data = { type: v.type, capacityL: CONTAINER_TYPE[v.type].capacity, zoneId: v.zoneId, address: v.address.trim(), wasteCategory: v.wasteCategory, status: v.status, lat: v.lat, lng: v.lng, fillLevel: Number(v.fillLevel) };
      if (container) {
        update('containers', container.id, data);
        toast('success', L('Conteneur mis à jour', 'تم تحديث الحاوية'), container.code);
      } else {
        const wcode = WILAYAS.find((w) => w.name === zone!.wilaya)!.code;
        const n = Math.max(0, ...state.containers.map((c) => Number(c.code.slice(-4)) || 0)) + 1;
        const c: Container = { id: newId('cnt'), code: `CNT-${wcode}-${String(n).padStart(4, '0')}`, ...data, installedAt: todayYmd(), qrGenerated: false };
        create('containers', c);
        log({ module: 'containers', action: 'create', label: `Conteneur ${c.code} enregistré (${zone!.commune})` });
        toast('success', L('Conteneur enregistré', 'تم تسجيل الحاوية'), c.code);
        onCreated?.(c);
      }
      onClose();
    });
  return (
    <Modal open={open} onClose={onClose} size="xl" title={container ? L(`Modifier ${container.code}`, `تعديل ${container.code}`) : L('Enregistrer un conteneur', 'تسجيل حاوية')} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={save}>{L('Enregistrer', 'حفظ')}</Button></>}>
      <div className="grid gap-5 lg:grid-cols-2">
        <FormGrid>
          <Field label={L('Type de conteneur', 'نوع الحاوية')} required><Select value={values.type} onChange={(e) => set('type', e.target.value as ContainerType)} options={enumOptions(CONTAINER_TYPE, tl)} /></Field>
          <Field label={L('Flux de déchets', 'نوع النفايات')}><Select value={values.wasteCategory} onChange={(e) => set('wasteCategory', e.target.value as WasteCategory)} options={enumOptions(WASTE_CATEGORY, tl)} /></Field>
          <Field label={L('Zone', 'المنطقة')} required error={errors.zoneId} className="sm:col-span-2">
            <Select value={values.zoneId} onChange={(e) => { set('zoneId', e.target.value); const z = state.zones.find((x) => x.id === e.target.value); if (z) { set('lat', z.lat); set('lng', z.lng); } }} options={opts.zones} placeholder="—" invalid={!!errors.zoneId} />
          </Field>
          <Field label={L('Adresse / emplacement', 'العنوان / الموقع')} required error={errors.address} className="sm:col-span-2"><Input value={values.address} onChange={(e) => set('address', e.target.value)} invalid={!!errors.address} placeholder={L('Ex. Rue Didouche Mourad, face à la poste', 'مثال: شارع ديدوش مراد')} /></Field>
          <Field label={L('État', 'الحالة')}><Select value={values.status} onChange={(e) => set('status', e.target.value as ContainerStatus)} options={enumOptions(CONTAINER_STATUS, tl)} /></Field>
          <Field label={L('Remplissage (%)', 'الامتلاء (%)')} error={errors.fillLevel}><Input type="number" min={0} max={100} value={values.fillLevel} onChange={(e) => set('fillLevel', e.target.value)} /></Field>
        </FormGrid>
        <div>
          <p className="label">{L('Position — cliquez sur la carte', 'الموقع — انقر على الخريطة')}</p>
          <MapView height={300} zones={zone ? [zone] : []} picked={{ lat: values.lat, lng: values.lng }} onPick={(lat, lng) => { set('lat', lat); set('lng', lng); }} />
          <p className="mt-1 text-xs text-slate-500 tabular-nums">{values.lat.toFixed(5)}, {values.lng.toFixed(5)}</p>
        </div>
      </div>
    </Modal>
  );
}

/** Printable QR label */
export function QrLabel({ container, size = 168 }: { container: Container; size?: number }) {
  const { L, tl } = useI18n();
  return (
    <div className="qr-label inline-flex flex-col items-center rounded-xl border-2 border-forest-800 bg-white p-4 text-center">
      <p className="text-[10px] font-bold tracking-widest text-forest-800 uppercase">DZ Waste Manager</p>
      <QRCodeSVG value={qrPayload(container)} size={size} level="M" marginSize={2} fgColor="#0a2318" />
      <p className="mt-1 font-mono text-sm font-bold">{container.code}</p>
      <p className="text-[10px] text-slate-500">{tl(CONTAINER_TYPE[container.type])}</p>
      <p className="mt-1 text-[9px] text-amber-700">{L('Étiquette de démonstration', 'ملصق تجريبي')}</p>
    </div>
  );
}

export function QrModal({ container, onClose }: { container: Container | null; onClose: () => void }) {
  const { L } = useI18n();
  const { update } = useData();
  const { toast } = useFeedback();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (container && !container.qrGenerated) update('containers', container.id, { qrGenerated: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [container?.id]);
  const svg = () => ref.current?.querySelector('svg');
  const downloadSvg = () => {
    const s = svg();
    if (!s) return;
    downloadBlob(new Blob([new XMLSerializer().serializeToString(s)], { type: 'image/svg+xml' }), `QR_${container!.code}.svg`);
    toast('success', L('QR code téléchargé (SVG)', 'تم تنزيل رمز QR'));
  };
  const downloadPng = () => {
    const s = svg();
    if (!s) return;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = 600;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 600, 600);
      ctx.drawImage(img, 0, 0, 600, 600);
      c.toBlob((b) => b && downloadBlob(b, `QR_${container!.code}.png`));
      toast('success', L('QR code téléchargé (PNG)', 'تم تنزيل رمز QR'));
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(s));
  };
  const print = () => {
    const w = window.open('', '_blank', 'width=420,height=560');
    if (!w || !ref.current) return;
    w.document.write(`<html><head><title>${container!.code}</title><style>body{font-family:sans-serif;display:flex;justify-content:center;padding:24px}.qr-label{border:2px solid #16442e;border-radius:12px;padding:16px;text-align:center}p{margin:4px 0}</style></head><body>${ref.current.innerHTML}<script>window.onload=()=>{window.print()}<\/script></body></html>`);
    w.document.close();
  };
  return (
    <Modal open={!!container} onClose={onClose} size="sm" title={L('QR code du conteneur', 'رمز QR للحاوية')} subtitle={container?.address} footer={<><Button variant="outline" onClick={downloadSvg}>SVG</Button><Button variant="outline" onClick={downloadPng}>PNG</Button><Button onClick={print}>{L('Imprimer l’étiquette', 'طباعة الملصق')}</Button></>}>
      <div ref={ref} className="flex justify-center">{container && <QrLabel container={container} size={200} />}</div>
      <p className="mt-3 text-center text-xs text-slate-500">{L('Contenu encodé', 'المحتوى المشفر')} : <code className="rounded bg-slate-100 px-1">{container && qrPayload(container)}</code></p>
    </Modal>
  );
}
