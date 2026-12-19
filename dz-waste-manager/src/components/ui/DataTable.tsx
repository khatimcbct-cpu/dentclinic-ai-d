import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { EmptyState } from './Misc';
import { useData } from '../../store/DataStore';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number;
  className?: string;
  headerClassName?: string;
  hideOnMobile?: boolean;
}

interface DataTableProps<T> {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  pageSize?: number;
  initialSort?: { key: string; dir: 'asc' | 'desc' };
  emptyTitle?: string;
  emptyText?: string;
  emptyAction?: ReactNode;
  compact?: boolean;
  footer?: ReactNode;
}

export function DataTable<T>({ rows, columns, rowKey, onRowClick, pageSize, initialSort, emptyTitle, emptyText, emptyAction, compact, footer }: DataTableProps<T>) {
  const { L, lang } = useI18n();
  const { state } = useData();
  const size = pageSize ?? state.settings.pageSize ?? 10;
  const [sort, setSort] = useState(initialSort);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 280);
    return () => clearTimeout(t);
  }, []);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const sv = col.sortValue;
    return [...rows].sort((a, b) => {
      const x = sv(a);
      const y = sv(b);
      const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'fr', { numeric: true });
      return sort.dir === 'asc' ? r : -r;
    });
  }, [rows, sort, columns]);

  const pages = Math.max(1, Math.ceil(sorted.length / size));
  useEffect(() => {
    if (page > pages) setPage(1);
  }, [pages, page]);
  const visible = sorted.slice((page - 1) * size, page * size);

  const toggleSort = (key: string) => setSort((s) => (s?.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  const Prev = lang === 'ar' ? ChevronRight : ChevronLeft;
  const Next = lang === 'ar' ? ChevronLeft : ChevronRight;
  const cell = compact ? 'px-3 py-2' : 'px-4 py-3';

  return (
    <div className="card overflow-hidden">
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80">
              {columns.map((c) => (
                <th key={c.key} className={`${cell} text-start text-[11px] font-semibold tracking-wide whitespace-nowrap text-slate-500 uppercase ${c.hideOnMobile ? 'hidden md:table-cell' : ''} ${c.headerClassName ?? ''}`}>
                  {c.sortValue ? (
                    <button className="inline-flex items-center gap-1 uppercase hover:text-slate-800" onClick={() => toggleSort(c.key)}>
                      {c.header}
                      {sort?.key === c.key ? sort.dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-40" />}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading
              ? Array.from({ length: Math.min(size, 6) }).map((_, i) => (
                  <tr key={i}>
                    {columns.map((c) => (
                      <td key={c.key} className={`${cell} ${c.hideOnMobile ? 'hidden md:table-cell' : ''}`}>
                        <div className="h-3.5 w-3/4 animate-pulse rounded bg-slate-100" />
                      </td>
                    ))}
                  </tr>
                ))
              : visible.map((row) => (
                  <tr key={rowKey(row)} onClick={onRowClick ? () => onRowClick(row) : undefined} className={`transition ${onRowClick ? 'cursor-pointer hover:bg-forest-50/50' : 'hover:bg-slate-50/60'}`}>
                    {columns.map((c) => (
                      <td key={c.key} className={`${cell} align-middle ${c.hideOnMobile ? 'hidden md:table-cell' : ''} ${c.className ?? ''}`}>
                        {c.render(row)}
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {!loading && rows.length === 0 && (
        <EmptyState title={emptyTitle ?? L('Aucun résultat', 'لا توجد نتائج')} text={emptyText ?? L('Modifiez vos filtres ou ajoutez un nouvel élément.', 'غيّر عوامل التصفية أو أضف عنصرا جديدا.')} action={emptyAction} />
      )}
      {footer}
      {rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">
          <span>
            {L('Affichage', 'عرض')} <b className="text-slate-700">{(page - 1) * size + 1}</b>–<b className="text-slate-700">{Math.min(page * size, sorted.length)}</b> {L('sur', 'من')} <b className="text-slate-700">{sorted.length}</b>
          </span>
          <div className="flex items-center gap-1">
            <button disabled={page === 1} onClick={() => setPage((p) => p - 1)} className="inline-flex size-7 items-center justify-center rounded-md border border-slate-200 hover:bg-slate-50 disabled:opacity-40">
              <Prev className="size-3.5" />
            </button>
            {Array.from({ length: pages }, (_, i) => i + 1)
              .filter((p) => p === 1 || p === pages || Math.abs(p - page) <= 1)
              .map((p, i, arr) => (
                <span key={p} className="flex items-center">
                  {i > 0 && arr[i - 1] !== p - 1 && <span className="px-1">…</span>}
                  <button onClick={() => setPage(p)} className={`inline-flex h-7 min-w-7 items-center justify-center rounded-md px-2 font-semibold ${p === page ? 'bg-forest-700 text-white' : 'border border-slate-200 hover:bg-slate-50'}`}>
                    {p}
                  </button>
                </span>
              ))}
            <button disabled={page === pages} onClick={() => setPage((p) => p + 1)} className="inline-flex size-7 items-center justify-center rounded-md border border-slate-200 hover:bg-slate-50 disabled:opacity-40">
              <Next className="size-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
