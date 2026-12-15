import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, ChevronDown, ChevronRight, Download, FileText, Paperclip, Search, Trash2, UploadCloud, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatBytes, formatMoney, sign } from '@/lib/format'
import { api } from '@/lib/api'
import type { Attachment, Money as MoneyT } from '@/types'
import { useToast } from '@/context/ToastContext'

export function Logo({ className, light, compact }: { className?: string; light?: boolean; compact?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary-600 shadow-md shadow-primary-600/30">
        <svg viewBox="0 0 32 32" className="size-5" fill="none" aria-hidden>
          <path d="M9 21.5c3.2-1 5-3.6 6.4-6.4 1.3-2.6 3.1-4.9 7.6-5.6" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
          <circle cx="23" cy="9.5" r="2.2" fill="#fff" />
        </svg>
      </span>
      {!compact && <span className={cn('text-lg font-extrabold tracking-tight', light ? 'text-white' : 'text-ink')}>FLOWCASH</span>}
    </span>
  )
}

export function PageHeader({
  title,
  description,
  actions,
  breadcrumbs,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  breadcrumbs?: { label: string; to?: string }[]
  className?: string
}) {
  return (
    <div className={cn('mb-6', className)}>
      {breadcrumbs && (
        <nav className="mb-2 flex items-center gap-1 text-xs font-medium text-muted" aria-label="Breadcrumb">
          {breadcrumbs.map((b, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="size-3" />}
              {b.to ? (
                <Link to={b.to} className="hover:text-primary-600">
                  {b.label}
                </Link>
              ) : (
                <span className="text-ink-2">{b.label}</span>
              )}
            </span>
          ))}
        </nav>
      )}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="truncate text-[1.625rem] leading-tight font-bold tracking-tight text-ink">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  )
}

/** Renders a money string. `colored` tints positive/negative; `signed` shows +/−. */
export function Amount({
  value,
  currency,
  colored,
  signed,
  className,
  direction,
}: {
  value: MoneyT | null | undefined
  currency?: string
  colored?: boolean
  signed?: boolean
  className?: string
  direction?: 'in' | 'out'
}) {
  let display = value ?? '0'
  let s = sign(display)
  if (direction) {
    s = direction === 'in' ? 1 : -1
    display = direction === 'out' ? `-${String(display).replace('-', '')}` : String(display)
  }
  return (
    <span
      className={cn(
        'tabular whitespace-nowrap',
        colored && s > 0 && 'text-success-600',
        colored && s < 0 && 'text-danger-600',
        className,
      )}
    >
      {formatMoney(display, currency, { sign: signed || !!direction })}
    </span>
  )
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  const [local, setLocal] = useState(value)
  const first = useRef(true)
  useEffect(() => setLocal(value), [value])
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const t = setTimeout(() => local !== value && onChange(local), 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [local])
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
      <input
        value={local}
        onChange={(e) => setLocal(e.target.value)}
        placeholder={placeholder}
        className="h-10 w-full rounded-lg border border-line bg-surface pr-8 pl-9 text-sm text-ink placeholder:text-muted/70 focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 focus:outline-none"
      />
      {local && (
        <button onClick={() => { setLocal(''); onChange('') }} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted hover:text-ink" aria-label="Clear search">
          <X className="size-4" />
        </button>
      )}
    </div>
  )
}

export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:flex-wrap lg:items-center', className)}>{children}</div>
}

export function FileDropzone({
  files,
  onChange,
  accept = '.pdf,.jpg,.jpeg,.png,.webp,.heic',
  max = 5,
  label = 'Attach receipts or documents',
}: {
  files: File[]
  onChange: (files: File[]) => void
  accept?: string
  max?: number
  label?: string
}) {
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const add = (list: FileList | null) => {
    if (!list) return
    const next = [...files, ...Array.from(list)].slice(0, max)
    onChange(next)
  }
  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          add(e.dataTransfer.files)
        }}
        onClick={() => input.current?.click()}
        className={cn(
          'flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition',
          drag ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-900/20' : 'border-line hover:border-primary-300 hover:bg-surface-2',
        )}
      >
        <UploadCloud className="mb-2 size-6 text-primary-600" />
        <p className="text-sm font-medium text-ink">{label}</p>
        <p className="mt-0.5 text-xs text-muted">Drag & drop or click · PDF, JPG, PNG · max 10 MB · up to {max} files</p>
        <input ref={input} type="file" multiple accept={accept} className="hidden" onChange={(e) => { add(e.target.files); e.target.value = '' }} />
      </div>
      {files.length > 0 && (
        <ul className="mt-3 space-y-2">
          {files.map((f, i) => (
            <li key={i} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm">
              <FileText className="size-4 text-muted" />
              <span className="min-w-0 flex-1 truncate text-ink">{f.name}</span>
              <span className="text-xs text-muted">{formatBytes(f.size)}</span>
              <button type="button" onClick={() => onChange(files.filter((_, j) => j !== i))} className="text-muted hover:text-danger-600" aria-label="Remove file">
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function AttachmentList({ attachments, onDeleted, canDelete }: { attachments: Attachment[]; onDeleted?: () => void; canDelete?: boolean }) {
  const toast = useToast()
  if (!attachments.length) return <p className="text-sm text-muted">No attachments.</p>
  return (
    <ul className="space-y-2">
      {attachments.map((a) => (
        <li key={a.id} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2.5 text-sm">
          <div className="flex size-8 items-center justify-center rounded-md bg-surface-2">
            <Paperclip className="size-4 text-muted" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-ink">{a.name}</p>
            <p className="text-xs text-muted">{formatBytes(a.size)}{a.uploaded_by ? ` · ${a.uploaded_by}` : ''}</p>
          </div>
          <button
            onClick={() => api.download(`/attachments/${a.id}/download`, undefined, a.name).catch((e) => toast.error(e))}
            className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-primary-600"
            aria-label={`Download ${a.name}`}
          >
            <Download className="size-4" />
          </button>
          {canDelete && (
            <button
              onClick={async () => {
                try {
                  await api.del(`/attachments/${a.id}`)
                  toast.success('Attachment deleted')
                  onDeleted?.()
                } catch (e) {
                  toast.error(e)
                }
              }}
              className="rounded-md p-1.5 text-muted hover:bg-danger-50 hover:text-danger-600"
              aria-label={`Delete ${a.name}`}
            >
              <Trash2 className="size-4" />
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

export function ColorDot({ color, className }: { color?: string | null; className?: string }) {
  return <span className={cn('inline-block size-2.5 shrink-0 rounded-full', className)} style={{ backgroundColor: color ?? '#94A3B8' }} />
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Common reporting periods, computed from today. */
export function datePresets(today = new Date()) {
  const y = today.getFullYear()
  const m = today.getMonth()
  const q = Math.floor(m / 3) * 3
  return [
    { id: 'this_month', label: 'This month', from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) },
    { id: 'last_month', label: 'Last month', from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) },
    { id: 'this_quarter', label: 'This quarter', from: iso(new Date(y, q, 1)), to: iso(new Date(y, q + 3, 0)) },
    { id: 'last_90', label: 'Last 90 days', from: iso(new Date(y, m, today.getDate() - 89)), to: iso(today) },
    { id: 'this_year', label: 'This year', from: iso(new Date(y, 0, 1)), to: iso(new Date(y, 11, 31)) },
    { id: 'last_year', label: 'Last year', from: iso(new Date(y - 1, 0, 1)), to: iso(new Date(y - 1, 11, 31)) },
  ]
}

export function DateRangeFilter({ from, to, onChange, presets = true }: { from: string; to: string; onChange: (from: string, to: string) => void; presets?: boolean }) {
  const cls = 'h-10 min-w-0 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 focus:outline-none'
  const list = datePresets()
  const matched = list.find((p) => p.from === from && p.to === to)?.id
  const [custom, setCustom] = useState(false)
  const current = custom || (!matched && (from || to)) ? 'custom' : (matched ?? '')
  const showDates = !presets || current === 'custom'
  return (
    <div className="flex flex-wrap items-center gap-2">
      {presets && (
        <div className="relative">
          <CalendarDays className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <select
            aria-label="Date range"
            value={current}
            onChange={(e) => {
              const v = e.target.value
              setCustom(v === 'custom')
              const p = list.find((x) => x.id === v)
              if (p) onChange(p.from, p.to)
              else if (v === '') onChange('', '')
            }}
            className={cn(cls, 'appearance-none pr-8 pl-9 font-medium')}
          >
            <option value="">All dates</option>
            {list.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
            <option value="custom">Custom range…</option>
          </select>
          <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted" />
        </div>
      )}
      {showDates && (
        <div className="flex items-center gap-1.5">
          <input type="date" value={from} onChange={(e) => onChange(e.target.value, to)} className={cls} aria-label="From date" />
          <span className="text-muted">–</span>
          <input type="date" value={to} onChange={(e) => onChange(from, e.target.value)} className={cls} aria-label="To date" />
        </div>
      )}
    </div>
  )
}
