import type { ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { PaginationMeta } from '@/types'
import { Skeleton, EmptyState, ErrorState } from './States'

export interface Column<T> {
  key: string
  header: ReactNode
  cell: (row: T) => ReactNode
  className?: string
  headerClassName?: string
  align?: 'left' | 'right' | 'center'
  hideOnMobile?: boolean
  /** Server sort key; when set the header becomes a sort button. */
  sortKey?: string
}

export interface SortState {
  key: string
  dir: 'asc' | 'desc'
}

export function DataTable<T>({
  columns,
  rows,
  loading,
  error,
  onRetry,
  onRowClick,
  rowKey,
  empty,
  footer,
  className,
  dense,
  sort,
  onSort,
}: {
  columns: Column<T>[]
  rows: T[] | undefined
  loading?: boolean
  error?: unknown
  onRetry?: () => void
  onRowClick?: (row: T) => void
  rowKey: (row: T) => string | number
  empty?: ReactNode
  footer?: ReactNode
  className?: string
  dense?: boolean
  sort?: SortState | null
  onSort?: (s: SortState) => void
}) {
  const alignCls = (a?: string) => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left')

  if (error) return <ErrorState error={error} onRetry={onRetry} />

  return (
    <div className={cn('scrollbar-thin overflow-x-auto', className)}>
      <table className="w-full min-w-full text-sm">
        <thead>
          <tr className="border-b border-line bg-surface-2">
            {columns.map((c) => {
              const active = sort && c.sortKey && sort.key === c.sortKey
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={cn(
                    'h-10 px-4 text-xs font-semibold whitespace-nowrap text-muted first:pl-5 last:pr-5',
                    alignCls(c.align),
                    c.hideOnMobile && 'hidden md:table-cell',
                    c.headerClassName,
                  )}
                >
                  {c.sortKey && onSort ? (
                    <button
                      type="button"
                      onClick={() => onSort({ key: c.sortKey!, dir: active && sort!.dir === 'desc' ? 'asc' : 'desc' })}
                      className={cn('inline-flex items-center gap-1 rounded transition hover:text-ink', active && 'text-ink', c.align === 'right' && 'flex-row-reverse')}
                    >
                      {c.header}
                      {active ? sort!.dir === 'asc' ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" /> : <ArrowUpDown className="size-3.5 opacity-40" />}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {loading &&
            Array.from({ length: 6 }).map((_, i) => (
              <tr key={`s${i}`}>
                {columns.map((c) => (
                  <td key={c.key} className={cn('px-4 py-3 first:pl-5 last:pr-5', c.hideOnMobile && 'hidden md:table-cell')}>
                    <Skeleton className="h-4 w-full max-w-[140px]" />
                  </td>
                ))}
              </tr>
            ))}
          {!loading &&
            rows?.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn('transition-colors', onRowClick && 'cursor-pointer hover:bg-surface-2')}
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      'px-4 text-ink-2 first:pl-5 last:pr-5',
                      dense ? 'py-2' : 'py-3',
                      alignCls(c.align),
                      c.hideOnMobile && 'hidden md:table-cell',
                      c.className,
                    )}
                  >
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
        </tbody>
        {footer && !loading && rows && rows.length > 0 && <tfoot>{footer}</tfoot>}
      </table>
      {!loading && rows && rows.length === 0 && (empty ?? <EmptyState title="Nothing here yet" description="No records match the current filters." />)}
    </div>
  )
}

export function Pagination({ meta, onPage }: { meta?: Partial<PaginationMeta>; onPage: (page: number) => void }) {
  if (!meta || !meta.last_page || meta.last_page <= 1) {
    return meta?.total ? <div className="border-t border-line px-5 py-3 text-xs text-muted">{meta.total} result{meta.total === 1 ? '' : 's'}</div> : null
  }
  const page = meta.current_page ?? 1
  const last = meta.last_page
  const pages: (number | '…')[] = []
  for (let p = 1; p <= last; p++) {
    if (p === 1 || p === last || Math.abs(p - page) <= 1) pages.push(p)
    else if (pages[pages.length - 1] !== '…') pages.push('…')
  }
  const btn = 'inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm font-medium transition'
  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-line px-5 py-3 sm:flex-row">
      <p className="text-xs text-muted">
        Showing <span className="font-semibold text-ink-2">{meta.from}</span>–<span className="font-semibold text-ink-2">{meta.to}</span> of{' '}
        <span className="font-semibold text-ink-2">{meta.total}</span>
      </p>
      <nav className="flex items-center gap-1" aria-label="Pagination">
        <button className={cn(btn, 'text-muted hover:bg-surface-2 disabled:opacity-40')} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft className="size-4" />
        </button>
        {pages.map((p, i) =>
          p === '…' ? (
            <span key={`e${i}`} className="px-1 text-muted">
              …
            </span>
          ) : (
            <button
              key={p}
              onClick={() => onPage(p)}
              className={cn(btn, p === page ? 'bg-navy-800 text-white dark:bg-primary-600' : 'text-ink-2 hover:bg-surface-2')}
              aria-current={p === page ? 'page' : undefined}
            >
              {p}
            </button>
          ),
        )}
        <button className={cn(btn, 'text-muted hover:bg-surface-2 disabled:opacity-40')} disabled={page >= last} onClick={() => onPage(page + 1)} aria-label="Next page">
          <ChevronRight className="size-4" />
        </button>
      </nav>
    </div>
  )
}
