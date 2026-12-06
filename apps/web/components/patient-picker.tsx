'use client';
import type { Paginated, PatientListItemDto, PatientSummaryDto } from '@dentclinic/shared';
import { Button, Input } from '@dentclinic/ui';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { useDeferredValue, useId, useState } from 'react';
import { api } from '@/lib/api';
import { formatPhone } from '@/lib/format';
import { useI18n } from '@/lib/i18n';

/**
 * Searchable patient selector (combobox pattern): type a name, phone or file number,
 * pick from the results with mouse or keyboard.
 */
export function PatientPicker({
  value,
  onChange,
  invalid,
  readOnly,
}: {
  value: PatientSummaryDto | null;
  onChange: (p: PatientSummaryDto | null) => void;
  invalid?: boolean;
  /** Shows the selected patient without the "change" action. */
  readOnly?: boolean;
}) {
  const { t } = useI18n();
  const listId = useId();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const deferred = useDeferredValue(search.trim());
  const results = useQuery({
    queryKey: ['patients', 'picker', deferred],
    queryFn: () => api<Paginated<PatientListItemDto>>('/patients', { query: { search: deferred, pageSize: 8 } }),
    enabled: deferred.length >= 2,
  });
  const items = deferred.length >= 2 ? (results.data?.items ?? []) : [];

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
        <div className="min-w-0">
          <p className="truncate font-medium">{value.lastName} {value.firstName}</p>
          <p className="text-xs text-muted-foreground">
            <span dir="ltr">{value.fileNumber}</span> · <span dir="ltr">{formatPhone(value.phone)}</span>
          </p>
        </div>
        {!readOnly && (
          <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
            <X /> {t('appointments.changePatient')}
          </Button>
        )}
      </div>
    );
  }

  const pick = (p: PatientSummaryDto) => {
    onChange(p);
    setSearch('');
    setOpen(false);
  };

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input
        role="combobox"
        aria-expanded={open && items.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        className="ps-9"
        value={search}
        placeholder={t('appointments.searchPatient')}
        onChange={(e) => {
          setSearch(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!items.length) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, items.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            pick(items[active]!);
          } else if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && deferred.length >= 2 && (
        <ul id={listId} role="listbox" className="absolute z-50 mt-1 max-h-72 w-full overflow-auto rounded-md border bg-popover p-1 shadow-lg">
          {items.length === 0 && !results.isFetching && <li className="px-3 py-2 text-sm text-muted-foreground">{t('common.noResults')}</li>}
          {items.map((p, i) => (
            <li
              key={p.id}
              role="option"
              aria-selected={i === active}
              className="cursor-pointer rounded px-3 py-2 text-sm aria-selected:bg-secondary"
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(p);
              }}
            >
              <span className="font-medium">{p.lastName} {p.firstName}</span>
              <span className="ms-2 text-xs text-muted-foreground" dir="ltr">{p.fileNumber}</span>
              <span className="ms-2 text-xs text-muted-foreground" dir="ltr">{formatPhone(p.phone)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
