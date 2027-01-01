'use client';
import { treatmentSchema, type TreatmentDto } from '@dentclinic/shared';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  FormField,
  Input,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search, Tags, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { AmountInput } from '@/components/amount-input';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { errorMessage, fieldError, serverIssues, zodIssues } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { centsToInput, formatCents, inputToCents } from '@/lib/money';

function TreatmentDialog({ treatment, categories, onClose }: { treatment: TreatmentDto | null; categories: string[]; onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const [code, setCode] = useState(treatment?.code ?? '');
  const [name, setName] = useState(treatment?.name ?? '');
  const [category, setCategory] = useState(treatment?.category ?? '');
  const [price, setPrice] = useState(centsToInput(treatment?.price));
  const [isActive, setIsActive] = useState(treatment?.isActive ?? true);
  const [issues, setIssues] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: object) => (treatment ? api<TreatmentDto>(`/treatments/${treatment.id}`, { method: 'PUT', body }) : api<TreatmentDto>('/treatments', { method: 'POST', body })),
    onSuccess: async () => {
      toast.success(t('treatments.saved'));
      await queryClient.invalidateQueries({ queryKey: ['treatments'] });
      onClose();
    },
    onError: (e) => setIssues(serverIssues(e)),
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { code, name, category, price: price.trim() ? inputToCents(price) : Number.NaN, isActive };
    const parsed = treatmentSchema.safeParse(body);
    if (!parsed.success) return setIssues(zodIssues(parsed.error));
    setIssues({});
    save.mutate(body);
  };
  const err = (k: string) => fieldError(i18n, issues[k]);
  const serverCode = save.error && Object.keys(issues).length === 0 ? errorMessage(i18n, save.error) : null;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{treatment ? t('treatments.edit') : t('treatments.new')}</DialogTitle>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={submit}>
          {serverCode && <Alert variant="error">{serverCode}</Alert>}
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label={t('treatments.code')} error={err('code')} optionalLabel={t('common.optional')}>
              <Input dir="ltr" maxLength={20} className="uppercase" value={code} onChange={(e) => setCode(e.target.value)} />
            </FormField>
            <FormField label={t('treatments.name')} error={err('name')} className="sm:col-span-2">
              <Input maxLength={150} value={name} onChange={(e) => setName(e.target.value)} />
            </FormField>
          </div>
          <FormField label={t('treatments.category')} hint={t('treatments.categoryHint')} error={err('category')} optionalLabel={t('common.optional')}>
            <Input list="treatment-categories" maxLength={80} value={category} onChange={(e) => setCategory(e.target.value)} />
          </FormField>
          <datalist id="treatment-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          <FormField label={t('treatments.price')} hint={t('treatments.priceHint')} error={err('price')}>
            <AmountInput value={price} onChange={(e) => setPrice(e.target.value)} />
          </FormField>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> {t('treatments.active')}
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" loading={save.isPending}>{t('common.save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TreatmentsPage() {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<TreatmentDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<TreatmentDto | null>(null);
  const list = useQuery({
    queryKey: ['treatments', 'settings', { search, showInactive }],
    queryFn: () => api<TreatmentDto[]>('/treatments', { query: { search: search.trim() || undefined, includeInactive: showInactive ? 'true' : undefined } }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/treatments/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success(t('treatments.deleted'));
      setDeleting(null);
      await queryClient.invalidateQueries({ queryKey: ['treatments'] });
    },
    onError: (e) => {
      setDeleting(null);
      toast.error(errorMessage(i18n, e));
    },
  });
  const categories = [...new Set((list.data ?? []).map((x) => x.category).filter((c): c is string => Boolean(c)))];

  return (
    <>
      <PageHeader title={t('treatments.title')} description={t('treatments.subtitle')} actions={<Button onClick={() => setEditing('new')}><Plus /> {t('treatments.new')}</Button>} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b p-3">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute start-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden />
            <Input className="ps-8" placeholder={t('treatments.searchPlaceholder')} aria-label={t('common.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> {t('treatments.showInactive')}
          </label>
        </div>
        {list.error && <Alert variant="error" className="m-3">{errorMessage(i18n, list.error)}</Alert>}
        {!list.data && !list.error ? (
          <div className="grid gap-2 p-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : list.data?.length === 0 ? (
          <EmptyState icon={Tags} title={t('treatments.empty')}>{t('treatments.emptyHint')}</EmptyState>
        ) : list.data ? (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t('treatments.code')}</TableHead>
                <TableHead>{t('treatments.name')}</TableHead>
                <TableHead>{t('treatments.category')}</TableHead>
                <TableHead className="text-end">{t('treatments.price')}</TableHead>
                <TableHead><span className="sr-only">{t('common.actions')}</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.map((x) => (
                <TableRow key={x.id} className={x.isActive ? undefined : 'text-muted-foreground'}>
                  <TableCell dir="ltr" className="font-mono text-xs">{x.code ?? '—'}</TableCell>
                  <TableCell className="font-medium">
                    {x.name} {!x.isActive && <Badge variant="outline" className="ms-2">{t('common.inactive')}</Badge>}
                  </TableCell>
                  <TableCell className="text-sm">{x.category ?? '—'}</TableCell>
                  <TableCell className="text-end tabular">{formatCents(x.price, locale)}</TableCell>
                  <TableCell className="whitespace-nowrap text-end">
                    <Button size="icon" variant="ghost" onClick={() => setEditing(x)} aria-label={t('common.edit')}><Pencil /></Button>
                    <Button size="icon" variant="ghost" onClick={() => setDeleting(x)} aria-label={t('common.delete')}><Trash2 /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </Card>
      {editing && <TreatmentDialog treatment={editing === 'new' ? null : editing} categories={categories} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t('treatments.deleteTitle')}
        description={t('treatments.deleteConfirm', { name: deleting?.name ?? '' })}
        confirmLabel={t('common.delete')}
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="finance.configure">
      <TreatmentsPage />
    </RequirePermission>
  );
}
