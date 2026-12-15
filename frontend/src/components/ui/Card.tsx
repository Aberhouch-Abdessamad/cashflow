import { useId, type HTMLAttributes, type ReactNode } from 'react'
import { TrendingDown, TrendingUp } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('min-w-0 rounded-xl border border-line bg-surface shadow-card', className)} {...props} />
}

export function CardHeader({
  title,
  description,
  action,
  className,
  icon,
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
  icon?: ReactNode
}) {
  return (
    <div className={cn('flex min-h-14 items-center justify-between gap-4 border-b border-line px-5 py-3', className)}>
      <div className="flex min-w-0 items-center gap-3">
        {icon && <div className="flex size-8 shrink-0 items-center justify-center rounded-lg [&>svg]:size-4 bg-primary-50 text-primary-600 dark:bg-primary-900/30 dark:text-primary-300">{icon}</div>}
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-ink">{title}</h3>
          {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
        </div>
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  )
}

export function CardBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5', className)} {...props} />
}

/** Tiny trend line drawn in SVG; no axes, for summary cards and table cells. */
export function Sparkline({ values, tone = 'primary', className, height = 36 }: { values: number[]; tone?: 'primary' | 'success' | 'danger' | 'muted'; className?: string; height?: number }) {
  const id = useId()
  if (values.length < 2) return null
  const w = 100
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, height - 3 - ((v - min) / span) * (height - 6)] as const)
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join(' ')
  const color = { primary: '#2563EB', success: '#16A36A', danger: '#DC4C4C', muted: '#94A3B8' }[tone]
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className={cn('h-9 w-full overflow-visible', className)} style={{ height }} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.18" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w} ${height} L0 ${height}Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.75" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

export function StatCard({
  label,
  value,
  icon,
  change,
  changeLabel = 'vs last month',
  tone = 'default',
  hint,
  invertChange,
  trend,
  className,
}: {
  label: string
  value: ReactNode
  icon?: ReactNode
  change?: string | null
  changeLabel?: string
  tone?: 'default' | 'success' | 'danger' | 'primary' | 'warning'
  hint?: ReactNode
  invertChange?: boolean
  /** Recent values, oldest first, drawn as a sparkline. */
  trend?: number[]
  className?: string
}) {
  const toneCls = {
    default: 'bg-surface-2 text-ink-2',
    primary: 'bg-primary-50 text-primary-600 dark:bg-primary-900/30 dark:text-primary-300',
    success: 'bg-success-50 text-success-600 dark:bg-success-700/20 dark:text-success-500',
    danger: 'bg-danger-50 text-danger-600 dark:bg-danger-700/20 dark:text-danger-500',
    warning: 'bg-warning-50 text-warning-600 dark:bg-warning-700/20 dark:text-warning-500',
  }[tone]

  const numeric = change != null && change !== '' && !Number.isNaN(Number(change)) ? Number(change) : null
  const up = numeric !== null && numeric > 0
  const good = numeric === null ? null : invertChange ? numeric <= 0 : numeric >= 0
  const sparkTone = good === null ? 'primary' : good ? 'success' : 'danger'

  return (
    <Card className={cn('flex flex-col p-5', className)}>
      <div className="flex items-center gap-2.5">
        {icon && <div className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg [&>svg]:size-4', toneCls)}>{icon}</div>}
        <p className="min-w-0 flex-1 truncate text-sm font-medium text-muted">{label}</p>
      </div>
      <div className="mt-4 min-w-0 truncate text-[1.625rem] leading-none font-bold tracking-tight text-ink num">{value}</div>
      {(numeric !== null || hint || trend) && (
        <div className="mt-3 flex items-center gap-2 text-xs">
          {numeric !== null && (
            <span
              className={cn(
                'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-semibold num',
                good ? 'bg-success-50 text-success-700 dark:bg-success-700/20 dark:text-success-500' : 'bg-danger-50 text-danger-700 dark:bg-danger-700/20 dark:text-danger-500',
              )}
            >
              {up ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
              {Math.abs(numeric).toFixed(1)}%
            </span>
          )}
          <span className="min-w-0 flex-1 truncate text-muted">{numeric !== null ? changeLabel : hint}</span>
          {trend && trend.length > 1 && <Sparkline values={trend} tone={sparkTone} height={24} className="h-6 w-20 shrink-0" />}
        </div>
      )}
    </Card>
  )
}
