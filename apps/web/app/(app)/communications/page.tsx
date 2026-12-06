'use client';
import type { ConversationDto, Paginated } from '@dentclinic/shared';
import { Alert, Badge, Button, Card, cn, EmptyState, Input, Skeleton } from '@dentclinic/ui';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, FileUser, Inbox, MessageCircle, NotebookPen, Search, Settings } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { ConversationThread, useMessagingStatus } from '@/components/communications/messaging';
import { PageHeader } from '@/components/page-header';
import { Pagination } from '@/components/pagination';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { formatDateTime, formatPhone } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { can, useCurrentUser } from '@/lib/session';

const PAGE_SIZE = 25;

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

function CommunicationsPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const selectedPatient = params.get('patient');
  const selectedPhone = params.get('phone');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search.trim());
  const status = useMessagingStatus();

  useEffect(() => setPage(1), [debounced]);

  const conversations = useQuery({
    queryKey: ['communications', 'conversations', { search: debounced, page }],
    queryFn: () => api<Paginated<ConversationDto>>('/communications/conversations', { query: { search: debounced, page, pageSize: PAGE_SIZE } }),
    refetchInterval: 20_000,
  });

  const select = (c: ConversationDto) => {
    const q = c.patientId ? `patient=${c.patientId}` : `phone=${encodeURIComponent(c.phone ?? '')}`;
    router.replace(`${pathname}?${q}`, { scroll: false });
  };
  const isSelected = (c: ConversationDto) => (c.patientId ? c.patientId === selectedPatient : !selectedPatient && c.phone === selectedPhone);
  const current = conversations.data?.items.find(isSelected);
  const hasSelection = Boolean(selectedPatient || selectedPhone);
  const title = current ? current.patientName ?? formatPhone(current.phone) : selectedPhone ? formatPhone(selectedPhone) : t('communications.conversation');

  return (
    <>
      <PageHeader
        title={t('communications.title')}
        description={t('communications.subtitle')}
        actions={
          can(me, 'communications.configure') ? (
            <Button variant="outline" asChild>
              <Link href="/settings/whatsapp"><Settings /> {t('nav.whatsapp')}</Link>
            </Button>
          ) : null
        }
      />
      {status.data && !status.data.whatsappEnabled && (
        <Alert variant="info" className="mb-4">{t('communications.disabledBanner')}</Alert>
      )}
      <Card className="grid min-h-[32rem] overflow-hidden lg:h-[calc(100dvh-14rem)] lg:grid-cols-[22rem_1fr]">
        <section className={cn('flex min-h-0 flex-col border-e', hasSelection && 'hidden lg:flex')} aria-label={t('communications.conversations')}>
          <div className="border-b p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('communications.searchPlaceholder')} aria-label={t('common.search')} className="ps-9" />
            </div>
          </div>
          {conversations.error && <Alert variant="error" className="m-3">{errorMessage(i18n, conversations.error)}</Alert>}
          <ul className="flex-1 divide-y overflow-y-auto">
            {!conversations.data && !conversations.error ? (
              [0, 1, 2, 3].map((i) => <li key={i} className="p-3"><Skeleton className="h-12" /></li>)
            ) : conversations.data?.items.length === 0 ? (
              <li><EmptyState icon={Inbox} title={t(debounced ? 'common.noResults' : 'communications.noConversations')} /></li>
            ) : (
              conversations.data?.items.map((c) => (
                <li key={c.patientId ?? c.phone}>
                  <button
                    type="button"
                    onClick={() => select(c)}
                    aria-current={isSelected(c) ? 'true' : undefined}
                    className={cn('flex w-full items-start gap-3 p-3 text-start transition-colors hover:bg-muted/60', isSelected(c) && 'bg-muted')}
                  >
                    <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                      {c.lastChannel === 'WHATSAPP' ? <MessageCircle className="size-4" aria-hidden /> : <NotebookPen className="size-4" aria-hidden />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={cn('truncate text-sm', c.awaitingReply ? 'font-semibold' : 'font-medium')}>
                          {c.patientName ?? <span dir="ltr">{formatPhone(c.phone)}</span>}
                        </span>
                        <span className="shrink-0 text-[11px] text-muted-foreground tabular" dir="ltr">{formatDateTime(c.lastMessageAt)}</span>
                      </span>
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs text-muted-foreground" dir="auto">
                          {c.lastDirection === 'OUTBOUND' && `${t('communications.you')}: `}
                          {c.lastBody}
                        </span>
                        {c.awaitingReply > 0 && <Badge variant="accent" className="shrink-0">{c.awaitingReply}</Badge>}
                      </span>
                      {!c.patientName ? null : c.fileNumber && <span className="text-[11px] text-muted-foreground" dir="ltr">{c.fileNumber}</span>}
                      {!c.patientId && <span className="text-[11px] text-muted-foreground">{t('communications.unknownNumber')}</span>}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
          {conversations.data && conversations.data.total > PAGE_SIZE && (
            <Pagination page={page} pageSize={PAGE_SIZE} total={conversations.data.total} onPageChange={setPage} />
          )}
        </section>

        <section className={cn('flex min-h-0 flex-col', !hasSelection && 'hidden lg:flex')} aria-label={t('communications.conversation')}>
          {hasSelection ? (
            <>
              <div className="flex items-center gap-2 border-b p-3">
                <Button variant="ghost" size="icon" className="lg:hidden" aria-label={t('common.back')} onClick={() => router.replace(pathname, { scroll: false })}>
                  <ArrowLeft className="rtl:rotate-180" />
                </Button>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{title}</p>
                  {current?.patientName && <p className="text-xs text-muted-foreground" dir="ltr">{formatPhone(current.phone)}</p>}
                </div>
                {selectedPatient && can(me, 'patients.view') && (
                  <Button size="sm" variant="ghost" asChild>
                    <Link href={`/patients/${selectedPatient}`}><FileUser /> {t('communications.openPatient')}</Link>
                  </Button>
                )}
              </div>
              <ConversationThread key={selectedPatient ?? selectedPhone} patientId={selectedPatient ?? undefined} phone={selectedPatient ? undefined : selectedPhone ?? undefined} className="flex-1" />
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState icon={MessageCircle} title={t('communications.selectConversation')} />
            </div>
          )}
        </section>
      </Card>
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="communications.view">
      <Suspense>
        <CommunicationsPage />
      </Suspense>
    </RequirePermission>
  );
}
