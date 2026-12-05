'use client';
import type { BranchDto, Paginated, RoleDto, UserDto } from '@dentclinic/shared';
import {
  Alert,
  Badge,
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  Input,
  NativeSelect,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@dentclinic/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, MoreHorizontal, Pencil, Plus, Search, UserCheck, UserX, Users } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PageHeader } from '@/components/page-header';
import { Pagination } from '@/components/pagination';
import { RequirePermission } from '@/components/require-permission';
import { api } from '@/lib/api';
import { formatDateTime, formatPhone } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { useRoleLabel } from '@/lib/labels';
import { can, useCurrentUser } from '@/lib/session';
import { ResetPasswordDialog } from './reset-password-dialog';
import { UserFormDialog } from './user-form-dialog';

function UsersPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const roleLabel = useRoleLabel();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [status, setStatus] = useState<'active' | 'inactive' | 'all'>('active');
  const [roleId, setRoleId] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<UserDto | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [resetting, setResetting] = useState<UserDto | null>(null);
  const [toggling, setToggling] = useState<UserDto | null>(null);

  const canManageForm = can(me, 'roles.view') && can(me, 'branches.view');
  const users = useQuery({
    queryKey: ['users', { search: deferredSearch, status, roleId, page }],
    queryFn: () => api<Paginated<UserDto>>('/users', { query: { search: deferredSearch, status, roleId, page, pageSize: 20 } }),
    placeholderData: keepPreviousData,
  });
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<RoleDto[]>('/roles'), enabled: can(me, 'roles.view') });
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<BranchDto[]>('/branches'), enabled: can(me, 'branches.view') });

  const toggle = useMutation({
    mutationFn: (u: UserDto) => api<UserDto>(`/users/${u.id}/${u.isActive ? 'deactivate' : 'activate'}`, { method: 'POST' }),
    onSuccess: async () => {
      toast.success(t('common.savedSuccessfully'));
      setToggling(null);
      await queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (e) => toast.error(errorMessage(i18n, e)),
  });

  const openForm = (u: UserDto | null) => {
    setEditing(u);
    setFormOpen(true);
  };

  return (
    <>
      <PageHeader
        title={t('users.title')}
        description={t('users.subtitle')}
        actions={
          can(me, 'users.create') && canManageForm ? (
            <Button onClick={() => openForm(null)}>
              <Plus /> {t('users.add')}
            </Button>
          ) : null
        }
      />
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={t('users.searchPlaceholder')}
              aria-label={t('common.search')}
              className="ps-9"
            />
          </div>
          <NativeSelect className="w-40" value={status} onChange={(e) => { setStatus(e.target.value as typeof status); setPage(1); }} aria-label={t('common.status')}>
            <option value="active">{t('users.statusActive')}</option>
            <option value="inactive">{t('users.statusInactive')}</option>
            <option value="all">{t('common.all')}</option>
          </NativeSelect>
          {roles.data && (
            <NativeSelect className="w-52" value={roleId} onChange={(e) => { setRoleId(e.target.value); setPage(1); }} aria-label={t('fields.roles')}>
              <option value="">{t('users.allRoles')}</option>
              {roles.data.map((r) => (
                <option key={r.id} value={r.id}>{roleLabel(r)}</option>
              ))}
            </NativeSelect>
          )}
        </div>

        {users.error && <Alert variant="error" className="m-3">{errorMessage(i18n, users.error)}</Alert>}
        {!users.data && !users.error ? (
          <div className="grid gap-2 p-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : users.data && users.data.items.length === 0 ? (
          <EmptyState icon={Users} title={t('common.noResults')} />
        ) : users.data ? (
          <>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{t('fields.fullName')}</TableHead>
                  <TableHead>{t('fields.roles')}</TableHead>
                  <TableHead className="hidden md:table-cell">{t('fields.phone')}</TableHead>
                  <TableHead className="hidden lg:table-cell">{t('fields.lastLogin')}</TableHead>
                  <TableHead>{t('common.status')}</TableHead>
                  <TableHead className="w-12"><span className="sr-only">{t('common.actions')}</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.data.items.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>
                      <p className="font-medium">
                        {u.firstName} {u.lastName}
                        {u.id === me.id && <span className="ms-1 text-xs text-muted-foreground">({t('common.you')})</span>}
                      </p>
                      <p className="text-xs text-muted-foreground" dir="ltr">{u.email}</p>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {u.roles.map((r) => (
                          <Badge key={r.id} variant={r.key === 'SUPER_ADMIN' ? 'accent' : 'default'}>{roleLabel(r)}</Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="hidden tabular md:table-cell" dir="ltr">{formatPhone(u.phone)}</TableCell>
                    <TableCell className="hidden text-muted-foreground tabular lg:table-cell">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : t('common.never')}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Badge variant={u.isActive ? 'success' : 'outline'}>{u.isActive ? t('common.active') : t('common.inactive')}</Badge>
                        {u.mustChangePassword && <Badge variant="warning">{t('users.mustChangeBadge')}</Badge>}
                      </div>
                    </TableCell>
                    <TableCell>
                      {u.id !== me.id && (can(me, 'users.update') || can(me, 'users.deactivate') || can(me, 'users.reset_password')) && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label={t('common.actions')}>
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {can(me, 'users.update') && canManageForm && (
                              <DropdownMenuItem onSelect={() => openForm(u)}>
                                <Pencil /> {t('common.edit')}
                              </DropdownMenuItem>
                            )}
                            {can(me, 'users.reset_password') && (
                              <DropdownMenuItem onSelect={() => setResetting(u)}>
                                <KeyRound /> {t('users.resetPassword')}
                              </DropdownMenuItem>
                            )}
                            {can(me, 'users.deactivate') && (
                              <DropdownMenuItem onSelect={() => (u.isActive ? setToggling(u) : toggle.mutate(u))} className={u.isActive ? 'text-destructive focus:text-destructive' : undefined}>
                                {u.isActive ? <UserX /> : <UserCheck />} {u.isActive ? t('users.deactivate') : t('users.activate')}
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                      {u.id === me.id && can(me, 'users.update') && canManageForm && (
                        <Button variant="ghost" size="icon" aria-label={t('common.edit')} onClick={() => openForm(u)}>
                          <Pencil />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination page={users.data.page} pageSize={users.data.pageSize} total={users.data.total} onPageChange={setPage} />
          </>
        ) : null}
      </Card>

      {formOpen && roles.data && branches.data && (
        <UserFormDialog open={formOpen} onOpenChange={setFormOpen} user={editing} roles={roles.data} branches={branches.data} />
      )}
      <ResetPasswordDialog user={resetting} onClose={() => setResetting(null)} />
      <ConfirmDialog
        open={Boolean(toggling)}
        onOpenChange={(o) => !o && setToggling(null)}
        title={t('users.deactivate')}
        description={t('users.deactivateConfirm', { name: toggling ? `${toggling.firstName} ${toggling.lastName}` : '' })}
        confirmLabel={t('users.deactivate')}
        destructive
        loading={toggle.isPending}
        onConfirm={() => toggling && toggle.mutate(toggling)}
      />
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="users.view">
      <UsersPage />
    </RequirePermission>
  );
}
