'use client';
import {
  FOLLOW_UP_ACTIONS,
  FOLLOW_UP_DELAY_LIMITS,
  FOLLOW_UP_PURPOSE,
  FOLLOW_UP_TRIGGERS,
  TASK_TYPES,
  followUpRuleSchema,
  taskCloseSchema,
  taskCreateSchema,
  taskUpdateSchema,
  type FollowUpAction,
  type FollowUpRuleDto,
  type FollowUpTrigger,
  type MessageTemplateDto,
  type Paginated,
  type PatientSummaryDto,
  type TaskDto,
  type TaskSummaryDto,
  type TaskType,
} from '@dentclinic/shared';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  cn,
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
  Textarea,
} from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ListTodo, Pencil, Phone, Plus, Repeat, Search, Trash2, Workflow } from 'lucide-react';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PageHeader } from '@/components/page-header';
import { Pagination } from '@/components/pagination';
import { PatientPicker } from '@/components/patient-picker';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { formatDateTime, formatPhone } from '@/lib/format';
import { errorMessage, fieldError, fromLocalInput, serverIssues, toLocalInput, zodIssues } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { useAppointmentTypes } from '@/lib/scheduling';
import { can, useCurrentUser } from '@/lib/session';

const PAGE_SIZE = 25;
type Assignee = { id: string; name: string };

function useAssignees(enabled: boolean) {
  return useQuery({ queryKey: ['follow-ups', 'assignees'], queryFn: () => api<Assignee[]>('/follow-ups/assignees'), enabled, staleTime: 60_000 });
}

/** Title shown for a task: automatic call-back tasks have no title of their own. */
function useTaskTitle() {
  const { t } = useI18n();
  return (task: TaskDto) => task.title || t(`taskTypes.${task.type}`);
}

function TaskDialog({ task, onClose }: { task: TaskDto | 'new'; onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const existing = task === 'new' ? null : task;
  const assignees = useAssignees(true);
  const [patient, setPatient] = useState<PatientSummaryDto | null>(null);
  const [phone, setPhone] = useState('');
  const [type, setType] = useState<TaskType>(existing?.type ?? 'CALL_BACK');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [dueAt, setDueAt] = useState(toLocalInput(existing?.dueAt ?? new Date()));
  const [assignedToId, setAssignedToId] = useState(existing?.assignedTo?.id ?? '');
  const [issues, setIssues] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: object) => (existing ? api<TaskDto>(`/follow-ups/tasks/${existing.id}`, { method: 'PUT', body }) : api<TaskDto>('/follow-ups/tasks', { method: 'POST', body })),
    onSuccess: async () => {
      toast.success(t(existing ? 'common.savedSuccessfully' : 'common.createdSuccessfully'));
      await queryClient.invalidateQueries({ queryKey: ['follow-ups'] });
      onClose();
    },
    onError: (e) => setIssues(serverIssues(e)),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const base = { title, dueAt: fromLocalInput(dueAt), assignedToId: assignedToId || null };
    const body = existing ? base : { ...base, type, patientId: patient?.id ?? null, phone: patient ? undefined : phone.trim() || undefined };
    const parsed = (existing ? taskUpdateSchema : taskCreateSchema).safeParse(body);
    if (!parsed.success) return setIssues(zodIssues(parsed.error));
    setIssues({});
    save.mutate(body);
  };
  const err = (k: string) => fieldError(i18n, issues[k]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-lg" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t(existing ? 'followUps.editTask' : 'followUps.newTask')}</DialogTitle>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={submit}>
          {save.error && <Alert variant="error">{errorMessage(i18n, save.error)}</Alert>}
          {!existing && (
            <>
              <FormField label={t('fields.patient')} error={err('patientId')}>
                <PatientPicker value={patient} onChange={setPatient} invalid={Boolean(issues.patientId)} />
              </FormField>
              {!patient && (
                <FormField label={t('followUps.phoneWithoutFile')} hint={t('followUps.phoneHint')} error={err('phone')}>
                  <Input dir="ltr" inputMode="tel" placeholder="+213…" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </FormField>
              )}
              <FormField label={t('followUps.type')}>
                <NativeSelect value={type} onChange={(e) => setType(e.target.value as TaskType)}>
                  {TASK_TYPES.map((x) => <option key={x} value={x}>{t(`taskTypes.${x}`)}</option>)}
                </NativeSelect>
              </FormField>
            </>
          )}
          <FormField label={t('followUps.taskTitle')} hint={t('followUps.taskTitleHint')} error={err('title')}>
            <Input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('followUps.dueAt')} error={err('dueAt')}>
              <Input type="datetime-local" dir="ltr" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
            </FormField>
            <FormField label={t('followUps.assignedTo')} error={err('assignedToId')}>
              <NativeSelect value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)}>
                <option value="">{t('followUps.unassigned')}</option>
                {assignees.data?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </NativeSelect>
            </FormField>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" loading={save.isPending}>{t(existing ? 'common.save' : 'common.create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CloseTaskDialog({ task, onClose }: { task: TaskDto; onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const title = useTaskTitle();
  const [outcome, setOutcome] = useState('');
  const [issues, setIssues] = useState<Record<string, string>>({});
  const close = useMutation({
    mutationFn: (body: { status: 'DONE' | 'CANCELLED'; outcome: string }) => api<TaskDto>(`/follow-ups/tasks/${task.id}/close`, { method: 'POST', body }),
    onSuccess: async (_, v) => {
      toast.success(t(v.status === 'DONE' ? 'followUps.closedDone' : 'followUps.closedCancelled'));
      await queryClient.invalidateQueries({ queryKey: ['follow-ups'] });
      await queryClient.invalidateQueries({ queryKey: ['calls'] });
      onClose();
    },
    onError: (e) => setIssues(serverIssues(e)),
  });
  const submit = (status: 'DONE' | 'CANCELLED') => {
    const parsed = taskCloseSchema.safeParse({ status, outcome });
    if (!parsed.success) return setIssues(zodIssues(parsed.error));
    close.mutate({ status, outcome });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t('followUps.closeTask')}</DialogTitle>
        </DialogHeader>
        <p className="text-sm">
          <span className="font-medium">{title(task)}</span>
          {task.patientName && <span className="text-muted-foreground"> — {task.patientName}</span>}
        </p>
        {close.error && <Alert variant="error">{errorMessage(i18n, close.error)}</Alert>}
        <FormField label={t('followUps.outcome')} hint={t('followUps.outcomeHint')} error={fieldError(i18n, issues.outcome)}>
          <Textarea rows={3} maxLength={500} value={outcome} onChange={(e) => setOutcome(e.target.value)} />
        </FormField>
        <DialogFooter>
          <Button variant="outline" onClick={() => submit('CANCELLED')} disabled={close.isPending}>{t('followUps.markCancelled')}</Button>
          <Button onClick={() => submit('DONE')} loading={close.isPending}><CheckCircle2 /> {t('followUps.markDone')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TasksTab() {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const manage = can(me, 'followups.manage');
  const title = useTaskTitle();
  const [status, setStatus] = useState<'OPEN' | 'DONE' | 'CANCELLED' | 'all'>('OPEN');
  const [assignee, setAssignee] = useState<'all' | 'me' | 'unassigned'>('all');
  const [due, setDue] = useState<'all' | 'overdue' | 'today'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<TaskDto | 'new' | null>(null);
  const [closing, setClosing] = useState<TaskDto | null>(null);
  useEffect(() => setPage(1), [status, assignee, due, search]);

  const summary = useQuery({ queryKey: ['follow-ups', 'summary'], queryFn: () => api<TaskSummaryDto>('/follow-ups/tasks/summary'), refetchInterval: 60_000 });
  const tasks = useQuery({
    queryKey: ['follow-ups', 'tasks', { status, assignee, due, search, page }],
    queryFn: () => api<Paginated<TaskDto>>('/follow-ups/tasks', { query: { status, assignee, due, search: search.trim() || undefined, page, pageSize: PAGE_SIZE } }),
    refetchInterval: 30_000,
  });
  // Same rule as the server summary: overdue means due before today.
  const startOfToday = new Date().setHours(0, 0, 0, 0);

  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        {(
          [
            ['open', summary.data?.open, () => { setStatus('OPEN'); setDue('all'); setAssignee('all'); }],
            ['overdue', summary.data?.overdue, () => { setStatus('OPEN'); setDue('overdue'); }],
            ['dueToday', summary.data?.dueToday, () => { setStatus('OPEN'); setDue('today'); }],
            ['mine', summary.data?.mine, () => { setStatus('OPEN'); setAssignee('me'); }],
          ] as const
        ).map(([key, value, onClick]) => (
          <button key={key} type="button" onClick={onClick} className="rounded-lg border bg-card p-3 text-start transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <div className="text-xs text-muted-foreground">{t(`followUps.summary.${key}`)}</div>
            <div className={cn('text-2xl font-semibold tabular', key === 'overdue' && value ? 'text-destructive' : '')}>{value ?? '–'}</div>
          </button>
        ))}
      </div>
      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b p-3">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute start-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden />
            <Input className="ps-8" placeholder={t('followUps.searchPlaceholder')} aria-label={t('common.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <NativeSelect aria-label={t('common.status')} className="w-auto" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="OPEN">{t('taskStatuses.OPEN')}</option>
            <option value="DONE">{t('taskStatuses.DONE')}</option>
            <option value="CANCELLED">{t('taskStatuses.CANCELLED')}</option>
            <option value="all">{t('common.all')}</option>
          </NativeSelect>
          <NativeSelect aria-label={t('followUps.assignedTo')} className="w-auto" value={assignee} onChange={(e) => setAssignee(e.target.value as typeof assignee)}>
            <option value="all">{t('followUps.everyone')}</option>
            <option value="me">{t('followUps.mine')}</option>
            <option value="unassigned">{t('followUps.unassigned')}</option>
          </NativeSelect>
          <NativeSelect aria-label={t('followUps.dueAt')} className="w-auto" value={due} onChange={(e) => setDue(e.target.value as typeof due)}>
            <option value="all">{t('followUps.anyDue')}</option>
            <option value="overdue">{t('followUps.summary.overdue')}</option>
            <option value="today">{t('followUps.summary.dueToday')}</option>
          </NativeSelect>
          {manage && <Button onClick={() => setEditing('new')}><Plus /> {t('followUps.newTask')}</Button>}
        </div>
        {tasks.error && <Alert variant="error" className="m-3">{errorMessage(i18n, tasks.error)}</Alert>}
        {!tasks.data && !tasks.error ? (
          <div className="grid gap-2 p-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : tasks.data?.items.length === 0 ? (
          <EmptyState icon={ListTodo} title={t('followUps.emptyTasks')} />
        ) : tasks.data ? (
          <>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{t('followUps.task')}</TableHead>
                  <TableHead>{t('fields.patient')}</TableHead>
                  <TableHead>{t('followUps.dueAt')}</TableHead>
                  <TableHead>{t('followUps.assignedTo')}</TableHead>
                  <TableHead>{t('common.status')}</TableHead>
                  <TableHead className="w-28"><span className="sr-only">{t('common.actions')}</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tasks.data.items.map((task) => {
                  const overdue = task.status === 'OPEN' && new Date(task.dueAt).getTime() < startOfToday;
                  return (
                    <TableRow key={task.id}>
                      <TableCell>
                        <div className="font-medium">{title(task)}</div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          <Badge variant="outline">{t(`taskTypes.${task.type}`)}</Badge>
                          {task.automatic && <span>{task.ruleName ? t('followUps.fromRule', { name: task.ruleName }) : t('followUps.automatic')}</span>}
                        </div>
                        {task.outcome && <div className="mt-1 text-xs text-muted-foreground">{task.outcome}</div>}
                      </TableCell>
                      <TableCell>
                        {task.patientId ? (
                          can(me, 'patients.view') ? <Link className="hover:underline" href={`/patients/${task.patientId}`}>{task.patientName}</Link> : task.patientName
                        ) : (
                          <span className="text-muted-foreground">{t('followUps.unknownCaller')}</span>
                        )}
                        {task.phone && (
                          <a href={`tel:${task.phone}`} dir="ltr" className="flex items-center gap-1 text-xs text-primary hover:underline">
                            <Phone className="size-3" aria-hidden /> {formatPhone(task.phone)}
                          </a>
                        )}
                      </TableCell>
                      <TableCell className={cn('tabular text-sm', overdue && 'font-medium text-destructive')}>{formatDateTime(task.dueAt)}</TableCell>
                      <TableCell className="text-sm">{task.assignedTo?.name ?? <span className="text-muted-foreground">{t('followUps.unassigned')}</span>}</TableCell>
                      <TableCell>
                        <Badge variant={task.status === 'OPEN' ? (overdue ? 'destructive' : 'warning') : task.status === 'DONE' ? 'success' : 'outline'}>{t(`taskStatuses.${task.status}`)}</Badge>
                        {task.completedAt && <div className="mt-1 text-xs text-muted-foreground">{formatDateTime(task.completedAt)}{task.completedBy ? ` · ${task.completedBy}` : ''}</div>}
                      </TableCell>
                      <TableCell>
                        {manage && task.status === 'OPEN' && (
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="icon" aria-label={t('common.edit')} onClick={() => setEditing(task)}><Pencil /></Button>
                            <Button variant="ghost" size="icon" aria-label={t('followUps.closeTask')} onClick={() => setClosing(task)}><CheckCircle2 /></Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={tasks.data.total} onPageChange={setPage} />
          </>
        ) : null}
      </Card>
      {editing && <TaskDialog task={editing} onClose={() => setEditing(null)} />}
      {closing && <CloseTaskDialog task={closing} onClose={() => setClosing(null)} />}
    </>
  );
}

function RuleDialog({ rule, onClose }: { rule: FollowUpRuleDto | 'new'; onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const existing = rule === 'new' ? null : rule;
  const types = useAppointmentTypes(false);
  const [name, setName] = useState(existing?.name ?? '');
  const [trigger, setTrigger] = useState<FollowUpTrigger>(existing?.trigger ?? 'AFTER_COMPLETED');
  const [delayDays, setDelayDays] = useState(String(existing?.delayDays ?? 2));
  const [appointmentTypeId, setAppointmentTypeId] = useState(existing?.appointmentTypeId ?? '');
  const [action, setAction] = useState<FollowUpAction>(existing?.action ?? 'WHATSAPP_OR_TASK');
  const [isActive, setIsActive] = useState(existing?.isActive ?? true);
  const [issues, setIssues] = useState<Record<string, string>>({});
  const limits = FOLLOW_UP_DELAY_LIMITS[trigger];

  const save = useMutation({
    mutationFn: (body: object) => (existing ? api(`/follow-ups/rules/${existing.id}`, { method: 'PUT', body }) : api('/follow-ups/rules', { method: 'POST', body })),
    onSuccess: async () => {
      toast.success(t(existing ? 'common.savedSuccessfully' : 'common.createdSuccessfully'));
      await queryClient.invalidateQueries({ queryKey: ['follow-ups', 'rules'] });
      onClose();
    },
    onError: (e) => setIssues(serverIssues(e)),
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { name, trigger, delayDays, appointmentTypeId: trigger === 'AFTER_COMPLETED' ? appointmentTypeId || null : null, action, isActive };
    const parsed = followUpRuleSchema.safeParse(body);
    if (!parsed.success) return setIssues(zodIssues(parsed.error));
    setIssues({});
    save.mutate(parsed.data);
  };
  const err = (k: string) => fieldError(i18n, issues[k]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-lg" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t(existing ? 'followUps.editRule' : 'followUps.newRule')}</DialogTitle>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={submit}>
          {save.error && <Alert variant="error">{errorMessage(i18n, save.error)}</Alert>}
          <FormField label={t('followUps.ruleName')} hint={t('followUps.ruleNameHint')} error={err('name')}>
            <Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          </FormField>
          <FormField label={t('followUps.trigger')}>
            <NativeSelect value={trigger} onChange={(e) => setTrigger(e.target.value as FollowUpTrigger)}>
              {FOLLOW_UP_TRIGGERS.map((x) => <option key={x} value={x}>{t(`followUpTriggers.${x}`)}</option>)}
            </NativeSelect>
          </FormField>
          <FormField label={t(trigger === 'RECALL' ? 'followUps.delayRecall' : 'followUps.delay')} hint={t('followUps.delayRange', { min: limits.min, max: limits.max })} error={err('delayDays')}>
            <Input type="number" dir="ltr" min={limits.min} max={limits.max} value={delayDays} onChange={(e) => setDelayDays(e.target.value)} />
          </FormField>
          {trigger === 'AFTER_COMPLETED' && (
            <FormField label={t('followUps.appointmentType')} error={err('appointmentTypeId')}>
              <NativeSelect value={appointmentTypeId} onChange={(e) => setAppointmentTypeId(e.target.value)}>
                <option value="">{t('followUps.anyType')}</option>
                {types.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </NativeSelect>
            </FormField>
          )}
          <FormField label={t('followUps.action')} hint={t(`followUpActionHints.${action}`)}>
            <NativeSelect value={action} onChange={(e) => setAction(e.target.value as FollowUpAction)}>
              {FOLLOW_UP_ACTIONS.map((x) => <option key={x} value={x}>{t(`followUpActions.${x}`)}</option>)}
            </NativeSelect>
          </FormField>
          {action !== 'TASK' && <Alert variant="info">{t('followUps.templateNeeded', { purpose: t(`messagePurposes.${FOLLOW_UP_PURPOSE[trigger]}`) })}</Alert>}
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> {t('common.active')}
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" loading={save.isPending}>{t(existing ? 'common.save' : 'common.create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RulesTab() {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const configure = can(me, 'followups.configure');
  const [editing, setEditing] = useState<FollowUpRuleDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<FollowUpRuleDto | null>(null);
  const rules = useQuery({ queryKey: ['follow-ups', 'rules'], queryFn: () => api<FollowUpRuleDto[]>('/follow-ups/rules') });
  const templates = useQuery({
    queryKey: ['messaging', 'templates', 'active'],
    queryFn: () => api<MessageTemplateDto[]>('/communications/templates'),
    enabled: can(me, 'communications.send'),
  });
  const hasTemplate = (trigger: FollowUpTrigger) => templates.data?.some((x) => x.purpose === FOLLOW_UP_PURPOSE[trigger]);
  const remove = useMutation({
    mutationFn: (r: FollowUpRuleDto) => api<void>(`/follow-ups/rules/${r.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success(t('common.deletedSuccessfully'));
      setDeleting(null);
      await queryClient.invalidateQueries({ queryKey: ['follow-ups'] });
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });

  return (
    <>
      <Alert variant="info" className="mb-4">{t('followUps.rulesIntro')}</Alert>
      <Card>
        {configure && (
          <div className="flex justify-end border-b p-3">
            <Button onClick={() => setEditing('new')}><Plus /> {t('followUps.newRule')}</Button>
          </div>
        )}
        {rules.error && <Alert variant="error" className="m-3">{errorMessage(i18n, rules.error)}</Alert>}
        {!rules.data && !rules.error ? (
          <div className="grid gap-2 p-3">{[0, 1].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : rules.data?.length === 0 ? (
          <EmptyState icon={Workflow} title={t('followUps.emptyRules')} />
        ) : rules.data ? (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t('followUps.ruleName')}</TableHead>
                <TableHead>{t('followUps.trigger')}</TableHead>
                <TableHead>{t('followUps.action')}</TableHead>
                <TableHead>{t('followUps.created')}</TableHead>
                <TableHead>{t('common.status')}</TableHead>
                {configure && <TableHead className="w-24"><span className="sr-only">{t('common.actions')}</span></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rules.data.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell className="text-sm">
                    {t(`followUpTriggerSummaries.${r.trigger}`, { days: r.delayDays })}
                    {r.appointmentTypeName && <div className="text-xs text-muted-foreground">{r.appointmentTypeName}</div>}
                  </TableCell>
                  <TableCell className="text-sm">
                    {t(`followUpActions.${r.action}`)}
                    {r.action !== 'TASK' && templates.data && !hasTemplate(r.trigger) && (
                      <div className="text-xs text-warning">{t('followUps.noTemplateYet')}</div>
                    )}
                  </TableCell>
                  <TableCell className="text-sm tabular">{t('followUps.stats', { messages: r.stats.messages, tasks: r.stats.tasks })}</TableCell>
                  <TableCell><Badge variant={r.isActive ? 'success' : 'outline'}>{r.isActive ? t('common.active') : t('common.inactive')}</Badge></TableCell>
                  {configure && (
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" aria-label={t('common.edit')} onClick={() => setEditing(r)}><Pencil /></Button>
                        <Button variant="ghost" size="icon" aria-label={t('common.delete')} className="text-destructive" onClick={() => setDeleting(r)}><Trash2 /></Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </Card>
      {editing && <RuleDialog rule={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t('common.delete')}
        description={t('followUps.deleteRuleConfirm', { name: deleting?.name ?? '' })}
        confirmLabel={t('common.delete')}
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </>
  );
}

function FollowUpsPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<'tasks' | 'rules'>('tasks');
  return (
    <>
      <PageHeader title={t('followUps.title')} description={t('followUps.subtitle')} />
      <div role="tablist" aria-label={t('followUps.title')} className="mb-4 inline-flex rounded-lg border bg-muted p-1">
        {(
          [
            ['tasks', ListTodo, 'followUps.tabTasks'],
            ['rules', Repeat, 'followUps.tabRules'],
          ] as const
        ).map(([key, Icon, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn('inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors', tab === key ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}
          >
            <Icon className="size-4" aria-hidden /> {t(label)}
          </button>
        ))}
      </div>
      {tab === 'tasks' ? <TasksTab /> : <RulesTab />}
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="followups.view">
      <Suspense>
        <FollowUpsPage />
      </Suspense>
    </RequirePermission>
  );
}
