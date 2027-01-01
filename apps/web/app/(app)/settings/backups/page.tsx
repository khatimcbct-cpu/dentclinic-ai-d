'use client';
import { CSRF_COOKIE, CSRF_HEADER, type BackupDto, type BackupOverviewDto } from '@dentclinic/shared';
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
  DialogDescription,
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
import { DatabaseBackup, Download, History, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PageHeader } from '@/components/page-header';
import { RequirePermission } from '@/components/require-permission';
import { api, ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { formatBytes, LICENSE_SUMMARY_KEY } from '@/lib/license';
import { can, useCurrentUser } from '@/lib/session';

const KEY = ['backups'];

function csrfToken(): string | undefined {
  const match = document.cookie.split('; ').find((c) => c.startsWith(`${CSRF_COOKIE}=`));
  return match ? decodeURIComponent(match.slice(CSRF_COOKIE.length + 1)) : undefined;
}

/** The backup file is sent only after the password is confirmed (POST), then saved by the browser. */
async function downloadBackup(name: string, password: string): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/gzip, application/json' };
  const csrf = csrfToken();
  if (csrf) headers[CSRF_HEADER] = csrf;
  let res: Response;
  try {
    res = await fetch(`/api/v1/backups/${encodeURIComponent(name)}/download`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ password }),
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'errors.network', 'Network error');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
    throw new ApiError(res.status, body.code ?? 'errors.internal', body.message ?? res.statusText);
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function PasswordDialog({
  title,
  description,
  confirmLabel,
  destructive,
  requireAck,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  requireAck?: string;
  onConfirm: (password: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const [password, setPassword] = useState('');
  const [ack, setAck] = useState(false);
  const [error, setError] = useState<string>();
  const [ackError, setAckError] = useState(false);
  const run = useMutation({ mutationFn: () => onConfirm(password), onError: (e) => setError(errorMessage(i18n, e)) });
  return (
    <Dialog open onOpenChange={(o) => !o && !run.isPending && onClose()}>
      <DialogContent closeLabel={t('common.close')} className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(password ? undefined : t('errors.fieldRequired'));
            setAckError(!!requireAck && !ack);
            if (!password || (requireAck && !ack)) return;
            run.mutate();
          }}
        >
          {requireAck && (
            <label className="flex items-start gap-2 text-sm">
              <Checkbox className="mt-0.5" checked={ack} onChange={(e) => setAck(e.target.checked)} aria-invalid={ackError} />
              <span className={ackError ? 'text-destructive' : undefined}>{requireAck}</span>
            </label>
          )}
          <FormField label={t('backups.password')} error={error}>
            <Input id="backup-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
          </FormField>
          <DialogFooter>
            <Button variant="outline" onClick={onClose} disabled={run.isPending}>{t('common.cancel')}</Button>
            <Button type="submit" variant={destructive ? 'destructive' : 'default'} loading={run.isPending}>{confirmLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const KIND_VARIANT = { manual: 'default', auto: 'outline', 'pre-update': 'accent', 'pre-restore': 'warning' } as const;

function BackupsPage() {
  const i18n = useI18n();
  const { t, tDynamic, locale } = i18n;
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const overview = useQuery({ queryKey: KEY, queryFn: () => api<BackupOverviewDto>('/backups') });
  const [downloading, setDownloading] = useState<BackupDto | null>(null);
  const [restoring, setRestoring] = useState<BackupDto | null>(null);
  const [deleting, setDeleting] = useState<BackupDto | null>(null);
  const canRestore = can(me, 'system.restore');

  const refresh = () => queryClient.invalidateQueries({ queryKey: KEY });
  const create = useMutation({
    mutationFn: () => api<BackupDto>('/backups', { method: 'POST' }),
    onSuccess: async () => {
      await refresh();
      toast.success(t('backups.created'));
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });
  const settings = useMutation({
    mutationFn: (autoDaily: boolean) => api<BackupOverviewDto>('/backups/settings', { method: 'PUT', body: { autoDaily } }),
    onSuccess: (data) => {
      queryClient.setQueryData(KEY, data);
      toast.success(t('common.savedSuccessfully'));
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });
  const remove = useMutation({
    mutationFn: (name: string) => api<void>(`/backups/${encodeURIComponent(name)}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setDeleting(null);
      await refresh();
      toast.success(t('common.deletedSuccessfully'));
    },
    onError: (e) => {
      setDeleting(null);
      toast.error(errorMessage(i18n, e));
    },
  });

  const o = overview.data;
  return (
    <>
      <PageHeader
        title={t('backups.title')}
        description={t('backups.subtitle')}
        actions={
          <Button onClick={() => create.mutate()} loading={create.isPending} disabled={o?.running}>
            <Plus /> {t('backups.create')}
          </Button>
        }
      />
      {overview.error && <Alert variant="error">{errorMessage(i18n, overview.error)}</Alert>}
      {!o && !overview.error ? (
        <Skeleton className="h-64" />
      ) : o ? (
        <div className="grid gap-4">
          <Card>
            <CardHeader>
              <CardTitle>{t('backups.autoTitle')}</CardTitle>
              <CardDescription>{t('backups.offsiteHint')}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <label className="flex items-start gap-2">
                <Checkbox className="mt-0.5" checked={o.autoDaily} disabled={settings.isPending} onChange={(e) => settings.mutate(e.target.checked)} />
                <span>{t('backups.autoDaily', { keep: o.keepAuto })}</span>
              </label>
              <p className="text-muted-foreground">{t('backups.lastAuto')} : {o.lastAutoAt ? formatDateTime(o.lastAutoAt) : t('common.never')}</p>
              {o.lastError && <Alert variant="error">{t('backups.lastError')} : {o.lastError}</Alert>}
              {o.running && <Alert variant="info">{t('backups.running')}</Alert>}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              {o.backups.length === 0 ? (
                <EmptyState icon={DatabaseBackup} title={t('backups.empty')} />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('backups.date')}</TableHead>
                      <TableHead>{t('backups.kind')}</TableHead>
                      <TableHead className="hidden md:table-cell">{t('backups.name')}</TableHead>
                      <TableHead className="text-end">{t('backups.size')}</TableHead>
                      <TableHead className="text-end">{t('common.actions')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {o.backups.map((b) => (
                      <TableRow key={b.name}>
                        <TableCell className="whitespace-nowrap">{formatDateTime(b.createdAt)}</TableCell>
                        <TableCell><Badge variant={KIND_VARIANT[b.kind]}>{tDynamic(`backupKinds.${b.kind}`)}</Badge></TableCell>
                        <TableCell className="hidden font-mono text-xs md:table-cell" dir="ltr">{b.name}</TableCell>
                        <TableCell className="text-end tabular">{formatBytes(b.size, locale)}</TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="icon" aria-label={`${t('backups.download')} ${b.name}`} title={t('backups.download')} onClick={() => setDownloading(b)}>
                              <Download />
                            </Button>
                            {canRestore && (
                              <Button variant="ghost" size="icon" aria-label={`${t('backups.restore')} ${b.name}`} title={t('backups.restore')} disabled={o.running} onClick={() => setRestoring(b)}>
                                <History />
                              </Button>
                            )}
                            <Button variant="ghost" size="icon" aria-label={`${t('common.delete')} ${b.name}`} title={t('common.delete')} onClick={() => setDeleting(b)}>
                              <Trash2 />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {downloading && (
        <PasswordDialog
          title={t('backups.downloadTitle')}
          description={t('backups.downloadDescription')}
          confirmLabel={t('backups.download')}
          onClose={() => setDownloading(null)}
          onConfirm={async (password) => {
            await downloadBackup(downloading.name, password);
            setDownloading(null);
          }}
        />
      )}
      {restoring && (
        <PasswordDialog
          title={t('backups.restoreTitle')}
          description={t('backups.restoreWarning', { date: formatDateTime(restoring.createdAt) })}
          confirmLabel={t('backups.restore')}
          destructive
          requireAck={t('backups.restoreConfirm')}
          onClose={() => setRestoring(null)}
          onConfirm={async (password) => {
            const res = await api<{ safetyBackup: string }>(`/backups/${encodeURIComponent(restoring.name)}/restore`, {
              method: 'POST',
              body: { password, confirm: true },
            });
            setRestoring(null);
            toast.success(t('backups.restored', { name: res.safetyBackup }));
            // Every cached screen may now be out of date.
            await queryClient.invalidateQueries();
            void queryClient.invalidateQueries({ queryKey: LICENSE_SUMMARY_KEY });
          }}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t('backups.deleteTitle')}
        description={t('backups.deleteConfirm', { name: deleting?.name ?? '' })}
        confirmLabel={t('common.delete')}
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.name)}
      />
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="system.backup">
      <BackupsPage />
    </RequirePermission>
  );
}
