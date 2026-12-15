import type { ReactNode } from 'react'
import { AlertCircle, Inbox, Loader2, RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './Button'
import { ApiError } from '@/lib/api'

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-5 animate-spin text-primary-600', className)} />
}

export function PageLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-sm text-muted">
      <Spinner className="size-6" />
      {label}
    </div>
  )
}

export function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas">
      <div className="flex flex-col items-center gap-4">
        <div className="flex size-12 animate-pulse items-center justify-center rounded-xl bg-primary-600 shadow-lg shadow-primary-600/30">
          <svg viewBox="0 0 32 32" className="size-7" fill="none">
            <path d="M9 21.5c3.2-1 5-3.6 6.4-6.4 1.3-2.6 3.1-4.9 7.6-5.6" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
            <circle cx="23" cy="9.5" r="2.2" fill="#fff" />
          </svg>
        </div>
        <Spinner />
      </div>
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-navy-100/70 dark:bg-navy-800/60', className)} />
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-primary-50 text-primary-600 dark:bg-primary-900/30 dark:text-primary-300">
        {icon ?? <Inbox className="size-6" />}
      </div>
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function ErrorState({ error, onRetry, className }: { error?: unknown; onRetry?: () => void; className?: string }) {
  const message = error instanceof ApiError || error instanceof Error ? error.message : 'Something went wrong while loading this data.'
  const forbidden = error instanceof ApiError && error.status === 403
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-danger-50 text-danger-600 dark:bg-danger-700/20">
        <AlertCircle className="size-6" />
      </div>
      <h3 className="text-base font-semibold text-ink">{forbidden ? 'Access restricted' : 'Could not load data'}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted">{message}</p>
      {onRetry && !forbidden && (
        <Button variant="secondary" size="sm" className="mt-5" icon={<RefreshCw className="size-4" />} onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}
