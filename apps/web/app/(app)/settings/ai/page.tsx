'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { AI_PROVIDER_PRESETS, AI_PROVIDERS, aiSettingsSchema, type AiModelsDto, type AiProvider, type AiSettingsDto, type AiTestResultDto } from '@dentclinic/shared';
import { Alert, Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Checkbox, FormField, Input, Skeleton, Textarea } from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, ExternalLink, ListRestart, Plug, ShieldCheck, Zap } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { api, ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { applyServerErrors, errorMessage, fieldError } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';

type SettingsInput = z.input<typeof aiSettingsSchema>;
type SettingsOutput = z.output<typeof aiSettingsSchema>;
const settingsKey = ['ai', 'settings'];

function toForm(s: AiSettingsDto): SettingsInput {
  return {
    enabled: s.enabled,
    provider: s.provider,
    baseUrl: s.baseUrl ?? '',
    apiKey: '',
    model: s.model ?? '',
    transcriptionModel: s.transcriptionModel ?? '',
    assistantName: s.assistantName ?? '',
    clinicInstructions: s.clinicInstructions ?? '',
    whatsappAutoReply: s.whatsappAutoReply,
    transcribeVoiceNotes: s.transcribeVoiceNotes,
    allowBooking: s.allowBooking,
    allowCancellation: s.allowCancellation,
    maxRepliesPerConversation: s.maxRepliesPerConversation,
    dailyReplyLimit: s.dailyReplyLimit,
    acknowledgeDataProcessing: Boolean(s.acknowledgedAt),
  };
}

function Toggle({ label, hint, ...props }: { label: string; hint?: string } & React.ComponentProps<typeof Checkbox>) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <Checkbox className="mt-0.5" {...props} />
      <span>
        {label}
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}

function StatusCard({ settings }: { settings: AiSettingsDto }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const test = useMutation({
    mutationFn: () => api<AiTestResultDto>('/ai/settings/test', { method: 'POST' }),
    onSuccess: async (r) => {
      if (r.ok) toast.success(t('aiSettings.testOk'));
      else toast.error(t('aiSettings.testFailed', { reason: r.message ?? '' }));
      await queryClient.invalidateQueries({ queryKey: settingsKey });
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });
  const last = settings.lastTest;
  const canTest = settings.hasApiKey && Boolean(settings.model);
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>{t('aiSettings.status')}</CardTitle>
          <CardDescription>{t('aiSettings.repliesToday', { count: settings.repliesToday, limit: settings.dailyReplyLimit })}</CardDescription>
        </div>
        <Badge variant={settings.enabled ? 'success' : 'outline'}>{t(settings.enabled ? 'aiSettings.enabledBadge' : 'aiSettings.disabledBadge')}</Badge>
      </CardHeader>
      <CardContent className="grid gap-3">
        {last ? (
          <Alert variant={last.ok ? 'success' : 'error'}>
            {last.ok ? t('aiSettings.lastTestOk', { date: formatDateTime(last.at) }) : t('aiSettings.lastTestFailed', { date: formatDateTime(last.at), reason: last.message ?? '' })}
          </Alert>
        ) : (
          <p className="text-sm text-muted-foreground">{t('aiSettings.neverTested')}</p>
        )}
        <div>
          <Button variant="outline" loading={test.isPending} disabled={!canTest} onClick={() => test.mutate()}>
            <Plug /> {t('aiSettings.testConnection')}
          </Button>
          {!canTest && <p className="mt-1 text-xs text-muted-foreground">{t('aiSettings.testNeedsKey')}</p>}
        </div>
        {settings.enabled && (
          <Button variant="ghost" className="justify-start" asChild>
            <Link href="/ai-receptionist"><Bot /> {t('aiSettings.openConsole')}</Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function PrivacyCard() {
  const { t } = useI18n();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-5 text-primary" aria-hidden /> {t('aiSettings.privacyTitle')}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="grid list-disc gap-2 ps-5 text-sm text-muted-foreground">
          <li>{t('aiSettings.privacy1')}</li>
          <li>{t('aiSettings.privacy2')}</li>
          <li>{t('aiSettings.privacy3')}</li>
          <li>{t('aiSettings.privacy4')}</li>
        </ul>
      </CardContent>
    </Card>
  );
}

function SettingsForm({ settings }: { settings: AiSettingsDto }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const form = useForm<SettingsInput, unknown, SettingsOutput>({ resolver: zodResolver(aiSettingsSchema), defaultValues: toForm(settings) });
  const { errors } = form.formState;
  const err = (m?: string) => fieldError(i18n, m);
  useEffect(() => form.reset(toForm(settings)), [settings, form]);

  const save = useMutation({
    mutationFn: (v: SettingsOutput) => api<AiSettingsDto>('/ai/settings', { method: 'PUT', body: v }),
    onSuccess: async (data) => {
      queryClient.setQueryData(settingsKey, data);
      await queryClient.invalidateQueries({ queryKey: ['ai', 'status'] });
      toast.success(t('common.savedSuccessfully'));
    },
    onError: (e) => applyServerErrors(e, form.setError),
  });
  const transcribe = form.watch('transcribeVoiceNotes');
  const provider = (form.watch('provider') ?? 'openai') as AiProvider;
  const preset = AI_PROVIDER_PRESETS[provider];
  const [models, setModels] = useState<string[]>([]);
  /** The stored key only belongs to the stored provider. */
  const keyStored = settings.hasApiKey && provider === settings.provider;

  const pickProvider = (p: AiProvider) => {
    if (p === provider) return;
    const next = AI_PROVIDER_PRESETS[p];
    form.setValue('provider', p, { shouldDirty: true });
    form.setValue('model', next.model ?? '', { shouldDirty: true });
    form.setValue('transcriptionModel', next.transcriptionModel ?? '', { shouldDirty: true });
    if (!next.transcription) form.setValue('transcribeVoiceNotes', false, { shouldDirty: true });
    form.setValue('apiKey', '');
    form.clearErrors();
    setModels([]);
  };

  const loadModels = useMutation({
    mutationFn: () =>
      api<AiModelsDto>('/ai/settings/models', {
        method: 'POST',
        body: { provider, baseUrl: form.getValues('baseUrl') || null, apiKey: form.getValues('apiKey') || undefined },
      }),
    onSuccess: (r) => {
      setModels(r.models);
      toast.success(t('aiSettings.modelsLoaded', { count: r.models.length }));
    },
    onError: (e) => toast.error(errorMessage(i18n, e), { description: e instanceof ApiError && e.code === 'errors.aiProviderError' ? e.message : undefined }),
  });

  return (
    <form method="post" noValidate className="grid gap-6" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
      {save.error && <Alert variant="error">{errorMessage(i18n, save.error)}</Alert>}
      <Card>
        <CardHeader>
          <CardTitle>{t('aiSettings.provider')}</CardTitle>
          <CardDescription>{t('aiSettings.providerHint')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <fieldset className="grid gap-2 sm:col-span-2 sm:grid-cols-2 lg:grid-cols-3">
            <legend className="sr-only">{t('aiSettings.provider')}</legend>
            {AI_PROVIDERS.map((p) => (
              <label
                key={p}
                className={`flex cursor-pointer flex-col gap-1 rounded-md border p-3 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${p === provider ? 'border-primary bg-primary/5' : 'hover:bg-muted'}`}
              >
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                  <input type="radio" name="ai-provider" value={p} checked={p === provider} onChange={() => pickProvider(p)} className="accent-[hsl(var(--primary))]" />
                  {t(`aiProviders.${p}.name`)}
                  {AI_PROVIDER_PRESETS[p].free && <Badge variant="success">{t('aiSettings.free')}</Badge>}
                  {p === 'groq' && <Zap className="size-4 text-primary" aria-label={t('aiSettings.fastest')} />}
                </span>
                <span className="text-xs text-muted-foreground">{t(`aiProviders.${p}.hint`)}</span>
              </label>
            ))}
          </fieldset>
          {preset.keyUrl && (
            <Alert variant="info" className="sm:col-span-2">
              <span>{t('aiSettings.getKeySteps', { provider: t(`aiProviders.${provider}.name`) })} </span>
              <a href={preset.keyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium underline" dir="ltr">
                {new URL(preset.keyUrl).host} <ExternalLink className="size-3" aria-hidden />
              </a>
            </Alert>
          )}
          {provider === 'custom' && (
            <FormField label={t('aiSettings.baseUrl')} hint={t('aiSettings.baseUrlHint')} error={err(errors.baseUrl?.message)} className="sm:col-span-2">
              <Input dir="ltr" autoComplete="off" placeholder="http://127.0.0.1:11434/v1" {...form.register('baseUrl')} />
            </FormField>
          )}
          <FormField
            label={t('aiSettings.apiKey')}
            hint={keyStored ? t('aiSettings.keyStored') : settings.hasApiKey ? t('aiSettings.newProviderKey') : t('aiSettings.apiKeyHint')}
            error={err(errors.apiKey?.message)}
            className="sm:col-span-2"
          >
            <Input type="password" dir="ltr" autoComplete="new-password" placeholder={keyStored ? '••••••••' : t('aiSettings.apiKeyPlaceholder')} {...form.register('apiKey')} />
          </FormField>
          <FormField label={t('aiSettings.model')} hint={t('aiSettings.modelHint')} error={err(errors.model?.message)}>
            <Input dir="ltr" autoComplete="off" list="ai-models" placeholder={preset.model ?? ''} {...form.register('model')} />
          </FormField>
          <FormField label={t('aiSettings.transcriptionModel')} hint={preset.transcription ? t('aiSettings.transcriptionModelHint') : t('aiSettings.noTranscription')} optionalLabel={t('common.optional')} error={err(errors.transcriptionModel?.message)}>
            <Input dir="ltr" autoComplete="off" list="ai-models" placeholder={preset.transcriptionModel ?? ''} disabled={!preset.transcription} {...form.register('transcriptionModel')} />
          </FormField>
          <datalist id="ai-models">
            {models.map((m) => <option key={m} value={m} />)}
          </datalist>
          <div className="sm:col-span-2">
            <Button type="button" variant="outline" size="sm" loading={loadModels.isPending} onClick={() => loadModels.mutate()}>
              <ListRestart /> {t('aiSettings.loadModels')}
            </Button>
            <p className="mt-1 text-xs text-muted-foreground">{t('aiSettings.loadModelsHint')}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('aiSettings.assistant')}</CardTitle>
          <CardDescription>{t('aiSettings.assistantHint')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <FormField label={t('aiSettings.assistantName')} optionalLabel={t('common.optional')} error={err(errors.assistantName?.message)} className="max-w-sm">
            <Input placeholder="Lina" {...form.register('assistantName')} />
          </FormField>
          <FormField label={t('aiSettings.clinicInstructions')} hint={t('aiSettings.clinicInstructionsHint')} optionalLabel={t('common.optional')} error={err(errors.clinicInstructions?.message)}>
            <Textarea rows={6} dir="auto" placeholder={t('aiSettings.clinicInstructionsPlaceholder')} {...form.register('clinicInstructions')} />
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('aiSettings.behaviour')}</CardTitle>
          <CardDescription>{t('aiSettings.behaviourHint')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <Toggle label={t('aiSettings.whatsappAutoReply')} hint={settings.whatsappEnabled ? t('aiSettings.whatsappAutoReplyHint') : t('aiSettings.whatsappDisabledHint')} {...form.register('whatsappAutoReply')} />
          <Toggle label={t('aiSettings.transcribeVoiceNotes')} hint={preset.transcription ? t('aiSettings.transcribeVoiceNotesHint') : t('aiSettings.noTranscription')} disabled={!preset.transcription} {...form.register('transcribeVoiceNotes')} />
          {transcribe && errors.transcriptionModel && <p className="ms-6 text-xs text-destructive">{err(errors.transcriptionModel.message)}</p>}
          <Toggle label={t('aiSettings.allowBooking')} hint={t('aiSettings.allowBookingHint')} {...form.register('allowBooking')} />
          <Toggle label={t('aiSettings.allowCancellation')} hint={t('aiSettings.allowCancellationHint')} {...form.register('allowCancellation')} />
          <div className="mt-2 grid gap-4 sm:grid-cols-2">
            <FormField label={t('aiSettings.maxReplies')} hint={t('aiSettings.maxRepliesHint')} error={err(errors.maxRepliesPerConversation?.message)}>
              <Input type="number" min={5} max={100} dir="ltr" {...form.register('maxRepliesPerConversation')} />
            </FormField>
            <FormField label={t('aiSettings.dailyLimit')} hint={t('aiSettings.dailyLimitHint')} error={err(errors.dailyReplyLimit?.message)}>
              <Input type="number" min={10} max={5000} dir="ltr" {...form.register('dailyReplyLimit')} />
            </FormField>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('aiSettings.activation')}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {settings.acknowledgedAt ? (
            <p className="text-sm text-muted-foreground">{t('aiSettings.acknowledgedBy', { name: settings.acknowledgedBy ?? '—', date: formatDateTime(settings.acknowledgedAt) })}</p>
          ) : (
            <Toggle label={t('aiSettings.acknowledge')} {...form.register('acknowledgeDataProcessing')} />
          )}
          {errors.acknowledgeDataProcessing && <p className="text-xs text-destructive">{err(errors.acknowledgeDataProcessing.message)}</p>}
          <Toggle label={t('aiSettings.enable')} hint={t('aiSettings.enableHint')} {...form.register('enabled')} />
        </CardContent>
      </Card>
      <div className="flex justify-end">
        <Button type="submit" loading={save.isPending}>{t('common.save')}</Button>
      </div>
    </form>
  );
}

function AiSettingsPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const settings = useQuery({ queryKey: settingsKey, queryFn: () => api<AiSettingsDto>('/ai/settings') });
  return (
    <>
      <PageHeader title={t('aiSettings.title')} description={t('aiSettings.subtitle')} />
      {settings.error && <Alert variant="error">{errorMessage(i18n, settings.error)}</Alert>}
      {!settings.data && !settings.error ? (
        <div className="grid gap-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40" />)}</div>
      ) : settings.data ? (
        <div className="grid gap-6">
          {!settings.data.encryptionAvailable && <Alert variant="error">{t('whatsapp.encryptionMissing')}</Alert>}
          <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
            <SettingsForm settings={settings.data} />
            <div className="grid content-start gap-6">
              <StatusCard settings={settings.data} />
              <PrivacyCard />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="ai.configure">
      <AiSettingsPage />
    </RequirePermission>
  );
}
