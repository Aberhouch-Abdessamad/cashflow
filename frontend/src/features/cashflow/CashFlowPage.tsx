import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Info, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { chartValue, formatMoney } from '@/lib/format'
import { isoDate, startOfMonth } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { Card, CardHeader, DataTable, ErrorState, PageLoader, SegmentedControl, Select, StatCard } from '@/components/ui'
import { Amount, ColorDot, DateRangeFilter, PageHeader } from '@/components/shared'
import { GroupedBarChart, TrendAreaChart } from '@/components/charts'
import type { CashFlow, Forecast } from '@/types'

export default function CashFlowPage() {
  const { company } = useAuth()
  const now = new Date()
  const [from, setFrom] = useState(isoDate(new Date(now.getFullYear(), now.getMonth() - 11, 1)))
  const [to, setTo] = useState(isoDate(now))
  const [interval, setInterval] = useState<'month' | 'week' | 'day'>('month')
  const [months, setMonths] = useState('3')
  const actual = useQuery({ queryKey: ['cash-flow', company?.id, from, to, interval], queryFn: () => api.get<CashFlow>('/cash-flow', { from, to, interval }) })
  const forecast = useQuery({ queryKey: ['cash-flow', 'forecast', company?.id, months], queryFn: () => api.get<Forecast>('/cash-flow/forecast', { months }) })
  const cur = company?.currency
  const a = actual.data
  const fc = forecast.data

  return (
    <>
      <PageHeader
        title="Cash flow"
        description="Actual movements from the ledger, plus a forecast from known commitments. Actuals and forecasts are never mixed."
        actions={<DateRangeFilter from={from} to={to} onChange={(f, t) => { setFrom(f || isoDate(startOfMonth())); setTo(t || isoDate()) }} />}
      />
      {actual.error ? (
        <Card><ErrorState error={actual.error} onRetry={() => void actual.refetch()} /></Card>
      ) : !a ? (
        <PageLoader />
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard label="Opening balance" value={formatMoney(a.opening_balance, cur)} />
            <StatCard label="Inflows" value={formatMoney(a.total_inflow, cur)} icon={<ArrowDownLeft className="size-5" />} tone="success" />
            <StatCard label="Outflows" value={formatMoney(a.total_outflow, cur)} icon={<ArrowUpRight className="size-5" />} tone="danger" />
            <StatCard label="Net change" value={<Amount value={a.net_change} currency={cur} colored signed />} />
            <StatCard label="Closing balance" value={formatMoney(a.closing_balance, cur)} icon={<Wallet className="size-5" />} tone="primary" />
          </div>
          <Card className="mb-6">
            <CardHeader title="Inflows vs outflows" description="Internal transfers excluded" action={<SegmentedControl value={interval} onChange={setInterval} options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />} />
            <div className="p-4">
              <GroupedBarChart currency={cur} data={a.series.map((s) => ({ label: s.label, inflow: chartValue(s.inflow), outflow: chartValue(s.outflow) }))} series={[{ key: 'inflow', name: 'Inflow', color: '#16A36A' }, { key: 'outflow', name: 'Outflow', color: '#DC4C4C' }]} />
            </div>
          </Card>
          <div className="mb-6 grid gap-6 lg:grid-cols-2">
            {(['inflow', 'outflow'] as const).map((dir) => (
              <Card key={dir}>
                <CardHeader title={dir === 'inflow' ? 'Inflows by category' : 'Outflows by category'} />
                <ul className="divide-y divide-line">
                  {a.by_category[dir].length ? a.by_category[dir].map((c) => (
                    <li key={c.name} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                      <ColorDot color={c.color} />
                      <span className="flex-1 text-ink-2">{c.name}</span>
                      <Amount value={c.total} currency={cur} className="font-semibold text-ink" />
                    </li>
                  )) : <li className="px-5 py-6 text-center text-sm text-muted">No data in this period.</li>}
                </ul>
              </Card>
            ))}
          </div>
          <Card className="mb-8">
            <CardHeader title="Period breakdown" />
            <DataTable
              dense
              rows={a.series}
              rowKey={(s) => s.period}
              columns={[
                { key: 'p', header: 'Period', cell: (s) => <span className="font-medium text-ink">{s.label}</span> },
                { key: 'o', header: 'Opening', align: 'right', cell: (s) => <Amount value={s.opening_balance} /> },
                { key: 'i', header: 'Inflow', align: 'right', cell: (s) => <Amount value={s.inflow} className="text-success-600" /> },
                { key: 'x', header: 'Outflow', align: 'right', cell: (s) => <Amount value={s.outflow} className="text-danger-600" /> },
                { key: 'n', header: 'Net', align: 'right', cell: (s) => <Amount value={s.net} colored signed /> },
                { key: 'c', header: 'Closing', align: 'right', cell: (s) => <Amount value={s.closing_balance} className="font-semibold text-ink" /> },
              ]}
            />
          </Card>
        </>
      )}

      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-ink">Forecast</h2>
          <p className="text-sm text-muted">Projected from open invoices, approved bills and recurring schedules.</p>
        </div>
        <Select containerClassName="w-40" value={months} onChange={(e) => setMonths(e.target.value)} options={[1, 3, 6, 12].map((m) => ({ value: String(m), label: `${m} month${m > 1 ? 's' : ''}` }))} />
      </div>
      {forecast.error ? (
        <Card><ErrorState error={forecast.error} /></Card>
      ) : !fc ? (
        <PageLoader />
      ) : (
        <>
          {fc.lowest_projected_balance.startsWith('-') && (
            <div className="mb-4 flex items-center gap-3 rounded-xl border border-danger-100 bg-danger-50 p-4 text-sm text-danger-700 dark:border-danger-700/30 dark:bg-danger-700/10 dark:text-danger-500">
              <AlertTriangle className="size-5" /> The projected balance drops to {formatMoney(fc.lowest_projected_balance, cur)}. Plan collections or reduce outflows.
            </div>
          )}
          <Card className="mb-6">
            <CardHeader title="Projected balance" description={`Starting from today's balance of ${formatMoney(fc.starting_balance, cur)}`} />
            <div className="p-4">
              <TrendAreaChart currency={cur} data={fc.series.map((s) => ({ label: s.label, balance: chartValue(s.projected_closing_balance) }))} series={[{ key: 'balance', name: 'Projected balance (forecast)', color: '#2563EB', dashed: true }]} />
            </div>
            <DataTable
              dense
              rows={fc.series}
              rowKey={(s) => s.period}
              columns={[
                { key: 'p', header: 'Month', cell: (s) => <span className="font-medium text-ink">{s.label}</span> },
                { key: 'r', header: 'Receivables', align: 'right', cell: (s) => <Amount value={s.expected_receivables} /> },
                { key: 'ri', header: 'Recurring in', align: 'right', hideOnMobile: true, cell: (s) => <Amount value={s.recurring_income} /> },
                { key: 'p2', header: 'Payables', align: 'right', cell: (s) => <Amount value={s.expected_payables} /> },
                { key: 'ro', header: 'Recurring out', align: 'right', hideOnMobile: true, cell: (s) => <Amount value={s.recurring_expenses} /> },
                { key: 'n', header: 'Net', align: 'right', cell: (s) => <Amount value={s.projected_net} colored signed /> },
                { key: 'c', header: 'Projected closing', align: 'right', cell: (s) => <Amount value={s.projected_closing_balance} className="font-semibold text-ink" /> },
              ]}
            />
          </Card>
          <Card className="p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Info className="size-4 text-primary-600" /> Forecast assumptions</p>
            <ul className="mt-2 list-disc space-y-1 pl-6 text-sm text-muted">{fc.assumptions.map((x) => <li key={x}>{x}</li>)}</ul>
          </Card>
        </>
      )}
    </>
  )
}
