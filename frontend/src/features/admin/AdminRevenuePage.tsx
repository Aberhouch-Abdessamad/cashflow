import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { chartValue, formatDate, formatMoney } from '@/lib/format'
import { Card, CardHeader, DataTable, ErrorState, PageLoader, SegmentedControl, StatCard, StatusBadge } from '@/components/ui'
import { PageHeader } from '@/components/shared'
import { DonutChart, TrendAreaChart } from '@/components/charts'

interface Revenue {
  mrr: string
  arr: string
  total_revenue: string
  series: { period: string; label: string; revenue: string; payments: number }[]
  by_plan: { plan: string; companies: number; paying: number; mrr: string }[]
  status_breakdown: Record<string, number>
  churned_90d: number
  recent_payments: { id: number; company: string | null; plan: string | null; amount: string; currency: string; paid_at: string; method: string; reference: string | null }[]
}

export default function AdminRevenuePage() {
  const [months, setMonths] = useState<'6' | '12' | '24'>('12')
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['admin', 'revenue', months], queryFn: () => api.get<Revenue>('/admin/revenue', { months }) })
  if (isLoading) return <PageLoader />
  if (error || !data) return <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>
  return (
    <>
      <PageHeader title="Platform revenue" description="Subscription revenue recorded by the platform team." actions={<SegmentedControl value={months} onChange={setMonths} options={[{ value: '6', label: '6M' }, { value: '12', label: '12M' }, { value: '24', label: '24M' }]} />} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="MRR" value={formatMoney(data.mrr, 'USD')} tone="success" />
        <StatCard label="ARR (run-rate)" value={formatMoney(data.arr, 'USD')} tone="primary" />
        <StatCard label={`Collected (${months} months)`} value={formatMoney(data.total_revenue, 'USD')} />
        <StatCard label="Churned (90 days)" value={data.churned_90d} tone={data.churned_90d ? 'danger' : 'default'} />
      </div>
      <div className="mb-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Revenue collected" />
          <div className="p-4"><TrendAreaChart currency="USD" data={data.series.map((s) => ({ label: s.label, revenue: chartValue(s.revenue) }))} series={[{ key: 'revenue', name: 'Revenue', color: '#16A36A' }]} /></div>
        </Card>
        <Card>
          <CardHeader title="Subscription status" />
          <div className="p-4">
            <DonutChart data={Object.entries(data.status_breakdown).map(([k, v]) => ({ name: k, value: Number(v) }))} />
            <ul className="mt-3 space-y-1.5">{Object.entries(data.status_breakdown).map(([k, v]) => <li key={k} className="flex justify-between text-sm"><StatusBadge status={k} /><span className="font-semibold text-ink">{v}</span></li>)}</ul>
          </div>
        </Card>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="By plan" />
          <DataTable rows={data.by_plan} rowKey={(p) => p.plan} columns={[
            { key: 'plan', header: 'Plan', cell: (p) => <span className="font-semibold text-ink">{p.plan}</span> },
            { key: 'c', header: 'Companies', align: 'center', cell: (p) => p.companies },
            { key: 'p', header: 'Paying', align: 'center', cell: (p) => p.paying },
            { key: 'm', header: 'MRR', align: 'right', cell: (p) => formatMoney(p.mrr, 'USD') },
          ]} />
        </Card>
        <Card>
          <CardHeader title="Recent payments" />
          <DataTable dense rows={data.recent_payments} rowKey={(p) => p.id} columns={[
            { key: 'd', header: 'Date', cell: (p) => formatDate(p.paid_at) },
            { key: 'c', header: 'Company', cell: (p) => p.company },
            { key: 'p', header: 'Plan', hideOnMobile: true, cell: (p) => p.plan },
            { key: 'a', header: 'Amount', align: 'right', cell: (p) => <span className="font-semibold text-ink">{formatMoney(p.amount, p.currency)}</span> },
          ]} />
        </Card>
      </div>
    </>
  )
}
