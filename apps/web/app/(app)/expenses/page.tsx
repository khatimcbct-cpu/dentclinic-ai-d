'use client';
import { EXPENSE_CATEGORIES, expenseSchema, type ExpenseCategory, type ExpenseDto, type Paginated, type PaymentMethod } from '@dentclinic/shared';
import {
  Alert,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  FormField,
  Input,
  NativeSelect,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AmountInput } from '@/components/amount-input';
import { Figure, PaymentMethodSelect, ReasonDialog } from '@/components/finance/common';
import { PageHeader } from '@/components/page-header';
import { Pagination } from '@/components/pagination';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { formatIsoDay, presetRange, todayIso } from '@/lib/format';
import { errorMessage, fieldError, serverIssues, zodIssues } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { centsToInput, formatCents, inputToCents } from '@/lib/money';
import { useBranches } from '@/lib/scheduling';

const PAGE_SIZE = 25;
const INVALIDATE = ['expenses', 'cash', 'dashboard'];

function ExpenseDialog({ expense, onClose }: { expense: ExpenseDto | null; onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const branches = useBranches();
  const [branchId, setBranchId] = useState(expense?.branch.id ?? '');
  const [category, setCategory] = useState<ExpenseCategory>(expense?.category ?? 'SUPPLIES');
  const [description, setDescription] = useState(expense?.description ?? '');
  const [supplier, setSupplier] = useState(expense?.supplier ?? '');
  const [amount, setAmount] = useState(centsToInput(expense?.amount, true));
  const [method, setMethod] = useState<PaymentMethod>(expense?.method ?? 'CASH');
  const [reference, setReference] = useState(expense?.reference ?? '');
  const [expenseDate, setExpenseDate] = useState(expense?.expenseDate ?? todayIso());
  const [issues, setIssues] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!branchId && branches.data?.length) setBranchId((branches.data.find((b) => b.isMain) ?? branches.data[0])!.id);
  }, [branches.data, branchId]);

  const save = useMutation({
    mutationFn: (body: object) => (expense ? api<ExpenseDto>(`/expenses/${expense.id}`, { method: 'PUT', body }) : api<ExpenseDto>('/expenses', { method: 'POST', body })),
    onSuccess: async () => {
      toast.success(t('expenses.saved'));
      await Promise.all(INVALIDATE.map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
      onClose();
    },
    onError: (e) => setIssues(serverIssues(e)),
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { branchId, category, description, supplier, amount: inputToCents(amount), method, reference, expenseDate };
    const parsed = expenseSchema.safeParse(body);
    if (!parsed.success) return setIssues(zodIssues(parsed.error));
    if (expenseDate > todayIso()) return setIssues({ expenseDate: 'errors.expenseInFuture' });
    setIssues({});
    save.mutate(body);
  };
  const err = (k: string) => fieldError(i18n, issues[k]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-lg" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{expense ? t('expenses.edit') : t('expenses.new')}</DialogTitle>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={submit}>
          {save.error && Object.keys(issues).length === 0 && <Alert variant="error">{errorMessage(i18n, save.error)}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('expenses.category')} error={err('category')}>
              <NativeSelect value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
                {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t(`expenseCategories.${c}`)}</option>)}
              </NativeSelect>
            </FormField>
            <FormField label={t('expenses.date')} error={err('expenseDate')}>
              <Input type="date" dir="ltr" max={todayIso()} value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} />
            </FormField>
          </div>
          <FormField label={t('finance.description')} error={err('description')}>
            <Input maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
          </FormField>
          <FormField label={t('expenses.supplier')} error={err('supplier')} optionalLabel={t('common.optional')}>
            <Input maxLength={150} value={supplier} onChange={(e) => setSupplier(e.target.value)} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('finance.amount')} error={err('amount')}>
              <AmountInput value={amount} onChange={(e) => setAmount(e.target.value)} />
            </FormField>
            <FormField label={t('finance.method')}>
              <PaymentMethodSelect value={method} onChange={(m) => m && setMethod(m)} />
            </FormField>
            <FormField label={t('finance.reference')} error={err('reference')} optionalLabel={t('common.optional')}>
              <Input dir="ltr" maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} />
            </FormField>
            {(branches.data?.length ?? 0) > 1 && (
              <FormField label={t('fields.branch')} error={err('branchId')}>
                <NativeSelect value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                  {branches.data!.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </NativeSelect>
              </FormField>
            )}
          </div>
          {method === 'CASH' && <p className="text-xs text-muted-foreground">{t('expenses.cashHint')}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" loading={save.isPending}>{t('common.save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ExpensesPage() {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const queryClient = useQueryClient();
  const branches = useBranches();
  const [from, setFrom] = useState(presetRange('thisMonth').from);
  const [to, setTo] = useState(todayIso());
  const [category, setCategory] = useState<ExpenseCategory | ''>('');
  const [branchId, setBranchId] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<ExpenseDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<ExpenseDto | null>(null);
  useEffect(() => setPage(1), [from, to, category, branchId]);

  const list = useQuery({
    queryKey: ['expenses', 'list', { from, to, category, branchId, page }],
    queryFn: () =>
      api<Paginated<ExpenseDto> & { sum: number }>('/expenses', {
        query: { from: from || undefined, to: to || undefined, category: category || undefined, branchId: branchId || undefined, page, pageSize: PAGE_SIZE },
      }),
  });
  const remove = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => api(`/expenses/${id}/delete`, { method: 'POST', body: { reason } }),
    onSuccess: async () => {
      toast.success(t('expenses.deleted'));
      setDeleting(null);
      await Promise.all(INVALIDATE.map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
    },
  });

  return (
    <>
      <PageHeader title={t('expenses.title')} description={t('expenses.subtitle')} actions={<Button onClick={() => setEditing('new')}><Plus /> {t('expenses.new')}</Button>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Figure label={t('expenses.sumPeriod')} value={list.data ? formatCents(list.data.sum, locale) : '–'} />
        <Figure label={t('expenses.count')} value={list.data ? String(list.data.total) : '–'} />
      </div>
      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b p-3">
          <label className="grid gap-1 text-xs text-muted-foreground">
            {t('finance.from')}
            <Input type="date" dir="ltr" className="w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="grid gap-1 text-xs text-muted-foreground">
            {t('finance.to')}
            <Input type="date" dir="ltr" className="w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <NativeSelect aria-label={t('expenses.category')} className="w-auto" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory | '')}>
            <option value="">{t('expenses.allCategories')}</option>
            {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t(`expenseCategories.${c}`)}</option>)}
          </NativeSelect>
          {(branches.data?.length ?? 0) > 1 && (
            <NativeSelect aria-label={t('fields.branch')} className="w-auto" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              <option value="">{t('finance.allBranches')}</option>
              {branches.data!.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </NativeSelect>
          )}
        </div>
        {list.error && <Alert variant="error" className="m-3">{errorMessage(i18n, list.error)}</Alert>}
        {!list.data && !list.error ? (
          <div className="grid gap-2 p-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : list.data?.items.length === 0 ? (
          <EmptyState icon={Wallet} title={t('expenses.empty')}>{t('expenses.emptyHint')}</EmptyState>
        ) : list.data ? (
          <>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{t('fields.date')}</TableHead>
                  <TableHead>{t('finance.description')}</TableHead>
                  <TableHead>{t('expenses.category')}</TableHead>
                  <TableHead>{t('finance.method')}</TableHead>
                  <TableHead className="text-end">{t('finance.amount')}</TableHead>
                  <TableHead><span className="sr-only">{t('common.actions')}</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.data.items.map((x) => (
                  <TableRow key={x.id}>
                    <TableCell className="text-sm tabular">{formatIsoDay(x.expenseDate, true)}</TableCell>
                    <TableCell>
                      <div className="font-medium">{x.description}</div>
                      <div className="text-xs text-muted-foreground">{[x.supplier, x.createdByName].filter(Boolean).join(' · ')}</div>
                    </TableCell>
                    <TableCell className="text-sm">{t(`expenseCategories.${x.category}`)}</TableCell>
                    <TableCell className="text-sm">
                      {t(`paymentMethods.${x.method}`)}
                      {x.reference && <div className="text-xs text-muted-foreground" dir="ltr">{x.reference}</div>}
                    </TableCell>
                    <TableCell className="text-end font-medium tabular">{formatCents(x.amount, locale)}</TableCell>
                    <TableCell className="whitespace-nowrap text-end">
                      <Button size="icon" variant="ghost" onClick={() => setEditing(x)} aria-label={t('common.edit')}><Pencil /></Button>
                      <Button size="icon" variant="ghost" onClick={() => setDeleting(x)} aria-label={t('common.delete')}><Trash2 /></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={list.data.total} onPageChange={setPage} />
          </>
        ) : null}
      </Card>
      {editing && <ExpenseDialog expense={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ReasonDialog
          title={t('expenses.deleteTitle')}
          description={t('expenses.deleteHint', { description: deleting.description, amount: formatCents(deleting.amount, locale) })}
          confirmLabel={t('common.delete')}
          loading={remove.isPending}
          error={remove.error}
          onConfirm={(reason) => remove.mutate({ id: deleting.id, reason })}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="finance.expenses">
      <ExpensesPage />
    </RequirePermission>
  );
}
