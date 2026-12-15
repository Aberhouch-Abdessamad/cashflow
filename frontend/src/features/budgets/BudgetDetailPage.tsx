import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import { chartValue, formatDate, formatDateTime, formatMoney } from '@/lib/format'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Button, Card, CardHeader, ConfirmDialog, DataTable, ErrorState, PageLoader, Progress, StatCard, StatusBadge } from '@/components/ui'
import { Amount, PageHeader } from '@/components/shared'
import { TrendAreaChart } from '@/components/charts'
import type { Budget } from '@/types'
import { BudgetFormModal } from './BudgetFormModal'

export default function BudgetDetailPage() {
  const { id } = useParams()
  const { company, can } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const qc = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const { data: b, isLoading, error, refetch } = useQuery({ queryKey: ['budget', id], queryFn: () => api.get<Budget>(`/budgets/${id}`) })
  const remove = useMutation({
    mutationFn: () => api.del(`/budgets/${id}`),
    onSuccess: () => {
      toast.success('Budget deleted')
      void qc.invalidateQueries({ queryKey: ['budgets'] })
      navigate('/app/budgets')
    },
    onError: (e) => toast.error(e),
  })

  if (isLoading) return <PageLoader />
  if (error || !b) return <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>
  const cur = company?.currency

  // Cumulative spend for the chart (display-only numbers)
  let running = 0
  const series = (b.daily_spend ?? []).map((d) => {
    running += chartValue(d.total)
    return { label: formatDate(d.date).replace(/, \d{4}$/, ''), spent: Number(running.toFixed(2)), limit: chartValue(b.amount) }
  })

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Budgets', to: '/app/budgets' }, { label: b.name }]}
        title={<span className="flex items-center gap-3">{b.name} <StatusBadge status={b.status} /></span>}
        description={`${formatDate(b.start_date)} – ${formatDate(b.end_date)} · ${b.category?.name ?? 'All categories'} · ${b.department?.name ?? 'All departments'}${b.hard_limit ? ' · hard limit' : ''}`}
        actions={can('budgets.manage') && (<><Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Edit</Button><Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setDeleting(true)}>Delete</Button></>)}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Budget" value={formatMoney(b.amount, cur)} tone="primary" />
        <StatCard label="Spent (actual)" value={formatMoney(b.spent, cur)} tone={b.status === 'exceeded' ? 'danger' : b.status === 'warning' ? 'warning' : 'success'} hint={`${Number(b.utilization_percent).toFixed(1)}% utilized`} />
        <StatCard label="Remaining" value={<Amount value={b.remaining} currency={cur} colored={b.remaining.startsWith('-')} />} />
        <StatCard label="Projected at period end" value={formatMoney(b.forecast_spend, cur)} hint={`Forecast · day ${b.days_elapsed} of ${b.days_total}`} />
      </div>
      <Card className="mb-6 p-5">
        <div className="mb-2 flex justify-between text-sm"><span className="font-medium text-ink">Utilization</span><span className="text-muted">Alert at {b.alert_threshold}%</span></div>
        <Progress value={Number(b.utilization_percent)} />
      </Card>
      {series.length > 0 && (
        <Card className="mb-6">
          <CardHeader title="Cumulative spend" description="Actual posted expenses vs. budget" />
          <div className="p-4">
            <TrendAreaChart data={series} currency={cur} series={[{ key: 'spent', name: 'Spent', color: '#2563EB' }, { key: 'limit', name: 'Budget', color: '#DC4C4C', dashed: true }]} />
          </div>
        </Card>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Expenses counted" description="Most recent 50" />
          <DataTable
            rows={b.transactions}
            rowKey={(t) => t.id}
            onRowClick={(t) => navigate(`/app/transactions/${t.id}`)}
            columns={[
              { key: 'date', header: 'Date', cell: (t) => formatDate(t.date) },
              { key: 'desc', header: 'Description', cell: (t) => t.description ?? t.reference },
              { key: 'account', header: 'Account', hideOnMobile: true, cell: (t) => t.account?.name },
              { key: 'amount', header: 'Amount', align: 'right', cell: (t) => <Amount value={t.amount} currency={t.account?.currency} className="font-semibold text-ink" /> },
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="Alerts" />
          <ul className="divide-y divide-line">
            {b.alerts?.length ? b.alerts.map((a, i) => (
              <li key={i} className="px-5 py-3 text-sm">
                <StatusBadge status={a.level === 'exceeded' ? 'exceeded' : 'warning'} />
                <p className="mt-1 text-ink">{Number(a.utilization_percent).toFixed(1)}% · {formatMoney(a.spent, cur)}</p>
                <p className="text-xs text-muted">{formatDateTime(a.created_at)}</p>
              </li>
            )) : <li className="px-5 py-8 text-center text-sm text-muted">No alerts triggered.</li>}
          </ul>
        </Card>
      </div>
      <BudgetFormModal open={editing} onClose={() => setEditing(false)} budget={b} />
      <ConfirmDialog open={deleting} onClose={() => setDeleting(false)} onConfirm={() => remove.mutate()} loading={remove.isPending} title="Delete budget?" description="Spending data is unaffected — only the budget definition is removed." confirmLabel="Delete" />
    </>
  )
}
