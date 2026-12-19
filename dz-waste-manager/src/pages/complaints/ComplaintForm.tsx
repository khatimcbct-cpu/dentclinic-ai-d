import { useEffect, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { Button, Field, FormGrid, FormSection, Input, Modal, Select, Textarea, useFeedback, useForm } from '../../components/ui';
import { MapView } from '../../components/map/MapView';
import { useI18n } from '../../i18n/I18nContext';
import { newId, useData } from '../../store/DataStore';
import { enumOptions, useOptions } from '../../lib/options';
import { COMPLAINT_CATEGORY, COMPLAINT_CHANNEL, PRIORITY } from '../../data/constants';
import { imageToDataUrl } from '../../lib/csv';
import { nextReference } from '../../lib/workflows';
import { PHONE_RE, formatPhone } from '../employees/EmployeeForm';
import type { Complaint, ComplaintCategory, ComplaintChannel, Priority } from '../../types';

export function ComplaintForm({ open, onClose, complaint, onCreated }: { open: boolean; onClose: () => void; complaint?: Complaint; onCreated?: (c: Complaint) => void }) {
  const { L, tl } = useI18n();
  const { state, create, update, log } = useData();
  const { toast } = useFeedback();
  const opts = useOptions();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  interface V { citizenName: string; citizenPhone: string; category: ComplaintCategory; channel: ComplaintChannel; description: string; address: string; zoneId: string; lat: number; lng: number; priority: Priority; photo?: string }
  const init = (): V => ({ citizenName: complaint?.citizenName ?? '', citizenPhone: complaint?.citizenPhone ?? '', category: complaint?.category ?? 'overflow', channel: complaint?.channel ?? 'phone', description: complaint?.description ?? '', address: complaint?.address ?? '', zoneId: complaint?.zoneId ?? '', lat: complaint?.lat ?? 36.7538, lng: complaint?.lng ?? 3.0588, priority: complaint?.priority ?? 'normal', photo: complaint?.photo });
  const { values, set, errors, submit, reset } = useForm<V>(init(), (v) => ({
    citizenName: v.citizenName.trim().length < 3 ? L('Nom du citoyen requis', 'اسم المواطن مطلوب') : undefined,
    citizenPhone: !PHONE_RE.test(v.citizenPhone.replace(/\s/g, '')) && !/^0[2-4]\d{7}$/.test(v.citizenPhone.replace(/\s/g, '')) ? L('Numéro de téléphone invalide', 'رقم هاتف غير صالح') : undefined,
    description: v.description.trim().length < 10 ? L('Description trop courte (10 caractères min.)', 'وصف قصير جدا') : undefined,
    address: v.address.trim().length < 4 ? L('Adresse requise', 'العنوان مطلوب') : undefined,
    zoneId: !v.zoneId ? L('Zone requise', 'المنطقة مطلوبة') : undefined,
  }));
  useEffect(() => {
    if (open) reset(init());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, complaint?.id]);

  const onFile = async (f?: File) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast('error', L('Format non supporté', 'صيغة غير مدعومة'), L('Choisissez une image (JPG, PNG)', 'اختر صورة'));
    setUploading(true);
    try {
      set('photo', await imageToDataUrl(f));
    } catch {
      toast('error', L('Image illisible', 'صورة غير صالحة'));
    }
    setUploading(false);
  };

  const zone = state.zones.find((z) => z.id === values.zoneId);
  const save = () =>
    submit((v) => {
      const data = { citizenName: v.citizenName.trim(), citizenPhone: formatPhone(v.citizenPhone), category: v.category, channel: v.channel, description: v.description.trim(), address: v.address.trim(), zoneId: v.zoneId, lat: v.lat, lng: v.lng, priority: v.priority, photo: v.photo };
      if (complaint) {
        update('complaints', complaint.id, data);
        toast('success', L('Réclamation mise à jour', 'تم تحديث الشكوى'), complaint.reference);
      } else {
        const c: Complaint = { id: newId('cpl'), reference: nextReference('REQ-', state.complaints.map((x) => x.reference)), ...data, status: 'new', createdAt: new Date().toISOString(), history: [{ date: new Date().toISOString(), label: 'Réclamation enregistrée', by: 'Admin Démo', note: `Canal : ${COMPLAINT_CHANNEL[v.channel].fr}` }] };
        create('complaints', c);
        log({ module: 'complaints', action: 'create', label: `${c.reference} — nouvelle réclamation (${COMPLAINT_CATEGORY[c.category].fr})`, entityId: c.id });
        toast('success', L('Réclamation enregistrée', 'تم تسجيل الشكوى'), c.reference);
        onCreated?.(c);
      }
      onClose();
    });

  return (
    <Modal open={open} onClose={onClose} size="xl" title={complaint ? L(`Modifier ${complaint.reference}`, `تعديل ${complaint.reference}`) : L('Nouvelle réclamation citoyenne', 'شكوى مواطن جديدة')} footer={<><Button variant="outline" onClick={onClose}>{L('Annuler', 'إلغاء')}</Button><Button onClick={save} loading={uploading}>{L('Enregistrer', 'حفظ')}</Button></>}>
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <FormSection title={L('Citoyen', 'المواطن')}>
            <FormGrid>
              <Field label={L('Nom complet', 'الاسم الكامل')} required error={errors.citizenName}><Input value={values.citizenName} onChange={(e) => set('citizenName', e.target.value)} invalid={!!errors.citizenName} /></Field>
              <Field label={L('Téléphone', 'الهاتف')} required error={errors.citizenPhone}><Input value={values.citizenPhone} onChange={(e) => set('citizenPhone', e.target.value)} invalid={!!errors.citizenPhone} dir="ltr" placeholder="0661 23 45 67" /></Field>
              <Field label={L('Canal de réception', 'قناة الاستلام')}><Select value={values.channel} onChange={(e) => set('channel', e.target.value as ComplaintChannel)} options={enumOptions(COMPLAINT_CHANNEL, tl)} /></Field>
              <Field label={L('Priorité', 'الأولوية')}><Select value={values.priority} onChange={(e) => set('priority', e.target.value as Priority)} options={enumOptions(PRIORITY, tl)} /></Field>
            </FormGrid>
          </FormSection>
          <FormSection title={L('Signalement', 'البلاغ')}>
            <FormGrid>
              <Field label={L('Catégorie', 'الصنف')} className="sm:col-span-2"><Select value={values.category} onChange={(e) => set('category', e.target.value as ComplaintCategory)} options={enumOptions(COMPLAINT_CATEGORY, tl)} /></Field>
              <Field label={L('Description', 'الوصف')} required error={errors.description} className="sm:col-span-2"><Textarea value={values.description} onChange={(e) => set('description', e.target.value)} invalid={!!errors.description} /></Field>
            </FormGrid>
          </FormSection>
          <p className="label">{L('Photo jointe', 'صورة مرفقة')}</p>
          {values.photo ? (
            <div className="relative inline-block">
              <img src={values.photo} alt="" className="h-36 rounded-lg border border-slate-200 object-cover" />
              <button type="button" onClick={() => set('photo', undefined)} className="absolute -end-2 -top-2 rounded-full bg-red-600 p-1 text-white shadow"><X className="size-3.5" /></button>
            </div>
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFile(e.dataTransfer.files[0]); }} className="flex w-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 py-6 text-sm text-slate-500 hover:border-forest-400 hover:bg-forest-50/40">
              <ImagePlus className="size-6" />
              {L('Cliquez ou déposez une image', 'انقر أو اسحب صورة')}
              <span className="text-[11px] text-slate-400">{L('Redimensionnée et stockée localement', 'يتم تصغيرها وتخزينها محليا')}</span>
            </button>
          )}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
        <div>
          <FormSection title={L('Localisation', 'الموقع')}>
            <FormGrid>
              <Field label={L('Zone', 'المنطقة')} required error={errors.zoneId}><Select value={values.zoneId} onChange={(e) => { set('zoneId', e.target.value); const z = state.zones.find((x) => x.id === e.target.value); if (z) { set('lat', z.lat); set('lng', z.lng); } }} options={opts.zones} placeholder="—" invalid={!!errors.zoneId} /></Field>
              <Field label={L('Adresse', 'العنوان')} required error={errors.address}><Input value={values.address} onChange={(e) => set('address', e.target.value)} invalid={!!errors.address} /></Field>
            </FormGrid>
          </FormSection>
          <MapView height={330} zones={zone ? [zone] : []} picked={{ lat: values.lat, lng: values.lng }} onPick={(lat, lng) => { set('lat', lat); set('lng', lng); }} />
          <p className="mt-1 text-xs text-slate-500">{L('Cliquez sur la carte pour préciser le lieu exact', 'انقر على الخريطة لتحديد المكان بدقة')}</p>
        </div>
      </div>
    </Modal>
  );
}
