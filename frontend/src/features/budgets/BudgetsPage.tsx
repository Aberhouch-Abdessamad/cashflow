import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Lock, Plus, Target, TrendingUp } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDate, formatMoney } from '@/lib/format'
import { useAuth } from '@/context/AuthContext'
import { useListParams } from '@/hooks/useListParams'
import { Badge, Button, Card, EmptyState, ErrorState, Progress, Skeleton, StatCard, StatusBadge, Tabs } from '@/components/ui'
import { ColorDot, PageHeader } from '@/components/shared'
import type { Budget } from '@/types'
import { BudgetFormModal } from './BudgetFormModal'

export default function BudgetsPage() {
  const { company, can } = useAuth()
  const [f, setF] = useListParams({ status: 'current', period_type: '' })
  const [creating, setCreating] = useState(false)
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    if (params.get('new') && can('budgets.manage')) {
      setCreating(true)
      const next = new URLSearchParams(params)
      next.delete('new')
      setParams(next, { replace: true })
    }
  }, [params, setParams, can])
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['budgets', company?.id, f],
    queryFn: () => api.list<Budget, { counts: { on_track: number; warning: number; exceeded: number } }>('/budgets', f),
  })
  const cur = company?.currency

  return (
    <>
      <PageHeader title="Budgets" description="Plan spending by period, category and department — with alerts before you overspend." actions={can('budgets.manage') && <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>New budget</Button>} />
      {data && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <StatCard label="On track" value={data.meta.counts.on_track} icon={<CheckCircle2 />} tone="success" hint="Under the alert threshold" />
          <StatCard label="Near the limit" value={data.meta.counts.warning} icon={<AlertTriangle />} tone="warning" hint="Past the alert threshold" />
          <StatCard label="Over budget" value={data.meta.counts.exceeded} icon={<TrendingUp />} tone="danger" hint="Spending above the budget" />
        </div>
      )}
      <Tabs className="mb-6" value={f.status} onChange={(v) => setF({ status: v })} tabs={[{ value: 'current', label: 'Current' }, { value: 'upcoming', label: 'Upcoming' }, { value: 'past', label: 'Past' }, { value: '', label: 'All' }]} />
      {error ? (
        <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>
      ) : isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-52 rounded-xl" />)}</div>
      ) : !data?.data.length ? (
        <Card><EmptyState icon={<Target className="size-6" />} title="No budgets in this view" description="Create a budget to track spending against a limit." action={can('budgets.manage') ? <Button size="sm" onClick={() => setCreating(true)}>New budget</Button> : undefined} /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.data.map((b) => {
            const pct = Number(b.utilization_percent)
            return (
              <Link key={b.id} to={`/app/budgets/${b.id}`} className="group rounded-xl border border-line bg-surface p-5 shadow-card transition hover:-translate-y-0.5 hover:shadow-pop">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{b.name}</p>
                    <p className="text-xs text-muted">{formatDate(b.start_date)} – {formatDate(b.end_date)}</p>
                  </div>
                  <StatusBadge status={b.status} />
                </div>
                <div className="mt-5 flex items-baseline justify-between">
                  <p className="text-xl font-bold text-ink tabular">{formatMoney(b.spent, cur)}</p>
                  <p className="text-sm text-muted">of {formatMoney(b.amount, cur)}</p>
                </div>
                <Progress value={pct} className="mt-2" />
                <div className="mt-2 flex justify-between text-xs text-muted">
                  <span>{pct.toFixed(1)}% used</span>
                  <span className={b.remaining.startsWith('-') ? 'font-semibold text-danger-600' : ''}>{b.remaining.startsWith('-') ? `${formatMoney(b.remaining.slice(1), cur)} over` : `${formatMoney(b.remaining, cur)} left`}</span>
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-3">
                  <Badge>{b.period_type}</Badge>
                  {b.category && <Badge tone="neutral"><ColorDot color={b.category.color} className="size-2" />{b.category.name}</Badge>}
                  {b.department && <Badge tone="neutral">{b.department.name}</Badge>}
                  {b.hard_limit && <Badge tone="danger"><Lock className="size-3" />Hard limit</Badge>}
                </div>
              </Link>
            )
          })}
        </div>
      )}
      <BudgetFormModal open={creating} onClose={() => setCreating(false)} />
    </>
  )
}
