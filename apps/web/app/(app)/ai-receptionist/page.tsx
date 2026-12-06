'use client';
import {
  AI_CHANNELS,
  AI_CONVERSATION_STATUSES,
  type AiConversationDetailDto,
  type AiConversationDto,
  type AiConversationStatus,
  type AiReplyDto,
  type AiStatusDto,
  type Paginated,
  type PatientSummaryDto,
} from '@dentclinic/shared';
import {
  Alert,
  Badge,
  Button,
  Card,
  cn,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Label,
  NativeSelect,
  Skeleton,
  Textarea,
} from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bot, CircleStop, Hand, MessageCircle, MessagesSquare, Mic, Play, Plus, Send, Settings, TerminalSquare, Wrench, XCircle } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { Pagination } from '@/components/pagination';
import { PatientPicker } from '@/components/patient-picker';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { formatDateTime, formatPhone } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { can, useCurrentUser } from '@/lib/session';

const PAGE_SIZE = 25;
const STATUS_VARIANT: Record<AiConversationStatus, 'success' | 'warning' | 'outline'> = { ACTIVE: 'success', HANDED_OFF: 'warning', CLOSED: 'outline' };

function useAiStatus() {
  return useQuery({ queryKey: ['ai', 'status'], queryFn: () => api<AiStatusDto>('/ai/status'), staleTime: 60_000 });
}

function StatusBadge({ status }: { status: AiConversationStatus }) {
  const { t } = useI18n();
  return <Badge variant={STATUS_VARIANT[status]}>{t(`aiStatuses.${status}`)}</Badge>;
}

function conversationTitle(c: AiConversationDto, t: ReturnType<typeof useI18n>['t']) {
  if (c.patientName) return c.patientName;
  if (c.phone) return formatPhone(c.phone);
  return t('aiConsole.unknownCaller');
}

/** New console test: as an unknown caller, or as a registered patient (identified like on WhatsApp). */
function NewTestDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (c: AiConversationDetailDto) => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [mode, setMode] = useState<'unknown' | 'patient'>('unknown');
  const [patient, setPatient] = useState<PatientSummaryDto | null>(null);
  const start = useMutation({
    mutationFn: () => api<AiConversationDetailDto>('/ai/console', { method: 'POST', body: mode === 'patient' && patient ? { patientId: patient.id } : {} }),
    onSuccess: (c) => {
      onCreated(c);
      onOpenChange(false);
      setPatient(null);
      setMode('unknown');
    },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t('common.close')} className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t('aiConsole.newTest')}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          {start.error && <Alert variant="error">{errorMessage(i18n, start.error)}</Alert>}
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">{t('aiConsole.testAs')}</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="mode" className="accent-primary" checked={mode === 'unknown'} onChange={() => setMode('unknown')} /> {t('aiConsole.asUnknown')}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="mode" className="accent-primary" checked={mode === 'patient'} onChange={() => setMode('patient')} /> {t('aiConsole.asPatient')}
            </label>
          </fieldset>
          {mode === 'patient' && (
            <div className="grid gap-1.5">
              <Label>{t('aiConsole.patient')}</Label>
              <PatientPicker value={patient} onChange={setPatient} />
            </div>
          )}
          <Alert variant="info">{t('aiConsole.realActionsWarning')}</Alert>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button loading={start.isPending} disabled={mode === 'patient' && !patient} onClick={() => start.mutate()}>
            <Play /> {t('aiConsole.start')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Records from the microphone and returns the transcription (the audio itself is not stored). */
function MicButton({ onText, disabled }: { onText: (text: string) => void; disabled?: boolean }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [recording, setRecording] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const transcribe = useMutation({
    mutationFn: (blob: Blob) => {
      const form = new FormData();
      form.append('audio', blob, `recording.${blob.type.includes('ogg') ? 'ogg' : blob.type.includes('mp4') ? 'm4a' : 'webm'}`);
      return api<{ text: string }>('/ai/console/transcribe', { method: 'POST', body: form });
    },
    onSuccess: (r) => (r.text ? onText(r.text) : toast.error(t('aiConsole.emptyTranscription'))),
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });
  useEffect(() => () => recorder.current?.stream.getTracks().forEach((tr) => tr.stop()), []);

  const startRec = async () => {
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      toast.error(t('aiConsole.micUnsupported'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunks.current = [];
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunks.current, { type: (rec.mimeType || 'audio/webm').split(';')[0] });
        if (blob.size) transcribe.mutate(blob);
      };
      recorder.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      toast.error(t('aiConsole.micDenied'));
    }
  };
  const stopRec = () => {
    recorder.current?.stop();
    setRecording(false);
  };

  return recording ? (
    <Button type="button" variant="destructive" size="icon" onClick={stopRec} aria-label={t('aiConsole.stopRecording')}>
      <CircleStop />
    </Button>
  ) : (
    <Button type="button" variant="outline" size="icon" loading={transcribe.isPending} disabled={disabled} onClick={() => void startRec()} aria-label={t('aiConsole.record')} title={t('aiConsole.record')}>
      <Mic />
    </Button>
  );
}

function Transcript({ conversation }: { conversation: AiConversationDetailDto }) {
  const { t, tDynamic } = useI18n();
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [conversation.messages.length]);
  if (!conversation.messages.length) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState icon={Bot} title={t('aiConsole.emptyTranscript')}>
          {conversation.channel === 'CONSOLE' && <p className="text-sm text-muted-foreground">{t('aiConsole.emptyTranscriptHint')}</p>}
        </EmptyState>
      </div>
    );
  }
  return (
    <ol className="flex-1 space-y-2 overflow-y-auto bg-muted/30 p-4" aria-live="polite">
      {conversation.messages.map((m) =>
        m.role === 'TOOL' ? (
          <li key={m.id} className="flex justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-0.5 text-[11px] text-muted-foreground">
              <Wrench className="size-3" aria-hidden /> {tDynamic(`aiTools.${m.toolName ?? ''}`)}
              {toolOutcome(m.content) === false && <span className="text-destructive">· {t('aiConsole.toolFailed')}</span>}
            </span>
          </li>
        ) : (
          <li key={m.id} className={cn('flex', m.role === 'ASSISTANT' ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[85%] rounded-lg border px-3 py-2 text-sm shadow-sm', m.role === 'ASSISTANT' ? 'border-primary/20 bg-primary/10' : 'bg-card')}>
              {m.role === 'ASSISTANT' && (
                <p className="mb-0.5 flex items-center gap-1 text-[11px] font-medium text-primary"><Bot className="size-3" aria-hidden /> {t('aiConsole.assistant')}</p>
              )}
              <p className="whitespace-pre-line break-words" dir="auto">{m.content}</p>
              <p className="mt-1 text-end text-[11px] text-muted-foreground tabular" dir="ltr">{formatDateTime(m.createdAt)}</p>
            </div>
          </li>
        ),
      )}
      <li ref={end} aria-hidden />
    </ol>
  );
}

function toolOutcome(content: string): boolean | null {
  try {
    const v = JSON.parse(content) as { ok?: unknown };
    return typeof v.ok === 'boolean' ? v.ok : null;
  } catch {
    return null;
  }
}

function Composer({ conversation, transcription }: { conversation: AiConversationDetailDto; transcription: boolean }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const send = useMutation({
    mutationFn: (body: string) => api<AiReplyDto>(`/ai/console/${conversation.id}/messages`, { method: 'POST', body: { text: body } }),
    onSuccess: async (r) => {
      setText('');
      queryClient.setQueryData(['ai', 'conversation', conversation.id], r.conversation);
      await queryClient.invalidateQueries({ queryKey: ['ai', 'conversations'] });
    },
    onError: async (e) => {
      toast.error(errorMessage(i18n, e));
      // The message is stored even when no reply could be produced.
      await queryClient.invalidateQueries({ queryKey: ['ai', 'conversation', conversation.id] });
      await queryClient.invalidateQueries({ queryKey: ['ai', 'conversations'] });
    },
  });
  const submit = () => {
    const v = text.trim();
    if (v && !send.isPending) send.mutate(v);
  };
  return (
    <form
      className="flex items-end gap-2 border-t p-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Textarea
        rows={2}
        dir="auto"
        value={text}
        maxLength={2000}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={t('aiConsole.placeholder')}
        aria-label={t('aiConsole.placeholder')}
        className="min-h-0 flex-1 resize-none"
        disabled={send.isPending}
      />
      {transcription && <MicButton disabled={send.isPending} onText={(v) => setText((cur) => (cur ? `${cur} ${v}` : v))} />}
      <Button type="submit" size="icon" loading={send.isPending} disabled={!text.trim()} aria-label={t('aiConsole.send')}>
        <Send className="rtl:-scale-x-100" />
      </Button>
    </form>
  );
}

function ConversationPane({ id, onBack }: { id: string; onBack: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const status = useAiStatus();
  const conversation = useQuery({
    queryKey: ['ai', 'conversation', id],
    queryFn: () => api<AiConversationDetailDto>(`/ai/conversations/${id}`),
    refetchInterval: (q) => (q.state.data?.channel === 'WHATSAPP' ? 15_000 : false),
  });
  const action = useMutation({
    mutationFn: (kind: 'resume' | 'close') => api<AiConversationDetailDto>(`/ai/conversations/${id}/${kind}`, { method: 'POST' }),
    onSuccess: async (c, kind) => {
      queryClient.setQueryData(['ai', 'conversation', id], c);
      await queryClient.invalidateQueries({ queryKey: ['ai', 'conversations'] });
      toast.success(t(kind === 'resume' ? 'aiConsole.resumed' : 'aiConsole.closed'));
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });
  const c = conversation.data;
  if (conversation.error) return <Alert variant="error" className="m-4">{errorMessage(i18n, conversation.error)}</Alert>;
  if (!c) return <div className="p-4"><Skeleton className="h-40" /></div>;
  const canAct = can(me, 'ai.console');
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label={t('common.back')} onClick={onBack}>
          <ArrowLeft className="rtl:rotate-180" />
        </Button>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 truncate font-semibold">
            {conversationTitle(c, t)} <StatusBadge status={c.status} />
          </p>
          <p className="text-xs text-muted-foreground">
            {t(`aiChannels.${c.channel}`)}
            {c.createdBy && ` · ${t('aiConsole.testedBy', { name: c.createdBy })}`}
            {' · '}
            {t('aiConsole.usage', { replies: c.replies, tokens: (c.promptTokens + c.completionTokens).toLocaleString(i18n.locale) })}
          </p>
        </div>
        {c.channel === 'WHATSAPP' && can(me, 'communications.view') && (
          <Button size="sm" variant="ghost" asChild>
            <Link href={c.patientId ? `/communications?patient=${c.patientId}` : `/communications?phone=${encodeURIComponent(c.phone ?? '')}`}>
              <MessagesSquare /> {t('aiConsole.openInbox')}
            </Link>
          </Button>
        )}
        {canAct && c.status === 'HANDED_OFF' && (
          <Button size="sm" variant="outline" loading={action.isPending && action.variables === 'resume'} onClick={() => action.mutate('resume')}>
            <Bot /> {t('aiConsole.resume')}
          </Button>
        )}
        {canAct && c.status !== 'CLOSED' && (
          <Button size="sm" variant="ghost" loading={action.isPending && action.variables === 'close'} onClick={() => action.mutate('close')}>
            <XCircle /> {t('aiConsole.close')}
          </Button>
        )}
      </div>
      {c.status === 'HANDED_OFF' && (
        <Alert variant="info" className="m-3 mb-0">
          <span className="inline-flex items-center gap-1.5"><Hand className="size-4" aria-hidden /> {t('aiConsole.handedOffBanner', { reason: c.handoffReason ?? '—' })}</span>
        </Alert>
      )}
      <Transcript conversation={c} />
      {c.channel === 'CONSOLE' && c.status === 'ACTIVE' && canAct && status.data?.enabled && <Composer conversation={c} transcription={status.data.transcription} />}
      {c.channel === 'CONSOLE' && c.status === 'ACTIVE' && status.data && !status.data.enabled && (
        <p className="border-t p-3 text-sm text-muted-foreground">{t('aiConsole.disabledComposer')}</p>
      )}
    </>
  );
}

function AiReceptionistPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const selected = params.get('conversation');
  const [channel, setChannel] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const aiStatus = useAiStatus();

  useEffect(() => setPage(1), [channel, status]);
  const list = useQuery({
    queryKey: ['ai', 'conversations', { channel, status, page }],
    queryFn: () => api<Paginated<AiConversationDto>>('/ai/conversations', { query: { channel, status, page, pageSize: PAGE_SIZE } }),
    refetchInterval: 20_000,
  });
  const select = (id: string | null) => router.replace(id ? `${pathname}?conversation=${id}` : pathname, { scroll: false });

  return (
    <>
      <PageHeader
        title={t('aiConsole.title')}
        description={t('aiConsole.subtitle')}
        actions={
          <>
            {can(me, 'ai.configure') && (
              <Button variant="outline" asChild>
                <Link href="/settings/ai"><Settings /> {t('nav.aiSettings')}</Link>
              </Button>
            )}
            {can(me, 'ai.console') && (
              <Button disabled={!aiStatus.data?.enabled} onClick={() => setCreating(true)}>
                <Plus /> {t('aiConsole.newTest')}
              </Button>
            )}
          </>
        }
      />
      {aiStatus.data && !aiStatus.data.enabled && <Alert variant="info" className="mb-4">{t('aiConsole.disabledBanner')}</Alert>}
      <Card className="grid min-h-[32rem] overflow-hidden lg:h-[calc(100dvh-14rem)] lg:grid-cols-[22rem_1fr]">
        <section className={cn('flex min-h-0 flex-col border-e', selected && 'hidden lg:flex')} aria-label={t('aiConsole.conversations')}>
          <div className="grid grid-cols-2 gap-2 border-b p-3">
            <NativeSelect value={channel} onChange={(e) => setChannel(e.target.value)} aria-label={t('aiConsole.channel')}>
              <option value="">{t('aiConsole.allChannels')}</option>
              {AI_CHANNELS.map((c) => <option key={c} value={c}>{t(`aiChannels.${c}`)}</option>)}
            </NativeSelect>
            <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)} aria-label={t('common.status')}>
              <option value="">{t('aiConsole.allStatuses')}</option>
              {AI_CONVERSATION_STATUSES.map((s) => <option key={s} value={s}>{t(`aiStatuses.${s}`)}</option>)}
            </NativeSelect>
          </div>
          {list.error && <Alert variant="error" className="m-3">{errorMessage(i18n, list.error)}</Alert>}
          <ul className="flex-1 divide-y overflow-y-auto">
            {!list.data && !list.error ? (
              [0, 1, 2, 3].map((i) => <li key={i} className="p-3"><Skeleton className="h-12" /></li>)
            ) : list.data?.items.length === 0 ? (
              <li><EmptyState icon={Bot} title={t('aiConsole.noConversations')} /></li>
            ) : (
              list.data?.items.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => select(c.id)}
                    aria-current={c.id === selected ? 'true' : undefined}
                    className={cn('flex w-full items-start gap-3 p-3 text-start transition-colors hover:bg-muted/60', c.id === selected && 'bg-muted')}
                  >
                    <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                      {c.channel === 'WHATSAPP' ? <MessageCircle className="size-4" aria-hidden /> : <TerminalSquare className="size-4" aria-hidden />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-medium" dir={!c.patientName && c.phone ? 'ltr' : undefined}>{conversationTitle(c, t)}</span>
                        <span className="shrink-0 text-[11px] text-muted-foreground tabular" dir="ltr">{formatDateTime(c.lastActivityAt)}</span>
                      </span>
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs text-muted-foreground" dir="auto">{c.lastMessage ?? '—'}</span>
                        {c.status !== 'ACTIVE' && <StatusBadge status={c.status} />}
                      </span>
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
          {list.data && list.data.total > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={list.data.total} onPageChange={setPage} />}
        </section>
        <section className={cn('flex min-h-0 flex-col', !selected && 'hidden lg:flex')} aria-label={t('aiConsole.conversation')}>
          {selected ? (
            <ConversationPane key={selected} id={selected} onBack={() => select(null)} />
          ) : (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState icon={Bot} title={t('aiConsole.selectConversation')}>
                {can(me, 'ai.console') && <p className="text-sm text-muted-foreground">{t('aiConsole.selectHint')}</p>}
              </EmptyState>
            </div>
          )}
        </section>
      </Card>
      <NewTestDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={(c) => {
          queryClient.setQueryData(['ai', 'conversation', c.id], c);
          void queryClient.invalidateQueries({ queryKey: ['ai', 'conversations'] });
          select(c.id);
        }}
      />
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="ai.view">
      <Suspense>
        <AiReceptionistPage />
      </Suspense>
    </RequirePermission>
  );
}
