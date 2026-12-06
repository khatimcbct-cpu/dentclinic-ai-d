'use client';
import {
  LOG_CHANNELS,
  MESSAGE_DIRECTIONS,
  renderTemplate,
  type MessageDto,
  type MessageStatus,
  type MessageTemplateDto,
  type MessagingStatusDto,
  type TemplateVariable,
  type ThreadDto,
} from '@dentclinic/shared';
import {
  Alert,
  Badge,
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  FormField,
  NativeSelect,
  Skeleton,
  Textarea,
} from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, CheckCheck, Clock, FileText, MessageSquareText, NotebookPen, Phone, Send, TriangleAlert, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { can, useCurrentUser } from '@/lib/session';

/** Variables only known when the message is about a specific appointment. */
const APPOINTMENT_VARIABLES: TemplateVariable[] = ['date', 'time', 'practitionerName', 'branchName'];

const STATUS_VARIANT: Record<MessageStatus, 'default' | 'accent' | 'success' | 'warning' | 'destructive' | 'outline'> = {
  QUEUED: 'outline',
  SENDING: 'outline',
  SENT: 'default',
  DELIVERED: 'accent',
  READ: 'success',
  FAILED: 'destructive',
  CANCELLED: 'outline',
  RECEIVED: 'default',
  LOGGED: 'outline',
};

export function MessageStatusBadge({ status }: { status: MessageStatus }) {
  const { t } = useI18n();
  return <Badge variant={STATUS_VARIANT[status]}>{t(`messageStatuses.${status}`)}</Badge>;
}

function StatusIcon({ status }: { status: MessageStatus }) {
  const { t } = useI18n();
  const label = t(`messageStatuses.${status}`);
  const cls = 'size-3.5';
  if (status === 'READ') return <CheckCheck className={cn(cls, 'text-sky-500')} aria-label={label} />;
  if (status === 'DELIVERED') return <CheckCheck className={cls} aria-label={label} />;
  if (status === 'SENT') return <Check className={cls} aria-label={label} />;
  if (status === 'FAILED') return <TriangleAlert className={cn(cls, 'text-destructive')} aria-label={label} />;
  if (status === 'QUEUED' || status === 'SENDING') return <Clock className={cls} aria-label={label} />;
  return null;
}

export function useMessagingStatus() {
  const me = useCurrentUser();
  return useQuery({
    queryKey: ['messaging', 'status'],
    queryFn: () => api<MessagingStatusDto>('/communications/status'),
    enabled: can(me, 'communications.view'),
    staleTime: 60_000,
  });
}

export function useSendableTemplates(enabled: boolean) {
  return useQuery({
    queryKey: ['messaging', 'sendable-templates'],
    queryFn: () => api<MessageTemplateDto[]>('/communications/templates'),
    enabled,
    staleTime: 60_000,
  });
}

async function invalidateCommunications(queryClient: ReturnType<typeof useQueryClient>) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['communications'] }),
    queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
  ]);
}

/** Sends an approved WhatsApp template (the only kind allowed outside the 24 h window). */
export function SendTemplateDialog({
  open,
  onOpenChange,
  patientId,
  appointmentId,
  defaultPurpose,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  patientId: string;
  appointmentId?: string;
  defaultPurpose?: MessageTemplateDto['purpose'];
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const templates = useSendableTemplates(open);
  const usable = (templates.data ?? []).filter((tpl) => appointmentId || !tpl.variables.some((v) => APPOINTMENT_VARIABLES.includes(v)));
  const [templateId, setTemplateId] = useState('');
  const selected = usable.find((tpl) => tpl.id === templateId);

  useEffect(() => {
    if (!open || templateId || !usable.length) return;
    const preferred = usable.find((tpl) => tpl.purpose === defaultPurpose && tpl.locale === i18n.locale) ?? usable.find((tpl) => tpl.purpose === defaultPurpose) ?? usable[0];
    setTemplateId(preferred!.id);
  }, [open, usable, templateId, defaultPurpose, i18n.locale]);

  const send = useMutation({
    mutationFn: () => api<MessageDto>('/communications/messages/template', { method: 'POST', body: { patientId, templateId, appointmentId: appointmentId ?? '' } }),
    onSuccess: async (m) => {
      if (m.status === 'FAILED') toast.error(t('communications.sendFailed', { reason: m.errorMessage ?? '' }));
      else toast.success(t('communications.sent'));
      await invalidateCommunications(queryClient);
      onOpenChange(false);
      setTemplateId('');
    },
  });

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setTemplateId(''); send.reset(); } }}>
      <DialogContent closeLabel={t('common.close')} className="max-w-lg" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t('communications.sendTemplateTitle')}</DialogTitle>
        </DialogHeader>
        {templates.error && <Alert variant="error">{errorMessage(i18n, templates.error)}</Alert>}
        {!templates.data && !templates.error ? (
          <Skeleton className="h-24" />
        ) : usable.length === 0 ? (
          <Alert variant="info">{t(appointmentId ? 'communications.noTemplates' : 'communications.noTemplatesWithoutAppointment')}</Alert>
        ) : (
          <>
            <FormField label={t('communications.template')}>
              <NativeSelect value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                {usable.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {t(`messagePurposes.${tpl.purpose}`)} · {t(`languages.${tpl.locale}`)}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            {selected && (
              <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                <p className="mb-1 text-xs font-medium text-muted-foreground">{t('communications.preview')}</p>
                <p className="whitespace-pre-line" dir="auto">
                  {renderTemplate(selected.body, selected.variables.map((v) => `[${t(`templateVariables.${v}`)}]`))}
                </p>
              </div>
            )}
            <p className="text-xs text-muted-foreground">{t('communications.templateHint')}</p>
          </>
        )}
        {send.error && <Alert variant="error">{errorMessage(i18n, send.error)}</Alert>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button disabled={!selected} loading={send.isPending} onClick={() => send.mutate()}>
            <Send className="rtl:-scale-x-100" /> {t('communications.send')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Records a phone call, a visit at the desk… in the patient's communication history. */
export function ContactLogDialog({ open, onOpenChange, patientId }: { open: boolean; onOpenChange: (o: boolean) => void; patientId: string }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const [channel, setChannel] = useState<(typeof LOG_CHANNELS)[number]>('PHONE');
  const [direction, setDirection] = useState<(typeof MESSAGE_DIRECTIONS)[number]>('OUTBOUND');
  const [body, setBody] = useState('');
  const [touched, setTouched] = useState(false);
  const empty = !body.trim();

  const log = useMutation({
    mutationFn: () => api<MessageDto>('/communications/logs', { method: 'POST', body: { patientId, channel, direction, body } }),
    onSuccess: async () => {
      toast.success(t('communications.logged'));
      await invalidateCommunications(queryClient);
      setBody('');
      setTouched(false);
      onOpenChange(false);
    },
  });

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) log.reset(); }}>
      <DialogContent closeLabel={t('common.close')} className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t('communications.logTitle')}</DialogTitle>
        </DialogHeader>
        <form
          method="post"
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setTouched(true);
            if (!empty) log.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('communications.channel')}>
              <NativeSelect value={channel} onChange={(e) => setChannel(e.target.value as typeof channel)}>
                {LOG_CHANNELS.map((c) => <option key={c} value={c}>{t(`messageChannels.${c}`)}</option>)}
              </NativeSelect>
            </FormField>
            <FormField label={t('communications.direction')}>
              <NativeSelect value={direction} onChange={(e) => setDirection(e.target.value as typeof direction)}>
                {MESSAGE_DIRECTIONS.map((d) => <option key={d} value={d}>{t(`messageDirections.${d}`)}</option>)}
              </NativeSelect>
            </FormField>
          </div>
          <FormField label={t('communications.summary')} hint={t('communications.summaryHint')} error={touched && empty ? t('errors.fieldRequired') : undefined}>
            <Textarea rows={3} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
          </FormField>
          {log.error && <Alert variant="error">{errorMessage(i18n, log.error)}</Alert>}
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
            <Button type="submit" loading={log.isPending}>{t('common.save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MessageBubble({ m }: { m: MessageDto }) {
  const { t } = useI18n();
  const isLog = m.channel !== 'WHATSAPP';
  const outbound = m.direction === 'OUTBOUND';
  return (
    <li className={cn('flex', outbound ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[85%] rounded-lg border px-3 py-2 text-sm shadow-sm',
          isLog ? 'border-dashed bg-background' : outbound ? 'border-primary/20 bg-primary/10' : 'bg-card',
        )}
      >
        {(isLog || m.purpose) && (
          <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            {isLog ? (m.channel === 'PHONE' ? <Phone className="size-3" aria-hidden /> : <NotebookPen className="size-3" aria-hidden />) : <FileText className="size-3" aria-hidden />}
            {isLog ? `${t(`messageChannels.${m.channel}`)} · ${t(`messageDirections.${m.direction}`)}` : t(`messagePurposes.${m.purpose!}`)}
          </p>
        )}
        <p className="whitespace-pre-line break-words" dir="auto">{m.body}</p>
        <p className="mt-1 flex flex-wrap items-center justify-end gap-1.5 text-[11px] text-muted-foreground">
          {m.createdBy && (
            <span className="inline-flex items-center gap-1"><UserRound className="size-3" aria-hidden />{m.createdBy}</span>
          )}
          {m.aiGenerated && (
            <span className="inline-flex items-center gap-1 text-primary"><Bot className="size-3" aria-hidden />{t('communications.aiReply')}</span>
          )}
          <span className="tabular" dir="ltr">{formatDateTime(m.sentAt ?? m.createdAt)}</span>
          {outbound && !isLog && <StatusIcon status={m.status} />}
        </p>
        {m.status === 'FAILED' && (
          <p className="mt-1 text-xs text-destructive">{t('communications.failedReason', { reason: m.errorMessage ?? '—' })}</p>
        )}
        {m.status === 'CANCELLED' && <p className="mt-1 text-xs text-muted-foreground">{t('communications.cancelledNote')}</p>}
        {m.status === 'QUEUED' && m.scheduledAt && new Date(m.scheduledAt).getTime() > Date.now() && (
          <p className="mt-1 text-xs text-muted-foreground">{t('communications.scheduledFor', { date: formatDateTime(m.scheduledAt) })}</p>
        )}
      </div>
    </li>
  );
}

/**
 * Conversation with a patient (or an unknown number): WhatsApp messages and logged
 * contacts, with the composer allowed by WhatsApp rules (free text within 24 h,
 * approved templates otherwise).
 */
export function ConversationThread({ patientId, phone, className }: { patientId?: string; phone?: string; className?: string }) {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const queryClient = useQueryClient();
  const status = useMessagingStatus();
  const canSend = can(me, 'communications.send');
  const [text, setText] = useState('');
  const [templateOpen, setTemplateOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);

  const thread = useQuery({
    queryKey: ['communications', 'thread', patientId ?? phone],
    queryFn: () => api<ThreadDto>('/communications/messages', { query: patientId ? { patientId } : { phone } }),
    refetchInterval: 15_000,
  });

  const count = thread.data?.messages.length ?? 0;
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [count]);

  const sendText = useMutation({
    mutationFn: () => api<MessageDto>('/communications/messages/text', { method: 'POST', body: patientId ? { patientId, body: text } : { phone, body: text } }),
    onSuccess: async (m) => {
      if (m.status === 'FAILED') toast.error(t('communications.sendFailed', { reason: m.errorMessage ?? '' }));
      setText('');
      await invalidateCommunications(queryClient);
    },
  });

  const enabled = status.data?.whatsappEnabled ?? false;
  const data = thread.data;
  const consentOk = !patientId || data?.whatsappConsent;

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      {thread.error && <Alert variant="error" className="m-3">{errorMessage(i18n, thread.error)}</Alert>}
      <ul ref={listRef} className="flex-1 space-y-2 overflow-y-auto p-3" aria-live="polite">
        {!data && !thread.error ? (
          [0, 1, 2].map((i) => <Skeleton key={i} className={cn('h-14 w-2/3', i % 2 && 'ms-auto')} />)
        ) : count === 0 ? (
          <li><EmptyState icon={MessageSquareText} title={t('communications.noMessages')} /></li>
        ) : (
          data?.messages.map((m) => <MessageBubble key={m.id} m={m} />)
        )}
      </ul>

      {canSend && data && (
        <div className="space-y-2 border-t p-3">
          {!enabled ? (
            <p className="text-xs text-muted-foreground">{t('communications.whatsappOff')}</p>
          ) : !consentOk ? (
            <p className="text-xs text-muted-foreground">{t('communications.noConsent')}</p>
          ) : data.windowOpen ? (
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim()) sendText.mutate();
              }}
            >
              <Textarea
                rows={2}
                maxLength={4096}
                value={text}
                dir="auto"
                aria-label={t('communications.messagePlaceholder')}
                placeholder={t('communications.messagePlaceholder')}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (text.trim()) sendText.mutate();
                  }
                }}
                className="min-h-0 flex-1 resize-none"
              />
              <Button type="submit" size="icon" aria-label={t('communications.send')} disabled={!text.trim()} loading={sendText.isPending}>
                <Send className="rtl:-scale-x-100" />
              </Button>
            </form>
          ) : (
            <p className="text-xs text-muted-foreground">{t('communications.windowClosed')}</p>
          )}
          {enabled && consentOk && data.windowOpen && data.windowClosesAt && (
            <p className="text-[11px] text-muted-foreground">{t('communications.windowOpenUntil', { date: formatDateTime(data.windowClosesAt) })}</p>
          )}
          {sendText.error && <Alert variant="error">{errorMessage(i18n, sendText.error)}</Alert>}
          {patientId && (
            <div className="flex flex-wrap gap-2">
              {enabled && consentOk && (
                <Button size="sm" variant="outline" onClick={() => setTemplateOpen(true)}>
                  <FileText /> {t('communications.sendTemplate')}
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => setLogOpen(true)}>
                <NotebookPen /> {t('communications.logContact')}
              </Button>
            </div>
          )}
        </div>
      )}
      {patientId && <SendTemplateDialog open={templateOpen} onOpenChange={setTemplateOpen} patientId={patientId} />}
      {patientId && <ContactLogDialog open={logOpen} onOpenChange={setLogOpen} patientId={patientId} />}
    </div>
  );
}
