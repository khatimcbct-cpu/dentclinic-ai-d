'use client';
import {
  activateLicenseSchema,
  LICENSE_FEATURES,
  type LicenseStatusDto,
  type UpdateOverviewDto,
  type UpdateStatus,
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Skeleton,
} from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download, KeyRound, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { api, ApiError } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { formatBytes, LICENSE_SUMMARY_KEY } from '@/lib/license';
import { can, useCurrentUser } from '@/lib/session';

const KEY = ['license', 'status'];
const UPDATES_KEY = ['updates'];
const RUNNING: UpdateStatus[] = ['downloading', 'verifying', 'backing_up', 'installing', 'restarting'];

const MODE_VARIANT = { UNCONFIGURED: 'outline', TRIAL: 'default', ACTIVE: 'success', GRACE: 'warning', READ_ONLY: 'destructive' } as const;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,12rem)_1fr] gap-3 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function LicenseCard({ s }: { s: LicenseStatusDto }) {
  const i18n = useI18n();
  const { t, tDynamic } = i18n;
  const queryClient = useQueryClient();
  const [key, setKey] = useState('');
  const [keyError, setKeyError] = useState<string>();

  const refresh = (data: LicenseStatusDto) => {
    queryClient.setQueryData(KEY, data);
    void queryClient.invalidateQueries({ queryKey: LICENSE_SUMMARY_KEY });
    void queryClient.invalidateQueries({ queryKey: UPDATES_KEY });
  };
  const activate = useMutation({
    mutationFn: (licenseKey: string) => api<LicenseStatusDto>('/license/activate', { method: 'POST', body: { licenseKey } }),
    onSuccess: (data) => {
      refresh(data);
      setKey('');
      toast.success(t('license.activated'));
    },
    onError: (e) => {
      const issue = e instanceof ApiError ? e.issues.find((i) => i.path === 'licenseKey') : undefined;
      if (issue) setKeyError(`${t('errors.licenseRejected')} (${tDynamic(issue.message)})`);
      else setKeyError(errorMessage(i18n, e));
    },
  });
  const check = useMutation({
    mutationFn: () => api<LicenseStatusDto>('/license/check', { method: 'POST' }),
    onSuccess: (data) => {
      refresh(data);
      toast.success(t('license.checked'));
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = activateLicenseSchema.safeParse({ licenseKey: key });
    if (!parsed.success) return setKeyError(tDynamic(parsed.error.issues[0]?.message ?? 'errors.licenseKeyFormat'));
    setKeyError(undefined);
    activate.mutate(parsed.data.licenseKey);
  };

  const usage = (used: number, max: number | null) => t('license.usage', { used, max: max ?? t('license.unlimited') });
  const l = s.license;
  return (
    <>
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2"><KeyRound className="size-4" aria-hidden /> {t('license.statusTitle')}</CardTitle>
            <CardDescription>{tDynamic(`licenseModeHelp.${s.mode}`)}</CardDescription>
          </div>
          <Badge variant={MODE_VARIANT[s.mode]} className="whitespace-nowrap">{tDynamic(`licenseModes.${s.mode}`)}</Badge>
        </CardHeader>
        <CardContent className="grid gap-4">
          {!s.configured && <Alert variant="info">{t('license.notConfigured')}</Alert>}
          {s.mode === 'READ_ONLY' && s.reason && (
            <Alert variant="error">{t('licenseBanner.readOnly', { reason: tDynamic(`licenseReasons.${s.reason}`) })}</Alert>
          )}
          <dl className="divide-y">
            {l && <Row label={t('license.clinic')}>{l.clinic}</Row>}
            {l && <Row label={t('license.plan')}>{tDynamic(`licensePlans.${l.plan}`)}</Row>}
            {l && <Row label={t('license.key')}><span dir="ltr" className="font-mono">DCL-····-····-····-{l.keyHint}</span></Row>}
            {l && <Row label={t('license.expiresAt')}>{l.expiresAt ? formatDate(l.expiresAt) : t('common.never')}</Row>}
            {l && <Row label={t('license.maintenanceUntil')}>{l.maintenanceUntil ? formatDate(l.maintenanceUntil) : t('license.unlimited')}</Row>}
            {s.trialEndsAt && s.mode !== 'ACTIVE' && s.mode !== 'GRACE' && <Row label={t('license.trialEndsAt')}>{formatDate(s.trialEndsAt)}</Row>}
            {s.configured && (
              <Row label={t('license.features')}>
                <div className="flex flex-wrap gap-1.5">
                  {s.features.length === 0 && <span className="text-muted-foreground">{t('license.noFeatures')}</span>}
                  {LICENSE_FEATURES.filter((f) => s.features.includes(f)).map((f) => (
                    <Badge key={f} variant="outline">{tDynamic(`licenseFeatures.${f}`)}</Badge>
                  ))}
                </div>
              </Row>
            )}
            <Row label={t('license.users')}><span dir="ltr">{usage(s.usage.users, l?.maxUsers ?? null)}</span></Row>
            <Row label={t('license.branches')}><span dir="ltr">{usage(s.usage.branches, l?.maxBranches ?? null)}</span></Row>
            {s.tokenExpiresAt && s.mode !== 'READ_ONLY' && <Row label={t('license.offlineUntil')}>{formatDateTime(s.tokenExpiresAt)}</Row>}
            {s.configured && <Row label={t('license.lastCheck')}>{s.lastCheckAt ? formatDateTime(s.lastCheckAt) : t('common.never')}</Row>}
            {s.lastError && (
              <Row label={t('license.lastError')}>
                <span className="text-destructive">{/^[a-z_]+$/.test(s.lastError) ? tDynamic(`licenseReasons.${s.lastError}`) : s.lastError}</span>
              </Row>
            )}
            <Row label={t('license.installationId')}><span dir="ltr" className="font-mono text-xs">{s.installationId}</span></Row>
            <Row label={t('license.version')}><span dir="ltr">{s.version}</span></Row>
            {s.serverHost && <Row label={t('license.server')}><span dir="ltr">{s.serverHost}</span></Row>}
          </dl>
          {s.configured && l && (
            <div>
              <Button variant="outline" onClick={() => check.mutate()} loading={check.isPending}>
                <RefreshCw /> {t('license.checkNow')}
              </Button>
            </div>
          )}
          {s.configured && <p className="text-xs text-muted-foreground">{t('license.privacy')}</p>}
        </CardContent>
      </Card>

      {s.configured && (
        <Card>
          <CardHeader>
            <CardTitle>{t(l ? 'license.changeKeyTitle' : 'license.activateTitle')}</CardTitle>
            <CardDescription>{t('license.activateDescription')}</CardDescription>
          </CardHeader>
          <CardContent>
            <form noValidate onSubmit={submit} className="grid gap-4">
              <FormField label={t('license.keyLabel')} error={keyError}>
                <Input
                  id="license-key"
                  dir="ltr"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="DCL-XXXX-XXXX-XXXX-XXXX"
                  className="font-mono uppercase"
                  maxLength={40}
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                />
              </FormField>
              <div>
                <Button type="submit" loading={activate.isPending}>{t('license.activate')}</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </>
  );
}

function InstallDialog({ version, onClose, onStarted }: { version: string; onClose: () => void; onStarted: (o: UpdateOverviewDto) => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const install = useMutation({
    mutationFn: () => api<UpdateOverviewDto>('/updates/install', { method: 'POST', body: { version, password } }),
    onSuccess: (data) => {
      toast.success(t('updates.started'));
      onStarted(data);
    },
    onError: (e) => setError(errorMessage(i18n, e)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('updates.installTitle', { version })}</DialogTitle>
          <DialogDescription>{t('updates.installDescription')}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!password) return setError(t('errors.fieldRequired'));
            setError(undefined);
            install.mutate();
          }}
        >
          <FormField label={t('updates.password')} error={error}>
            <Input id="update-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
          </FormField>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" loading={install.isPending}><Download /> {t('updates.install')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function UpdatesCard({ canInstall }: { canInstall: boolean }) {
  const i18n = useI18n();
  const { t, tDynamic, locale } = i18n;
  const queryClient = useQueryClient();
  const [installing, setInstalling] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);
  const startVersion = useRef<string | null>(null);
  const updates = useQuery({
    queryKey: UPDATES_KEY,
    queryFn: () => api<UpdateOverviewDto>('/updates'),
    // While an update runs the application restarts: keep asking (errors included) until it is back.
    refetchInterval: (q) => (polling || (q.state.data && RUNNING.includes(q.state.data.state.status)) ? 2000 : false),
    retry: polling ? 100 : 1,
  });
  const o = updates.data;
  const running = !!o && RUNNING.includes(o.state.status);

  useEffect(() => {
    if (!o) return;
    if (running) {
      startVersion.current ??= o.current;
      setPolling(true);
    } else if (polling) {
      setPolling(false);
      // A new version is running: load its pages.
      if (startVersion.current && o.current !== startVersion.current) window.location.reload();
    }
  }, [o, running, polling]);

  if (!o) return updates.error ? <Alert variant="error">{errorMessage(i18n, updates.error)}</Alert> : <Skeleton className="h-40" />;
  const a = o.available;
  const p = o.state.progress;
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Download className="size-4" aria-hidden /> {t('updates.title')}</CardTitle>
        <CardDescription>{t('updates.current')} : <span dir="ltr">{o.current}</span></CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {running ? (
          <Alert variant="info">
            <p className="font-medium">{t('updates.running')} — {tDynamic(`updateStatuses.${o.state.status}`)} (<span dir="ltr">{o.state.from} → {o.state.to}</span>)</p>
            {p && p.total > 0 && (
              <div className="mt-2 grid gap-1">
                <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.done}>
                  <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.round((p.done / p.total) * 100)}%` }} />
                </div>
                <span className="text-xs">{t('updates.progress', { done: formatBytes(p.done, locale), total: formatBytes(p.total, locale) })}</span>
              </div>
            )}
            <p className="mt-1 text-xs">{t('updates.reloadHint')}</p>
          </Alert>
        ) : a ? (
          <div className="grid gap-3 rounded-md border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">{t('updates.available', { version: a.version })}</p>
              <span className="text-xs text-muted-foreground">
                {t('updates.publishedAt', { date: formatDate(a.publishedAt) })} · {t('updates.size', { size: formatBytes(a.size, locale) })}
              </span>
            </div>
            {a.notes && <p className="whitespace-pre-line text-sm">{a.notes}</p>}
            {!o.supported && o.unsupportedReason && <Alert variant="info">{tDynamic(`updateUnsupported.${o.unsupportedReason}`)}</Alert>}
            {o.supported && !a.eligible && <Alert variant="info">{tDynamic(`updateReasons.${a.reason ?? 'not_eligible'}`)}</Alert>}
            {o.supported && a.eligible && canInstall && (
              <div>
                <Button onClick={() => setInstalling(a.version)}><Download /> {t('updates.install')}</Button>
              </div>
            )}
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="size-4 text-success" aria-hidden /> {t('updates.upToDate')}</p>
        )}

        {!running && o.state.status === 'failed' && o.state.error && (
          <Alert variant="error">{t('updates.lastError', { error: o.state.error })}</Alert>
        )}

        <div>
          <h3 className="mb-2 text-sm font-semibold">{t('updates.history')}</h3>
          {o.history.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('updates.noHistory')}</p>
          ) : (
            <ul className="grid gap-2 text-sm">
              {o.history.slice().reverse().map((h) => (
                <li key={`${h.at}-${h.to}`} className="flex flex-wrap items-center gap-2">
                  <Badge variant={h.status === 'completed' ? 'success' : h.status === 'rolled_back' ? 'warning' : 'destructive'}>{tDynamic(`updateStatuses.${h.status}`)}</Badge>
                  <span dir="ltr">{h.from} → {h.to}</span>
                  <span className="text-muted-foreground">{formatDateTime(h.at)}</span>
                  {h.error && <span className="w-full text-xs text-muted-foreground">{h.error}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
      {installing && (
        <InstallDialog
          version={installing}
          onClose={() => setInstalling(null)}
          onStarted={(data) => {
            setInstalling(null);
            startVersion.current = data.current;
            setPolling(true);
            queryClient.setQueryData(UPDATES_KEY, data);
          }}
        />
      )}
    </Card>
  );
}

function LicensePage() {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const status = useQuery({ queryKey: KEY, queryFn: () => api<LicenseStatusDto>('/license') });
  return (
    <>
      <PageHeader title={t('license.title')} description={t('license.subtitle')} />
      {status.error && <Alert variant="error">{errorMessage(i18n, status.error)}</Alert>}
      {!status.data && !status.error ? (
        <Skeleton className="h-64" />
      ) : status.data ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <LicenseCard s={status.data} />
          <UpdatesCard canInstall={can(me, 'system.update')} />
        </div>
      ) : null}
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="system.license">
      <LicensePage />
    </RequirePermission>
  );
}
