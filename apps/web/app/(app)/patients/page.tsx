'use client';
import type { Paginated, PatientListItemDto } from '@dentclinic/shared';
import { ageInYears } from '@dentclinic/shared';
import {
  Alert,
  Badge,
  Button,
  Card,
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
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Plus, Search, UsersRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { Pagination } from '@/components/pagination';
import { RequirePermission } from '@/components/require-permission';
import { useWilayaName } from '@/components/wilaya-select';
import { api } from '@/lib/api';
import { formatDateTime, formatPhone, todayIso } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { can, useCurrentUser } from '@/lib/session';

function PatientsPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const me = useCurrentUser();
  const router = useRouter();
  const wilayaName = useWilayaName();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search.trim());
  const [status, setStatus] = useState<'active' | 'archived' | 'all'>('active');
  const [page, setPage] = useState(1);
  const today = todayIso();

  const patients = useQuery({
    queryKey: ['patients', { search: deferredSearch, status, page }],
    queryFn: () => api<Paginated<PatientListItemDto>>('/patients', { query: { search: deferredSearch, status, page, pageSize: 25 } }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title={t('patients.title')}
        description={t('patients.subtitle')}
        actions={
          can(me, 'patients.create') ? (
            <Button asChild>
              <Link href="/patients/new">
                <Plus /> {t('patients.add')}
              </Link>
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
              placeholder={t('patients.searchPlaceholder')}
              aria-label={t('common.search')}
              className="ps-9"
            />
          </div>
          <NativeSelect
            className="w-40"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as typeof status);
              setPage(1);
            }}
            aria-label={t('common.status')}
          >
            <option value="active">{t('patients.statusActive')}</option>
            <option value="archived">{t('patients.statusArchived')}</option>
            <option value="all">{t('common.all')}</option>
          </NativeSelect>
        </div>

        {patients.error && <Alert variant="error" className="m-3">{errorMessage(i18n, patients.error)}</Alert>}
        {!patients.data && !patients.error ? (
          <div className="grid gap-2 p-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : patients.data && patients.data.items.length === 0 ? (
          <EmptyState icon={UsersRound} title={deferredSearch ? t('common.noResults') : t('patients.empty')}>
            {!deferredSearch && can(me, 'patients.create') && (
              <Button asChild size="sm">
                <Link href="/patients/new"><Plus /> {t('patients.add')}</Link>
              </Button>
            )}
          </EmptyState>
        ) : patients.data ? (
          <>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{t('fields.fullName')}</TableHead>
                  <TableHead className="hidden sm:table-cell">{t('patients.fileNumber')}</TableHead>
                  <TableHead>{t('fields.phone')}</TableHead>
                  <TableHead className="hidden md:table-cell">{t('patients.age')}</TableHead>
                  <TableHead className="hidden lg:table-cell">{t('fields.wilaya')}</TableHead>
                  <TableHead className="hidden md:table-cell">{t('patients.nextAppointment')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {patients.data.items.map((p) => {
                  const age = p.dateOfBirth ? ageInYears(p.dateOfBirth, today) : null;
                  return (
                    <TableRow key={p.id} className="cursor-pointer" onClick={() => router.push(`/patients/${p.id}`)}>
                      <TableCell>
                        <Link href={`/patients/${p.id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                          {p.lastName} {p.firstName}
                        </Link>
                        {(p.lastNameAr || p.firstNameAr) && (
                          <p className="text-xs text-muted-foreground" dir="rtl" lang="ar">{p.lastNameAr} {p.firstNameAr}</p>
                        )}
                        {p.isArchived && <Badge variant="outline" className="ms-1">{t('patients.archived')}</Badge>}
                      </TableCell>
                      <TableCell className="hidden tabular sm:table-cell" dir="ltr">{p.fileNumber}</TableCell>
                      <TableCell className="tabular" dir="ltr">{formatPhone(p.phone)}</TableCell>
                      <TableCell className="hidden tabular md:table-cell">
                        {age === null ? '—' : t('patients.ageYears', { age })}
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">{wilayaName(p.wilayaCode)}</TableCell>
                      <TableCell className="hidden tabular text-muted-foreground md:table-cell">
                        {p.nextAppointmentAt ? formatDateTime(p.nextAppointmentAt) : '—'}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <Pagination page={patients.data.page} pageSize={patients.data.pageSize} total={patients.data.total} onPageChange={setPage} />
          </>
        ) : null}
      </Card>
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission="patients.view">
      <PatientsPage />
    </RequirePermission>
  );
}
