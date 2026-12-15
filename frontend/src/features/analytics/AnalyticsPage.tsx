import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Percent, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { chartValue, formatMoney } from '@/lib/format'
import { useAuth } from '@/context/AuthContext'
import { Card, CardHeader, ErrorState, PageLoader, Progress, SegmentedControl, StatCard } from '@/components/ui'
import { Amount, ColorDot, PageHeader } from '@/components/shared'
import { DonutChart, GroupedBarChart, SimpleLineChart } from '@/components/charts'
import type { BudgetSummary, Money } from '@/types'

interface Analytics {
  currency: string
  totals: { income: Money; expenses: Money; net_profit: Money; profit_margin: string; avg_monthly_income: Money; avg_monthly_expenses: Money }
  monthly: { label: string; income: Money; expenses: Money; net: Money }[]
  income_by_category: { name: string; color: string | null; total: Money }[]
  expense_by_category: { name: string; color: string | null; total: Money }[]
  budget_utilization: (BudgetSummary & { name: string; amount: Money })[]
  top_customers: { name: string; total: Money }[]
}

export default function AnalyticsPage() {
  const { company } = useAuth()
  const [months, setMonths] = useState<'6' | '12' | '24'>('12')
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['analytics', company?.id, months], queryFn: () => api.get<Analytics>('/analytics', { months }) })

  if (isLoading) return <PageLoader />
  if (error || !data) return <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>
  const cur = data.currency
  const mixCard = (title: string, rows: Analytics['income_by_category']) => (
    <Card>
      <CardHeader title={title} />
      <div className="p-5">
        {rows.length ? (
          <>
            <DonutChart currency={cur} data={rows.map((r) => ({ name: r.name, value: chartValue(r.total), color: r.color }))} height={200} />
            <ul className="mt-4 space-y-2">
              {rows.slice(0, 6).map((r) => <li key={r.name} className="flex items-center gap-2 text-sm"><ColorDot color={r.color} /><span className="flex-1 truncate text-ink-2">{r.name}</span><Amount value={r.total} currency={cur} className="font-semibold text-ink" /></li>)}
            </ul>
          </>
        ) : <p className="py-10 text-center text-sm text-muted">No data yet.</p>}
      </div>
    </Card>
  )

  return (
    <>
      <PageHeader title="Analytics" description="Revenue trends, expense distribution, profitability and budget utilization." actions={<SegmentedControl value={months} onChange={setMonths} options={[{ value: '6', label: '6M' }, { value: '12', label: '12M' }, { value: '24', label: '24M' }]} />} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Revenue" value={formatMoney(data.totals.income, cur)} icon={<TrendingUp className="size-5" />} tone="success" hint={`avg ${formatMoney(data.totals.avg_monthly_income, cur)} / month`} />
        <StatCard label="Expenses" value={formatMoney(data.totals.expenses, cur)} icon={<TrendingDown className="size-5" />} tone="danger" hint={`avg ${formatMoney(data.totals.avg_monthly_expenses, cur)} / month`} />
        <StatCard label="Net profit" value={<Amount value={data.totals.net_profit} currency={cur} colored />} icon={<Wallet className="size-5" />} tone="primary" />
        <StatCard label="Profit margin" value={`${Number(data.totals.profit_margin).toFixed(1)}%`} icon={<Percent className="size-5" />} />
      </div>
      <div className="mb-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Monthly financial performance" />
          <div className="p-4">
            <GroupedBarChart currency={cur} data={data.monthly.map((m) => ({ label: m.label.replace(/ \d{4}$/, ''), income: chartValue(m.income), expenses: chartValue(m.expenses) }))} series={[{ key: 'income', name: 'Revenue', color: '#2563EB' }, { key: 'expenses', name: 'Expenses', color: '#94A3B8' }]} />
          </div>
        </Card>
        {mixCard('Expense distribution', data.expense_by_category)}
      </div>
      <div className="mb-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Net profit trend" />
          <div className="p-4">
            <SimpleLineChart currency={cur} data={data.monthly.map((m) => ({ label: m.label.replace(/ \d{4}$/, ''), net: chartValue(m.net) }))} series={[{ key: 'net', name: 'Net profit', color: '#16A36A' }]} />
          </div>
        </Card>
        {mixCard('Revenue by category', data.income_by_category)}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Budget utilization" description="Active budgets" />
          <div className="space-y-4 p-5">
            {data.budget_utilization.length ? data.budget_utilization.map((b) => (
              <div key={b.name}>
                <div className="flex justify-between text-sm"><span className="font-medium text-ink">{b.name}</span><span className="text-muted tabular">{formatMoney(b.spent, cur)} / {formatMoney(b.amount, cur)}</span></div>
                <Progress value={Number(b.utilization_percent)} className="mt-1.5" />
              </div>
            )) : <p className="py-6 text-center text-sm text-muted">No active budgets.</p>}
          </div>
        </Card>
        <Card>
          <CardHeader title="Top customers" description="By revenue received" />
          <ul className="divide-y divide-line">
            {data.top_customers.length ? data.top_customers.map((c, i) => (
              <li key={c.name} className="flex items-center gap-3 px-5 py-3 text-sm">
                <span className="flex size-6 items-center justify-center rounded-full bg-surface-2 text-xs font-bold text-muted">{i + 1}</span>
                <span className="flex-1 font-medium text-ink">{c.name}</span>
                <Amount value={c.total} currency={cur} className="font-semibold text-ink" />
              </li>
            )) : <li className="px-5 py-8 text-center text-sm text-muted">No customer revenue yet.</li>}
          </ul>
        </Card>
      </div>
    </>
  )
}
