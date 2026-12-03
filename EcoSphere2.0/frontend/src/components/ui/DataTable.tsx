import React, { useState, useMemo, useCallback } from 'react';
import { ChevronUp, ChevronDown, ChevronsUpDown } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';

export interface ColumnDef<T> {
  key: keyof T | string;
  header: string;
  /** Optional unit label (e.g. "µg/m³") shown in header */
  unit?: string;
  sortable?: boolean;
  width?: string;
  align?: 'left' | 'right' | 'center';
  render?: (value: unknown, row: T, index: number) => React.ReactNode;
}

interface DataTableProps<T extends Record<string, unknown>> {
  columns: ColumnDef<T>[];
  data: T[];
  loading?: boolean;
  /** Specific empty state message — should be feature-specific, not generic */
  emptyMessage?: string;
  emptyDescription?: string;
  maxHeight?: string;
  /** Show row count in footer */
  showRowCount?: boolean;
  rowKey?: (row: T, index: number) => string;
  onRowClick?: (row: T) => void;
  caption?: string;
}

type SortDir = 'asc' | 'desc' | null;

interface SortState {
  key: string;
  dir: SortDir;
}

export function DataTable<T extends Record<string, unknown>>({
  columns,
  data,
  loading = false,
  emptyMessage = 'No data available',
  emptyDescription,
  maxHeight = '520px',
  showRowCount = true,
  rowKey,
  onRowClick,
  caption,
}: DataTableProps<T>) {
  const [sort, setSort] = useState<SortState>({ key: '', dir: null });

  const handleSort = useCallback((key: string, sortable?: boolean) => {
    if (!sortable) return;
    setSort((prev) => {
      if (prev.key === key) {
        const next: SortDir = prev.dir === 'asc' ? 'desc' : prev.dir === 'desc' ? null : 'asc';
        return { key, dir: next };
      }
      return { key, dir: 'asc' };
    });
  }, []);

  const sortedData = useMemo(() => {
    if (!sort.key || !sort.dir) return data;
    return [...data].sort((a, b) => {
      const av = a[sort.key as keyof T];
      const bv = b[sort.key as keyof T];
      const cmp = av < bv ? -1 : av > bv ? 1 : 0;
      return sort.dir === 'asc' ? cmp : -cmp;
    });
  }, [data, sort]);

  return (
    <div className="flex flex-col h-full">
      {caption && (
        <p className="text-xs text-[var(--color-text-subtle)] mb-2">{caption}</p>
      )}

      <div
        className="data-table-container border border-[var(--color-border)] rounded-[var(--radius-lg)] overflow-auto"
        style={{ maxHeight }}
      >
        <table className="data-table w-full border-collapse">
          <thead>
            <tr>
              {columns.map((col) => (
                <th
                  key={String(col.key)}
                  style={{ width: col.width }}
                  className={cn(
                    col.sortable && 'cursor-pointer select-none hover:text-[var(--color-text)]',
                    col.align === 'right' && 'text-right',
                    col.align === 'center' && 'text-center',
                  )}
                  onClick={() => handleSort(String(col.key), col.sortable)}
                  aria-sort={
                    sort.key === String(col.key)
                      ? sort.dir === 'asc'
                        ? 'ascending'
                        : sort.dir === 'desc'
                          ? 'descending'
                          : 'none'
                      : 'none'
                  }
                >
                  <span className="inline-flex items-center gap-1">
                    {col.header}
                    {col.unit && (
                      <span className="font-mono text-2xs font-normal normal-case tracking-normal text-[var(--color-text-subtle)]">
                        ({col.unit})
                      </span>
                    )}
                    {col.sortable && (
                      <SortIcon
                        dir={sort.key === String(col.key) ? sort.dir : null}
                      />
                    )}
                  </span>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <TableSkeleton rows={8} cols={columns.length} />
            ) : sortedData.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="py-16 text-center"
                >
                  <EmptyState message={emptyMessage} description={emptyDescription} />
                </td>
              </tr>
            ) : (
              <AnimatePresence initial={false}>
                {sortedData.map((row, i) => (
                  <motion.tr
                    key={rowKey ? rowKey(row, i) : i}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.15, delay: Math.min(i * 0.01, 0.3) }}
                    className={cn(onRowClick && 'cursor-pointer')}
                    onClick={() => onRowClick?.(row)}
                  >
                    {columns.map((col) => {
                      const val = row[col.key as keyof T];
                      return (
                        <td
                          key={String(col.key)}
                          className={cn(
                            col.align === 'right' && 'text-right',
                            col.align === 'center' && 'text-center',
                          )}
                        >
                          {col.render ? col.render(val, row, i) : String(val ?? '—')}
                        </td>
                      );
                    })}
                  </motion.tr>
                ))}
              </AnimatePresence>
            )}
          </tbody>
        </table>
      </div>

      {showRowCount && !loading && (
        <div className="mt-2 flex items-center justify-between px-1">
          <p className="text-xs text-[var(--color-text-subtle)]">
            {sortedData.length.toLocaleString()} row{sortedData.length !== 1 ? 's' : ''}
            {sort.dir && ` · sorted by ${sort.key} ${sort.dir}`}
          </p>
        </div>
      )}
    </div>
  );
}

function SortIcon({ dir }: { dir: SortDir }) {
  if (!dir) return <ChevronsUpDown size={12} className="text-[var(--color-text-subtle)]" />;
  if (dir === 'asc') return <ChevronUp size={12} className="text-[var(--color-accent)]" />;
  return <ChevronDown size={12} className="text-[var(--color-accent)]" />;
}

function EmptyState({
  message,
  description,
}: {
  message: string;
  description?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="w-10 h-10 rounded-full bg-[var(--color-bg-subtle)] flex items-center justify-center">
        <span className="text-[var(--color-text-subtle)] text-xl">∅</span>
      </div>
      <p className="text-sm font-medium text-[var(--color-text-muted)]">{message}</p>
      {description && (
        <p className="text-xs text-[var(--color-text-subtle)] max-w-xs">{description}</p>
      )}
    </div>
  );
}

function TableSkeleton({ rows, cols }: { rows: number; cols: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <tr key={i}>
          {Array.from({ length: cols }).map((_, j) => (
            <td key={j} className="py-2 px-3">
              <div
                className="skeleton h-3 rounded"
                style={{ width: `${60 + Math.random() * 30}%` }}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
