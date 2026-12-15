import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { formatDate, formatMoney } from '@/lib/format'
import { useListParams } from '@/hooks/useListParams'
import { Card, DataTable, Pagination, Select, StatusBadge, Switch, Tabs } from '@/components/ui'
import { PageHeader, SearchInput, Toolbar } from '@/components/shared'
import type { Subscription } from '@/types'

interface PaymentRow { id: number; company: { id: string; name: string } | null; plan: string | null; amount: string; currency: string; method: string; reference: string | null; paid_at: string; period_start: string | null; period_end: string | null }

export default function AdminSubscriptionsPage() {
  const navigate = useNavigate()
  const [f, setF] = useListParams({ view: 'subscriptions', search: '', status: '', expiring: '' })
  const subs = useQuery({ queryKey: ['admin', 'subscriptions', f], queryFn: () => api.list<Subscription>('/admin/subscriptions', { ...f, view: undefined }), enabled: f.view === 'subscriptions', placeholderData: (p) => p })
  const payments = useQuery({ queryKey: ['admin', 'payments', f.page], queryFn: () => api.list<PaymentRow>('/admin/payments', { page: f.page }), enabled: f.view === 'payments' })
  return (
    <>
      <PageHeader title="Subscriptions" description="Company plans, statuses and recorded payments." />
      <Card>
        <Tabs className="px-5" value={f.view} onChange={(v) => setF({ view: v })} tabs={[{ value: 'subscriptions', label: 'Subscriptions' }, { value: 'payments', label: 'Payments' }]} />
        {f.view === 'subscriptions' ? (
          <>
            <Toolbar>
              <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search company" className="lg:w-72" />
              <Select containerClassName="lg:w-48" value={f.status} onChange={(e) => setF({ status: e.target.value })} placeholder="All statuses" options={['trialing', 'active', 'past_due', 'cancelled', 'expired'].map((s) => ({ value: s, label: s.replace('_', ' ') }))} />
              <div className="lg:ml-auto"><Switch checked={f.expiring === '1'} onChange={(v) => setF({ expiring: v ? '1' : '' })} label="Ending in 14 days" /></div>
            </Toolbar>
            <DataTable rows={subs.data?.data} loading={subs.isLoading} error={subs.error} rowKey={(s) => s.id} onRowClick={(s) => s.company && navigate(`/admin/companies/${s.company.uuid}`)} columns={[
              { key: 'c', header: 'Company', cell: (s) => <span className="font-semibold text-ink">{s.company?.name}</span> },
              { key: 'p', header: 'Plan', cell: (s) => s.plan?.name },
              { key: 's', header: 'Status', cell: (s) => <StatusBadge status={s.status} /> },
              { key: 'b', header: 'Billing', hideOnMobile: true, cell: (s) => `${formatMoney(s.amount, s.currency)} / ${s.billing_cycle}` },
              { key: 't', header: 'Trial ends', hideOnMobile: true, cell: (s) => formatDate(s.trial_ends_at) },
              { key: 'e', header: 'Period ends', align: 'right', cell: (s) => formatDate(s.ends_at) },
            ]} />
            <Pagination meta={subs.data?.meta} onPage={(p) => setF({ page: String(p) })} />
          </>
        ) : (
          <>
            <DataTable rows={payments.data?.data} loading={payments.isLoading} error={payments.error} rowKey={(p) => p.id} onRowClick={(p) => p.company && navigate(`/admin/companies/${p.company.id}`)} columns={[
              { key: 'd', header: 'Paid on', cell: (p) => formatDate(p.paid_at) },
              { key: 'c', header: 'Company', cell: (p) => <span className="font-semibold text-ink">{p.company?.name}</span> },
              { key: 'p', header: 'Plan', hideOnMobile: true, cell: (p) => p.plan },
              { key: 'm', header: 'Method', hideOnMobile: true, cell: (p) => p.method.replace('_', ' ') },
              { key: 'r', header: 'Period', hideOnMobile: true, cell: (p) => `${formatDate(p.period_start)} – ${formatDate(p.period_end)}` },
              { key: 'a', header: 'Amount', align: 'right', cell: (p) => <span className="font-semibold text-ink">{formatMoney(p.amount, p.currency)}</span> },
            ]} />
            <Pagination meta={payments.data?.meta} onPage={(p) => setF({ page: String(p) })} />
          </>
        )}
      </Card>
    </>
  )
}
