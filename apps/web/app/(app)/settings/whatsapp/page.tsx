'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  countPlaceholders,
  MESSAGE_PURPOSES,
  messageTemplateSchema,
  SUPPORTED_LOCALES,
  TEMPLATE_VARIABLES,
  whatsappSettingsSchema,
  type MessageTemplateDto,
  type TemplateVariable,
  type WhatsappSettingsDto,
  type WhatsappTestResultDto,
} from '@dentclinic/shared';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  FormField,
  Input,
  Label,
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
import { Copy, FileText, Pencil, Plug, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { applyServerErrors, errorMessage, fieldError } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';

type SettingsInput = z.input<typeof whatsappSettingsSchema>;
type SettingsOutput = z.output<typeof whatsappSettingsSchema>;
type TemplateInput = z.input<typeof messageTemplateSchema>;
type TemplateOutput = z.output<typeof messageTemplateSchema>;

const settingsKey = ['messaging', 'settings'];
const templatesKey = ['messaging', 'templates'];

function toForm(s: WhatsappSettingsDto): SettingsInput {
  return {
    enabled: s.enabled,
    phoneNumberId: s.phoneNumberId ?? '',
    businessAccountId: s.businessAccountId ?? '',
    displayPhone: s.displayPhone ?? '',
    accessToken: '',
    appSecret: '',
    remindersEnabled: s.remindersEnabled,
    reminderHoursBefore: s.reminderHoursBefore,
    autoConfirmation: s.autoConfirmation,
    autoCancellation: s.autoCancellation,
  };
}

function CopyField({ label, value }: { label: string; value: string }) {
  const { t } = useI18n();
  return (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input readOnly value={value} dir="ltr" className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t('whatsapp.copy')}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              toast.success(t('whatsapp.copied'));
            } catch {
              toast.error(t('whatsapp.copyFailed'));
            }
          }}
        >
          <Copy />
        </Button>
      </div>
    </div>
  );
}

function ConnectionCard({ settings }: { settings: WhatsappSettingsDto }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const test = useMutation({
    mutationFn: () => api<WhatsappTestResultDto>('/messaging/test', { method: 'POST' }),
    onSuccess: async (r) => {
      if (r.ok) toast.success(t('whatsapp.testOk'));
      else toast.error(t('whatsapp.testFailed', { reason: r.message ?? '' }));
      await queryClient.invalidateQueries({ queryKey: settingsKey });
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });
  const last = settings.lastTest;
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>{t('whatsapp.status')}</CardTitle>
          <CardDescription>{t('whatsapp.statusHint')}</CardDescription>
        </div>
        <Badge variant={settings.enabled ? 'success' : 'outline'}>{t(settings.enabled ? 'whatsapp.enabledBadge' : 'whatsapp.disabledBadge')}</Badge>
      </CardHeader>
      <CardContent className="grid gap-3">
        {last ? (
          <Alert variant={last.ok ? 'success' : 'error'}>
            {last.ok ? t('whatsapp.lastTestOk', { date: formatDateTime(last.at), details: last.message ?? '' }) : t('whatsapp.lastTestFailed', { date: formatDateTime(last.at), reason: last.message ?? '' })}
          </Alert>
        ) : (
          <p className="text-sm text-muted-foreground">{t('whatsapp.neverTested')}</p>
        )}
        <div>
          <Button variant="outline" loading={test.isPending} disabled={!settings.phoneNumberId || !settings.hasAccessToken} onClick={() => test.mutate()}>
            <Plug /> {t('whatsapp.testConnection')}
          </Button>
          {(!settings.phoneNumberId || !settings.hasAccessToken) && <p className="mt-1 text-xs text-muted-foreground">{t('whatsapp.testNeedsCredentials')}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

function SettingsForm({ settings }: { settings: WhatsappSettingsDto }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const form = useForm<SettingsInput, unknown, SettingsOutput>({ resolver: zodResolver(whatsappSettingsSchema), defaultValues: toForm(settings) });
  const { errors } = form.formState;
  const err = (m?: string) => fieldError(i18n, m);
  useEffect(() => form.reset(toForm(settings)), [settings, form]);

  const save = useMutation({
    mutationFn: (v: SettingsOutput) => api<WhatsappSettingsDto>('/messaging/settings', { method: 'PUT', body: v }),
    onSuccess: async (data) => {
      queryClient.setQueryData(settingsKey, data);
      await queryClient.invalidateQueries({ queryKey: ['messaging', 'status'] });
      toast.success(t('common.savedSuccessfully'));
    },
    onError: (e) => applyServerErrors(e, form.setError),
  });
  const reminders = form.watch('remindersEnabled');

  return (
    <form method="post" noValidate className="grid gap-6" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
      {save.error && <Alert variant="error">{errorMessage(i18n, save.error)}</Alert>}
      <Card>
        <CardHeader>
          <CardTitle>{t('whatsapp.credentials')}</CardTitle>
          <CardDescription>{t('whatsapp.credentialsHint')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField label={t('whatsapp.phoneNumberId')} error={err(errors.phoneNumberId?.message)}>
            <Input dir="ltr" inputMode="numeric" autoComplete="off" {...form.register('phoneNumberId')} />
          </FormField>
          <FormField label={t('whatsapp.businessAccountId')} optionalLabel={t('common.optional')} error={err(errors.businessAccountId?.message)}>
            <Input dir="ltr" inputMode="numeric" autoComplete="off" {...form.register('businessAccountId')} />
          </FormField>
          <FormField label={t('whatsapp.accessToken')} hint={settings.hasAccessToken ? t('whatsapp.secretStored') : t('whatsapp.accessTokenHint')} error={err(errors.accessToken?.message)}>
            <Input type="password" dir="ltr" autoComplete="new-password" placeholder={settings.hasAccessToken ? '••••••••' : ''} {...form.register('accessToken')} />
          </FormField>
          <FormField label={t('whatsapp.appSecret')} hint={settings.hasAppSecret ? t('whatsapp.secretStored') : t('whatsapp.appSecretHint')} error={err(errors.appSecret?.message)}>
            <Input type="password" dir="ltr" autoComplete="new-password" placeholder={settings.hasAppSecret ? '••••••••' : ''} {...form.register('appSecret')} />
          </FormField>
          <FormField label={t('whatsapp.displayPhone')} optionalLabel={t('common.optional')} error={err(errors.displayPhone?.message)}>
            <Input dir="ltr" {...form.register('displayPhone')} />
          </FormField>
          <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium">
            <Checkbox {...form.register('enabled')} /> {t('whatsapp.enable')}
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('whatsapp.automation')}</CardTitle>
          <CardDescription>{t('whatsapp.automationHint')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <label className="flex items-start gap-2 text-sm">
            <Checkbox className="mt-0.5" {...form.register('autoConfirmation')} />
            <span>{t('whatsapp.autoConfirmation')}<span className="block text-xs text-muted-foreground">{t('whatsapp.autoConfirmationHint')}</span></span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox className="mt-0.5" {...form.register('remindersEnabled')} />
            <span>{t('whatsapp.reminders')}<span className="block text-xs text-muted-foreground">{t('whatsapp.remindersHint')}</span></span>
          </label>
          {reminders && (
            <FormField label={t('whatsapp.reminderHoursBefore')} className="ms-6 max-w-64" error={err(errors.reminderHoursBefore?.message)}>
              <Input type="number" min={2} max={72} dir="ltr" {...form.register('reminderHoursBefore')} />
            </FormField>
          )}
          <label className="flex items-start gap-2 text-sm">
            <Checkbox className="mt-0.5" {...form.register('autoCancellation')} />
            <span>{t('whatsapp.autoCancellation')}<span className="block text-xs text-muted-foreground">{t('whatsapp.autoCancellationHint')}</span></span>
          </label>
          <p className="text-xs text-muted-foreground">{t('whatsapp.privacyNote')}</p>
        </CardContent>
      </Card>
      <div className="flex justify-end">
        <Button type="submit" loading={save.isPending}>{t('common.save')}</Button>
      </div>
    </form>
  );
}

function WebhookCard({ settings }: { settings: WhatsappSettingsDto }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const regenerate = useMutation({
    mutationFn: () => api<WhatsappSettingsDto>('/messaging/settings/verify-token', { method: 'POST' }),
    onSuccess: (data) => {
      queryClient.setQueryData(settingsKey, data);
      setConfirm(false);
      toast.success(t('whatsapp.tokenRegenerated'));
    },
    onError: (e) => {
      setConfirm(false);
      toast.error(errorMessage(i18n, e));
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('whatsapp.webhook')}</CardTitle>
        <CardDescription>{t('whatsapp.webhookHint')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <CopyField label={t('whatsapp.callbackUrl')} value={settings.webhookUrl} />
        {settings.webhookVerifyToken ? (
          <CopyField label={t('whatsapp.verifyToken')} value={settings.webhookVerifyToken} />
        ) : (
          <p className="text-sm text-muted-foreground">{t('whatsapp.verifyTokenPending')}</p>
        )}
        <p className="text-xs text-muted-foreground">{t('whatsapp.webhookFields')}</p>
        {settings.webhookVerifyToken && (
          <div>
            <Button variant="outline" size="sm" onClick={() => setConfirm(true)}><RefreshCw /> {t('whatsapp.regenerateToken')}</Button>
          </div>
        )}
      </CardContent>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('whatsapp.regenerateToken')}
        description={t('whatsapp.regenerateConfirm')}
        confirmLabel={t('whatsapp.regenerateToken')}
        loading={regenerate.isPending}
        onConfirm={() => regenerate.mutate()}
      />
    </Card>
  );
}

function TemplateDialog({ template, onClose }: { template: MessageTemplateDto | 'new'; onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const existing = template === 'new' ? null : template;
  const form = useForm<TemplateInput, unknown, TemplateOutput>({
    resolver: zodResolver(messageTemplateSchema),
    defaultValues: {
      purpose: existing?.purpose ?? 'APPOINTMENT_REMINDER',
      locale: existing?.locale ?? i18n.locale,
      providerName: existing?.providerName ?? '',
      languageCode: existing?.languageCode ?? i18n.locale,
      body: existing?.body ?? '',
      variables: existing?.variables ?? [],
      isActive: existing?.isActive ?? true,
    },
  });
  const { errors } = form.formState;
  const err = (m?: string) => fieldError(i18n, m);
  const body = form.watch('body') ?? '';
  const placeholders = countPlaceholders(body);

  // Keep one variable slot per {{n}} placeholder of the body.
  useEffect(() => {
    const current = form.getValues('variables') ?? [];
    if (current.length === placeholders) return;
    const next = Array.from({ length: placeholders }, (_, i) => current[i] ?? TEMPLATE_VARIABLES[0]);
    form.setValue('variables', next, { shouldValidate: form.formState.isSubmitted });
  }, [placeholders, form]);

  const save = useMutation({
    mutationFn: (v: TemplateOutput) =>
      existing ? api<MessageTemplateDto>(`/messaging/templates/${existing.id}`, { method: 'PUT', body: v }) : api<MessageTemplateDto>('/messaging/templates', { method: 'POST', body: v }),
    onSuccess: async () => {
      toast.success(t(existing ? 'common.savedSuccessfully' : 'common.createdSuccessfully'));
      await queryClient.invalidateQueries({ queryKey: ['messaging'] });
      onClose();
    },
    onError: (e) => applyServerErrors(e, form.setError),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-2xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t(existing ? 'whatsapp.editTemplate' : 'whatsapp.addTemplate')}</DialogTitle>
        </DialogHeader>
        <form method="post" noValidate className="grid gap-4" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
          {save.error && <Alert variant="error">{errorMessage(i18n, save.error)}</Alert>}
          <Alert variant="info">{t('whatsapp.templateApprovalNote')}</Alert>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('whatsapp.purpose')} error={err(errors.purpose?.message)}>
              <NativeSelect {...form.register('purpose')}>
                {MESSAGE_PURPOSES.map((p) => <option key={p} value={p}>{t(`messagePurposes.${p}`)}</option>)}
              </NativeSelect>
            </FormField>
            <FormField label={t('whatsapp.patientLanguage')} error={err(errors.locale?.message)}>
              <NativeSelect {...form.register('locale')}>
                {SUPPORTED_LOCALES.map((l) => <option key={l} value={l}>{t(`languages.${l}`)}</option>)}
              </NativeSelect>
            </FormField>
            <FormField label={t('whatsapp.providerName')} hint={t('whatsapp.providerNameHint')} error={err(errors.providerName?.message)}>
              <Input dir="ltr" autoComplete="off" {...form.register('providerName')} />
            </FormField>
            <FormField label={t('whatsapp.languageCode')} hint={t('whatsapp.languageCodeHint')} error={err(errors.languageCode?.message)}>
              <Input dir="ltr" autoComplete="off" {...form.register('languageCode')} />
            </FormField>
          </div>
          <FormField label={t('whatsapp.body')} hint={t('whatsapp.bodyHint')} error={err(errors.body?.message)}>
            <Textarea rows={4} dir="auto" maxLength={1024} {...form.register('body')} />
          </FormField>
          {placeholders > 0 && (
            <div className="grid gap-2">
              <Label>{t('whatsapp.variables')}</Label>
              <div className="grid gap-2 sm:grid-cols-2">
                {Array.from({ length: placeholders }, (_, i) => (
                  <Controller
                    key={i}
                    control={form.control}
                    name={`variables.${i}`}
                    render={({ field }) => (
                      <label className="flex items-center gap-2 text-sm">
                        <span className="w-10 shrink-0 font-mono text-xs text-muted-foreground" dir="ltr">{`{{${i + 1}}}`}</span>
                        <NativeSelect value={field.value} onChange={(e) => field.onChange(e.target.value as TemplateVariable)}>
                          {TEMPLATE_VARIABLES.map((v) => <option key={v} value={v}>{t(`templateVariables.${v}`)}</option>)}
                        </NativeSelect>
                      </label>
                    )}
                  />
                ))}
              </div>
              {errors.variables && <p role="alert" className="text-xs font-medium text-destructive">{err(errors.variables.message ?? errors.variables.root?.message)}</p>}
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <Checkbox {...form.register('isActive')} /> {t('common.active')}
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

function TemplatesCard() {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const templates = useQuery({ queryKey: templatesKey, queryFn: () => api<MessageTemplateDto[]>('/messaging/templates') });
  const [editing, setEditing] = useState<MessageTemplateDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<MessageTemplateDto | null>(null);
  const remove = useMutation({
    mutationFn: (tpl: MessageTemplateDto) => api<void>(`/messaging/templates/${tpl.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success(t('common.deletedSuccessfully'));
      setDeleting(null);
      await queryClient.invalidateQueries({ queryKey: ['messaging'] });
    },
    onError: (e) => {
      setDeleting(null);
      toast.error(errorMessage(i18n, e));
    },
  });

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>{t('whatsapp.templates')}</CardTitle>
          <CardDescription>{t('whatsapp.templatesHint')}</CardDescription>
        </div>
        <Button size="sm" onClick={() => setEditing('new')}><Plus /> {t('whatsapp.addTemplate')}</Button>
      </CardHeader>
      {templates.error && <Alert variant="error" className="mx-5 mb-5">{errorMessage(i18n, templates.error)}</Alert>}
      {!templates.data && !templates.error ? (
        <div className="grid gap-2 p-5 pt-0">{[0, 1].map((i) => <Skeleton key={i} className="h-10" />)}</div>
      ) : templates.data?.length === 0 ? (
        <EmptyState icon={FileText} title={t('whatsapp.noTemplates')} />
      ) : templates.data ? (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>{t('whatsapp.purpose')}</TableHead>
              <TableHead>{t('whatsapp.patientLanguage')}</TableHead>
              <TableHead className="hidden md:table-cell">{t('whatsapp.providerName')}</TableHead>
              <TableHead>{t('common.status')}</TableHead>
              <TableHead className="w-24"><span className="sr-only">{t('common.actions')}</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {templates.data.map((tpl) => (
              <TableRow key={tpl.id}>
                <TableCell className="font-medium">{t(`messagePurposes.${tpl.purpose}`)}</TableCell>
                <TableCell>{t(`languages.${tpl.locale}`)}</TableCell>
                <TableCell className="hidden font-mono text-xs md:table-cell" dir="ltr">{tpl.providerName} · {tpl.languageCode}</TableCell>
                <TableCell><Badge variant={tpl.isActive ? 'success' : 'outline'}>{tpl.isActive ? t('common.active') : t('common.inactive')}</Badge></TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="icon" aria-label={t('common.edit')} onClick={() => setEditing(tpl)}><Pencil /></Button>
                    <Button variant="ghost" size="icon" aria-label={t('common.delete')} className="text-destructive" onClick={() => setDeleting(tpl)}><Trash2 /></Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
      {editing && <TemplateDialog template={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t('common.delete')}
        description={t('whatsapp.deleteTemplateConfirm')}
        confirmLabel={t('common.delete')}
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </Card>
  );
}

function WhatsappSettingsPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const settings = useQuery({ queryKey: settingsKey, queryFn: () => api<WhatsappSettingsDto>('/messaging/settings') });
  return (
    <>
      <PageHeader title={t('whatsapp.title')} description={t('whatsapp.subtitle')} />
      {settings.error && <Alert variant="error">{errorMessage(i18n, settings.error)}</Alert>}
      {!settings.data && !settings.error ? (
        <div className="grid gap-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40" />)}</div>
      ) : settings.data ? (
        <div className="grid gap-6">
          {!settings.data.encryptionAvailable && (
            <Alert variant="error">{t('whatsapp.encryptionMissing')}</Alert>
          )}
          <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
            <SettingsForm settings={settings.data} />
            <div className="grid content-start gap-6">
              <ConnectionCard settings={settings.data} />
              <WebhookCard settings={settings.data} />
            </div>
          </div>
          <TemplatesCard />
        </div>
      ) : null}
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="communications.configure">
      <WhatsappSettingsPage />
    </RequirePermission>
  );
}
