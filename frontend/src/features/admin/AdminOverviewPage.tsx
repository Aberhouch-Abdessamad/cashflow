import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Building2, CreditCard, DollarSign, LifeBuoy, Users } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/lib/api'
import { chartValue, formatMoney, timeAgo } from '@/lib/format'
import { Badge, ButtonLink, Card, CardHeader, ErrorState, PageLoader, SegmentedControl, StatCard, StatusBadge } from '@/components/ui'
import { PageHeader } from '@/components/shared'
import { GroupedBarChart, TrendAreaChart } from '@/components/charts'
import type { AuditLog } from '@/types'

interface Overview {
  stats: { companies: number; active_companies: number; suspended_companies: number; users: number; new_companies_30d: number; trialing: number; paying: number; mrr: string; revenue_30d: string; open_tickets: number; transactions_30d: number }
  signups: { label: string; count: number }[]
  recent_companies: { id: string; name: string; status: string; owner: string | null; plan: string | null; subscription_status: string | null; created_at: string }[]
  recent_activity: AuditLog[]
}

interface Revenue {
  series: { label: string; revenue: string }[]
}

export default function AdminOverviewPage() {
  const [months, setMonths] = useState<'6' | '12'>('6')
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['admin', 'overview'], queryFn: () => api.get<Overview>('/admin/overview') })
  const revenue = useQuery({ queryKey: ['admin', 'revenue', months], queryFn: () => api.get<Revenue>('/admin/revenue', { months }), placeholderData: (p) => p })
  if (isLoading) return <PageLoader />
  if (error || !data) return <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>
  const s = data.stats
  return (
    <>
      <PageHeader
        title="Platform overview"
        description="Health of FLOWCASH across every company."
        actions={<SegmentedControl value={months} onChange={setMonths} options={[{ value: '6', label: 'Last 6 months' }, { value: '12', label: 'Last 12 months' }]} />}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total companies" value={s.companies.toLocaleString()} icon={<Building2 />} tone="primary" hint={`+${s.new_companies_30d} in the last 30 days`} trend={data.signups.map((x) => x.count)} />
        <StatCard label="Active subscriptions" value={(s.paying + s.trialing).toLocaleString()} icon={<CreditCard />} tone="success" hint={`${s.paying} paying, ${s.trialing} on trial`} />
        <StatCard label="Monthly recurring revenue" value={formatMoney(s.mrr, 'USD')} icon={<DollarSign />} tone="success" hint={`${formatMoney(s.revenue_30d, 'USD')} collected in 30 days`} trend={revenue.data?.series.map((x) => chartValue(x.revenue))} />
        <StatCard label="Platform users" value={s.users.toLocaleString()} icon={<Users />} hint={`${s.transactions_30d.toLocaleString()} transactions in 30 days`} />
      </div>
      {s.open_tickets > 0 && (
        <Link to="/admin/support" className="mb-6 flex items-center gap-3 rounded-xl border border-warning-500/30 bg-warning-50 px-5 py-3 text-sm text-warning-700 transition hover:bg-warning-100 dark:bg-warning-700/15 dark:text-warning-500">
          <LifeBuoy className="size-4" />
          <span className="flex-1 font-medium">{s.open_tickets} open support {s.open_tickets === 1 ? 'ticket needs' : 'tickets need'} a reply</span>
          <ArrowRight className="size-4" />
        </Link>
      )}
      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Subscription growth" description="New companies per month" />
          <div className="p-4"><GroupedBarChart height={260} data={data.signups} series={[{ key: 'count', name: 'New companies', color: '#2563EB' }]} /></div>
        </Card>
        <Card>
          <CardHeader title="Revenue" description={`Subscription payments, last ${months} months`} action={<ButtonLink to="/admin/revenue" size="sm" variant="ghost" iconRight={<ArrowRight className="size-3.5" />}>Details</ButtonLink>} />
          <div className="p-4">
            {revenue.data ? (
              <TrendAreaChart height={260} currency="USD" data={revenue.data.series.map((x) => ({ label: x.label, revenue: chartValue(x.revenue) }))} series={[{ key: 'revenue', name: 'Revenue', color: '#16A36A' }]} />
            ) : revenue.error ? (
              <ErrorState error={revenue.error} onRetry={() => void revenue.refetch()} />
            ) : (
              <div className="h-[260px]" />
            )}
          </div>
        </Card>
      </div>
      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader title="Recent registrations" action={<ButtonLink to="/admin/companies" size="sm" variant="ghost">View all</ButtonLink>} />
          <ul className="divide-y divide-line">
            {data.recent_companies.map((c) => (
              <li key={c.id}>
                <Link to={`/admin/companies/${c.id}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-surface-2">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-navy-800 text-xs font-bold text-white dark:bg-primary-600">{c.name[0]}</span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-ink">{c.name}</p><p className="truncate text-xs text-muted">{c.owner ?? '—'} · {timeAgo(c.created_at)}</p></div>
                  <div className="text-right"><p className="text-xs font-medium text-ink-2">{c.plan ?? 'No plan'}</p>{c.subscription_status && <StatusBadge status={c.subscription_status} />}</div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      <Card className="xl:col-span-3">
        <CardHeader title="Recent platform activity" action={<ButtonLink to="/admin/activity" size="sm" variant="ghost">Audit log</ButtonLink>} />
        <ul className="divide-y divide-line">
          {data.recent_activity.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-sm">
              <Badge tone={l.event.startsWith('admin') ? 'navy' : 'neutral'}>{l.event}</Badge>
              <span className="min-w-0 flex-1 truncate text-muted">{l.description ?? ''} {l.company && `· ${l.company.name}`}</span>
              <span className="text-xs text-muted">{l.user?.name ?? 'System'} · {timeAgo(l.created_at)}</span>
            </li>
          ))}
        </ul>
      </Card>
      </div>
    </>
  )
}
