'use client';
import type { NotificationDto, NotificationListDto } from '@dentclinic/shared';
import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@dentclinic/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, MessageCircle, TriangleAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { formatDateTime, formatPhone } from '@/lib/format';
import { useI18n } from '@/lib/i18n';

const KEY = ['notifications'];

/** Unknown senders are identified by their number (E.164): show it in the local format. */
const displayName = (name: string | undefined) => (name?.startsWith('+') ? formatPhone(name) : name ?? '');

/** Header bell: personal notifications (new WhatsApp messages, failed sends), polled every 30 s. */
export function NotificationsBell() {
  const { t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: KEY,
    queryFn: () => api<NotificationListDto>('/notifications'),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  const markRead = useMutation({
    mutationFn: (id: string) => api<void>(`/notifications/${id}/read`, { method: 'POST' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
  const markAll = useMutation({
    mutationFn: () => api<void>('/notifications/read-all', { method: 'POST' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });

  const unread = list.data?.unread ?? 0;
  const open = (n: NotificationDto) => {
    if (!n.readAt) markRead.mutate(n.id);
    if (n.link) {
      router.push(n.link);
      void queryClient.invalidateQueries({ queryKey: ['communications'] });
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? t('notifications.unreadLabel', { count: unread }) : t('notifications.title')}>
          <Bell />
          {unread > 0 && (
            <span className="absolute end-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-4 text-white tabular" aria-hidden>
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel className="flex items-center justify-between gap-2">
          <span>{t('notifications.title')}</span>
          {unread > 0 && (
            <button type="button" className="text-xs font-normal text-primary hover:underline" onClick={() => markAll.mutate()}>
              {t('notifications.markAllRead')}
            </button>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {list.error ? (
          <p className="px-2 py-4 text-center text-sm text-muted-foreground">{t('errors.network')}</p>
        ) : !list.data?.items.length ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">{t('notifications.empty')}</p>
        ) : (
          <div className="max-h-96 overflow-y-auto">
            {list.data.items.map((n) => (
              <DropdownMenuItem key={n.id} onSelect={() => open(n)} className="items-start gap-2 py-2">
                {n.type === 'MESSAGE_FAILED' ? <TriangleAlert className="mt-0.5 text-destructive" /> : <MessageCircle className="mt-0.5 text-primary" />}
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-sm', !n.readAt && 'font-semibold')}>{t(`notifications.types.${n.type}`, { name: displayName(n.params['name']) })}</span>
                  <span className="block text-[11px] text-muted-foreground tabular" dir="ltr">{formatDateTime(n.createdAt)}</span>
                </span>
                {!n.readAt && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label={t('notifications.unread')} />}
              </DropdownMenuItem>
            ))}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
