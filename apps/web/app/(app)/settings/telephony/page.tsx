'use client';
import { telephonySettingsSchema, type TelephonySecretDto, type TelephonySettingsDto } from '@dentclinic/shared';
import { Alert, Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Checkbox, Skeleton } from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, PhoneCall } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { CopyField } from '@/components/copy-field';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';

const KEY = ['telephony', 'settings'];

/** Example shown to the administrator; the secret placeholder is never filled in. */
function curlExample(url: string) {
  return [
    `BODY='{"callId":"1712345678.42","direction":"inbound","status":"missed","phone":"0550123456","durationSec":0,"extension":"201"}'`,
    `TS=$(date +%s)`,
    `SIG=$(printf '%s.%s' "$TS" "$BODY" | openssl dgst -sha256 -hmac "$DENTCLINIC_SECRET" -hex | sed 's/^.* //')`,
    `curl -sS -X POST '${url}' \\`,
    `  -H 'Content-Type: application/json' \\`,
    `  -H "X-DentClinic-Timestamp: $TS" \\`,
    `  -H "X-DentClinic-Signature: sha256=$SIG" \\`,
    `  --data "$BODY"`,
  ].join('\n');
}

function TelephonySettingsPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: KEY, queryFn: () => api<TelephonySettingsDto>('/telephony/settings') });
  const [enabled, setEnabled] = useState(false);
  const [createMissedCallTasks, setCreateMissedCallTasks] = useState(true);
  const [secret, setSecret] = useState<string | null>(null);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  useEffect(() => {
    if (!settings.data) return;
    setEnabled(settings.data.enabled);
    setCreateMissedCallTasks(settings.data.createMissedCallTasks);
  }, [settings.data]);

  const save = useMutation({
    mutationFn: () => api<TelephonySettingsDto>('/telephony/settings', { method: 'PUT', body: telephonySettingsSchema.parse({ enabled, createMissedCallTasks }) }),
    onSuccess: (data) => {
      queryClient.setQueryData(KEY, data);
      toast.success(t('common.savedSuccessfully'));
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });
  const regenerate = useMutation({
    mutationFn: () => api<TelephonySecretDto>('/telephony/settings/secret', { method: 'POST' }),
    onSuccess: async (data) => {
      setSecret(data.secret);
      setConfirmRegenerate(false);
      await queryClient.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => {
      setConfirmRegenerate(false);
      toast.error(errorMessage(i18n, e));
    },
  });

  const s = settings.data;
  return (
    <>
      <PageHeader title={t('telephony.title')} description={t('telephony.subtitle')} />
      {settings.error && <Alert variant="error">{errorMessage(i18n, settings.error)}</Alert>}
      {!s && !settings.error ? (
        <Skeleton className="h-64" />
      ) : s ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2"><PhoneCall className="size-4" aria-hidden /> {t('telephony.pbxTitle')}</CardTitle>
                <CardDescription>{t('telephony.pbxDescription')}</CardDescription>
              </div>
              <Badge variant={s.enabled ? 'success' : 'outline'}>{s.enabled ? t('common.active') : t('common.inactive')}</Badge>
            </CardHeader>
            <CardContent className="grid gap-4">
              {!s.encryptionAvailable && <Alert variant="error">{t('errors.encryptionKeyMissing')}</Alert>}
              <label className="flex items-start gap-2 text-sm">
                <Checkbox className="mt-0.5" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
                <span>{t('telephony.enable')}</span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox className="mt-0.5" checked={createMissedCallTasks} onChange={(e) => setCreateMissedCallTasks(e.target.checked)} />
                <span>{t('telephony.createMissedCallTasks')}</span>
              </label>
              {enabled && !s.hasSecret && <Alert variant="info">{t('telephony.secretRequired')}</Alert>}
              <p className="text-xs text-muted-foreground">
                {t('telephony.lastEvent')} : {s.lastEventAt ? formatDateTime(s.lastEventAt) : t('common.never')}
              </p>
              <div>
                <Button onClick={() => save.mutate()} loading={save.isPending}>{t('common.save')}</Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><KeyRound className="size-4" aria-hidden /> {t('telephony.connection')}</CardTitle>
              <CardDescription>{t('telephony.connectionDescription')}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <CopyField label={t('telephony.webhookUrl')} value={s.webhookUrl} />
              {secret ? (
                <>
                  <CopyField label={t('telephony.secret')} value={secret} />
                  <Alert variant="info">{t('telephony.secretOnce')}</Alert>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">{s.hasSecret ? t('telephony.secretStored') : t('telephony.noSecret')}</p>
              )}
              <div>
                <Button variant="outline" disabled={!s.encryptionAvailable} onClick={() => (s.hasSecret ? setConfirmRegenerate(true) : regenerate.mutate())} loading={regenerate.isPending}>
                  <KeyRound /> {t(s.hasSecret ? 'telephony.regenerateSecret' : 'telephony.generateSecret')}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>{t('telephony.howTo')}</CardTitle>
              <CardDescription>{t('telephony.howToDescription')}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <ul className="list-disc space-y-1 ps-5">
                <li>{t('telephony.fieldCallId')}</li>
                <li>{t('telephony.fieldDirection')}</li>
                <li>{t('telephony.fieldStatus')}</li>
                <li>{t('telephony.fieldPhone')}</li>
                <li>{t('telephony.fieldOptional')}</li>
              </ul>
              <p>{t('telephony.authOptions')}</p>
              <pre dir="ltr" className="overflow-x-auto rounded-md border bg-muted/50 p-3 text-xs leading-relaxed"><code>{curlExample(s.webhookUrl)}</code></pre>
              <p className="text-xs text-muted-foreground">{t('telephony.privacyNote')}</p>
            </CardContent>
          </Card>
        </div>
      ) : null}
      <ConfirmDialog
        open={confirmRegenerate}
        onOpenChange={setConfirmRegenerate}
        title={t('telephony.regenerateSecret')}
        description={t('telephony.regenerateConfirm')}
        confirmLabel={t('telephony.regenerateSecret')}
        destructive
        loading={regenerate.isPending}
        onConfirm={() => regenerate.mutate()}
      />
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="calls.configure">
      <TelephonySettingsPage />
    </RequirePermission>
  );
}
