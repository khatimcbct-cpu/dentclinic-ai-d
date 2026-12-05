'use client';
import type { AuditLogDto, Paginated } from '@dentclinic/shared';
import { fr } from '@dentclinic/translations';
import {
  Alert,
  Card,
  EmptyState,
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
} from '@dentclinic/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ScrollText } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { Pagination } from '@/components/pagination';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';

const ACTIONS = Object.keys(fr.audit.actions);

function AuditPage() {
  const i18n = useI18n();
  const { t, tDynamic } = i18n;
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const logs = useQuery({
    queryKey: ['audit', { action, from, to, page }],
    queryFn: () => api<Paginated<AuditLogDto>>('/audit-logs', { query: { action, from, to, page, pageSize: 25 } }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader title={t('audit.title')} description={t('audit.subtitle')} />
      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b p-3">
          <div className="grid gap-1.5">
            <Label htmlFor="action" className="text-xs text-muted-foreground">{t('audit.filterAction')}</Label>
            <NativeSelect id="action" className="w-60" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
              <option value="">{t('common.all')}</option>
              {ACTIONS.map((a) => <option key={a} value={a}>{tDynamic(`audit.actions.${a}`)}</option>)}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="from" className="text-xs text-muted-foreground">{t('dashboard.from')}</Label>
            <Input id="from" type="date" className="w-40" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="to" className="text-xs text-muted-foreground">{t('dashboard.to')}</Label>
            <Input id="to" type="date" className="w-40" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
          </div>
        </div>
        {logs.error && <Alert variant="error" className="m-3">{errorMessage(i18n, logs.error)}</Alert>}
        {!logs.data && !logs.error ? (
          <div className="grid gap-2 p-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : logs.data && logs.data.items.length === 0 ? (
          <EmptyState icon={ScrollText} title={t('common.noResults')} />
        ) : logs.data ? (
          <>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{t('fields.date')}</TableHead>
                  <TableHead>{t('audit.action')}</TableHead>
                  <TableHead>{t('audit.actor')}</TableHead>
                  <TableHead className="hidden md:table-cell">{t('audit.entity')}</TableHead>
                  <TableHead className="hidden lg:table-cell">{t('audit.ip')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.data.items.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="whitespace-nowrap tabular text-muted-foreground">{formatDateTime(l.createdAt)}</TableCell>
                    <TableCell className="font-medium">{tDynamic(`audit.actions.${l.action}`)}</TableCell>
                    <TableCell>{l.actor?.name ?? t('audit.system')}</TableCell>
                    <TableCell className="hidden font-mono text-xs text-muted-foreground md:table-cell" dir="ltr">
                      {l.entityType ? `${l.entityType}${l.entityId ? ` · ${l.entityId.slice(0, 8)}` : ''}` : '—'}
                    </TableCell>
                    <TableCell className="hidden font-mono text-xs text-muted-foreground lg:table-cell" dir="ltr">{l.ipAddress ?? '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination page={logs.data.page} pageSize={logs.data.pageSize} total={logs.data.total} onPageChange={setPage} />
          </>
        ) : null}
      </Card>
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="audit.view">
      <AuditPage />
    </RequirePermission>
  );
}
