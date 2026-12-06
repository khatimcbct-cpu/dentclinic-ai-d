'use client';
import { roomSchema, type BranchDto, type RoomDto } from '@dentclinic/shared';
import { Alert, Badge, Button, Dialog, DialogContent, DialogHeader, DialogTitle, Input, Skeleton } from '@dentclinic/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, Plus, Power, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { useRooms } from '@/lib/scheduling';

/** Treatment rooms / chairs of one branch: add, rename, (de)activate, delete. */
export function RoomsDialog({ branch, canManage, onClose }: { branch: BranchDto; canManage: boolean; onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const queryClient = useQueryClient();
  const rooms = useRooms({ branchId: branch.id, includeInactive: true });
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [deleting, setDeleting] = useState<RoomDto | null>(null);

  const done = async () => queryClient.invalidateQueries({ queryKey: ['rooms'] });
  const save = useMutation({
    mutationFn: (v: { id?: string; name: string; isActive: boolean }) => {
      const body = { branchId: branch.id, name: v.name, isActive: v.isActive };
      return v.id ? api<RoomDto>(`/rooms/${v.id}`, { method: 'PUT', body }) : api<RoomDto>('/rooms', { method: 'POST', body });
    },
    onSuccess: async (_r, v) => {
      toast.success(t(v.id ? 'common.savedSuccessfully' : 'common.createdSuccessfully'));
      if (!v.id) setName('');
      setEditingId(null);
      await done();
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });
  const remove = useMutation({
    mutationFn: (r: RoomDto) => api<void>(`/rooms/${r.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast.success(t('common.deletedSuccessfully'));
      setDeleting(null);
      await done();
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = roomSchema.safeParse({ branchId: branch.id, name, isActive: true });
    if (!parsed.success) {
      setNameError(i18n.tDynamic(parsed.error.issues[0]?.message.startsWith('errors.') ? parsed.error.issues[0].message : 'errors.fieldRequired'));
      return;
    }
    setNameError(null);
    save.mutate({ name: parsed.data.name, isActive: true });
  };

  return (
    <>
      <Dialog open={!deleting} onOpenChange={(o) => !o && onClose()}>
        <DialogContent closeLabel={t('common.close')} className="max-w-lg" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{t('rooms.title')} · {branch.name}</DialogTitle>
          </DialogHeader>
          {rooms.error && <Alert variant="error">{errorMessage(i18n, rooms.error)}</Alert>}
          {!rooms.data ? (
            <Skeleton className="h-24" />
          ) : rooms.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('rooms.empty')}</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {rooms.data.map((r) => (
                <li key={r.id} className="flex items-center gap-2 px-3 py-2">
                  {editingId === r.id ? (
                    <form
                      className="flex flex-1 items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (editName.trim()) save.mutate({ id: r.id, name: editName.trim(), isActive: r.isActive });
                      }}
                    >
                      <Input autoFocus value={editName} maxLength={100} onChange={(e) => setEditName(e.target.value)} aria-label={t('fields.name')} className="h-8" />
                      <Button type="submit" size="icon" variant="ghost" aria-label={t('common.save')} loading={save.isPending}><Check /></Button>
                      <Button size="icon" variant="ghost" aria-label={t('common.cancel')} onClick={() => setEditingId(null)}><X /></Button>
                    </form>
                  ) : (
                    <>
                      <span className="flex-1 text-sm font-medium">{r.name}</span>
                      {!r.isActive && <Badge variant="outline">{t('common.inactive')}</Badge>}
                      {canManage && (
                        <div className="flex gap-1">
                          <Button size="icon" variant="ghost" aria-label={t('common.edit')} onClick={() => { setEditingId(r.id); setEditName(r.name); }}><Pencil /></Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={r.isActive ? t('users.deactivate') : t('users.activate')}
                            title={r.isActive ? t('users.deactivate') : t('users.activate')}
                            onClick={() => save.mutate({ id: r.id, name: r.name, isActive: !r.isActive })}
                          >
                            <Power />
                          </Button>
                          <Button size="icon" variant="ghost" className="text-destructive" aria-label={t('common.delete')} onClick={() => setDeleting(r)}><Trash2 /></Button>
                        </div>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canManage && (
            <form className="grid gap-1" onSubmit={add} noValidate>
              <div className="flex gap-2">
                <Input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder={t('rooms.namePlaceholder')} aria-label={t('fields.name')} aria-invalid={Boolean(nameError) || undefined} />
                <Button type="submit" loading={save.isPending && !editingId}><Plus /> {t('rooms.add')}</Button>
              </div>
              {nameError && <p role="alert" className="text-xs font-medium text-destructive">{nameError}</p>}
            </form>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t('common.delete')}
        description={t('rooms.deleteConfirm', { name: deleting?.name ?? '' })}
        confirmLabel={t('common.delete')}
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </>
  );
}
