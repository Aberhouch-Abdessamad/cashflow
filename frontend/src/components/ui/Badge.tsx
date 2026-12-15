import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { titleCase } from '@/lib/format'

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'danger' | 'warning' | 'navy'

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-navy-100 text-navy-600 dark:bg-navy-800 dark:text-navy-200',
  primary: 'bg-primary-50 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300',
  success: 'bg-success-50 text-success-700 dark:bg-success-700/20 dark:text-success-500',
  danger: 'bg-danger-50 text-danger-700 dark:bg-danger-700/20 dark:text-danger-500',
  warning: 'bg-warning-50 text-warning-700 dark:bg-warning-700/20 dark:text-warning-500',
  navy: 'bg-navy-800 text-white dark:bg-navy-200 dark:text-navy-900',
}

const dots: Record<BadgeTone, string> = {
  neutral: 'bg-navy-400',
  primary: 'bg-primary-500',
  success: 'bg-success-500',
  danger: 'bg-danger-500',
  warning: 'bg-warning-500',
  navy: 'bg-white',
}

export function Badge({ tone = 'neutral', children, dot, className }: { tone?: BadgeTone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap', tones[tone], className)}>
      {dot && <span className={cn('size-1.5 rounded-full', dots[tone])} />}
      {children}
    </span>
  )
}

const STATUS_TONES: Record<string, BadgeTone> = {
  // invoices
  draft: 'neutral',
  sent: 'primary',
  partially_paid: 'warning',
  paid: 'success',
  overdue: 'danger',
  void: 'neutral',
  // expenses
  pending: 'warning',
  approved: 'primary',
  rejected: 'danger',
  cancelled: 'neutral',
  // transactions
  posted: 'success',
  reversed: 'neutral',
  completed: 'success',
  // budgets
  on_track: 'success',
  warning: 'warning',
  exceeded: 'danger',
  // recurring
  active: 'success',
  paused: 'warning',
  // reconciliation
  balanced: 'success',
  adjusted: 'primary',
  discrepancy: 'danger',
  // subscriptions
  trialing: 'primary',
  past_due: 'warning',
  expired: 'danger',
  suspended: 'danger',
  disabled: 'neutral',
  // support
  open: 'primary',
  in_progress: 'warning',
  waiting: 'neutral',
  resolved: 'success',
  closed: 'neutral',
  success: 'success',
  failed: 'danger',
  // priority
  low: 'neutral',
  normal: 'primary',
  high: 'warning',
  urgent: 'danger',
}

const LABELS: Record<string, string> = { on_track: 'On track', partially_paid: 'Partially paid', past_due: 'Past due', in_progress: 'In progress' }

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge tone={STATUS_TONES[status] ?? 'neutral'} dot className={className}>
      {LABELS[status] ?? titleCase(status)}
    </Badge>
  )
}
