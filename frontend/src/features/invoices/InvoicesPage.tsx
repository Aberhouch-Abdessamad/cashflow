import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Clock, FileText, Plus } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDate, formatMoney } from '@/lib/format'
import { useAuth } from '@/context/AuthContext'
import { useListParams } from '@/hooks/useListParams'
import { useCustomerOptions } from '@/hooks/useLookups'
import { ButtonLink, Card, DataTable, EmptyState, Pagination, Select, StatCard, StatusBadge, Tabs } from '@/components/ui'
import { Amount, DateRangeFilter, PageHeader, SearchInput, Toolbar } from '@/components/shared'
import type { Invoice } from '@/types'

type Meta = { stats: { invoiced: string; paid: string; outstanding: string; overdue: string }; status_counts: Record<string, number> }

const TABS = [
  { value: '', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'sent,partially_paid,overdue', label: 'Open' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'paid', label: 'Paid' },
  { value: 'void', label: 'Void' },
]

export default function InvoicesPage() {
  const { company, can } = useAuth()
  const navigate = useNavigate()
  const [f, setF] = useListParams({ search: '', status: '', customer_id: '', date_from: '', date_to: '', sort: 'issue_date', dir: 'desc' })
  const { data: customers } = useCustomerOptions()
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['invoices', company?.id, f], queryFn: () => api.list<Invoice, Meta>('/invoices', f), placeholderData: (p) => p })

  const counts = data?.meta.status_counts ?? {}
  const count = (v: string) => (v === '' ? Object.values(counts).reduce((a, b) => a + Number(b), 0) : v.split(',').reduce((a, s) => a + Number(counts[s] ?? 0), 0))
  const st = data?.meta.stats
  const cur = company?.currency

  return (
    <>
      <PageHeader title="Invoices" description="Bill customers, track payments and chase overdue balances." actions={can('invoices.manage') && <ButtonLink to="/app/invoices/new" icon={<Plus className="size-4" />}>New invoice</ButtonLink>} />
      {st && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Invoiced" value={formatMoney(st.invoiced, cur)} icon={<FileText />} />
          <StatCard label="Collected" value={formatMoney(st.paid, cur)} icon={<CheckCircle2 />} tone="success" hint={Number(st.invoiced) > 0 ? `${Math.round((Number(st.paid) / Number(st.invoiced)) * 100)}% of invoiced` : undefined} />
          <StatCard label="Outstanding" value={formatMoney(st.outstanding, cur)} icon={<Clock />} tone="primary" />
          <StatCard label="Overdue" value={<span className={Number(st.overdue) > 0 ? 'text-danger-600' : ''}>{formatMoney(st.overdue, cur)}</span>} icon={<AlertTriangle />} tone="danger" />
        </div>
      )}
      <Card>
        <Tabs className="px-5" value={f.status} onChange={(v) => setF({ status: v })} tabs={TABS.map((t) => ({ ...t, count: data ? count(t.value) : undefined }))} />
        <Toolbar>
          <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search number, reference or customer" className="lg:w-80" />
          <Select containerClassName="lg:w-56" value={f.customer_id} onChange={(e) => setF({ customer_id: e.target.value })} placeholder="All customers" options={(customers ?? []).map((c) => ({ value: String(c.id), label: c.name }))} />
          <div className="lg:ml-auto"><DateRangeFilter from={f.date_from} to={f.date_to} onChange={(a, b) => setF({ date_from: a, date_to: b })} /></div>
        </Toolbar>
        <DataTable
          rows={data?.data}
          loading={isLoading}
          error={error}
          onRetry={() => void refetch()}
          rowKey={(i) => i.id}
          onRowClick={(i) => navigate(`/app/invoices/${i.id}`)}
          sort={{ key: f.sort, dir: f.dir as 'asc' | 'desc' }}
          onSort={(x) => setF({ sort: x.key, dir: x.dir })}
          empty={<EmptyState icon={<FileText className="size-6" />} title="No invoices found" description="Create an invoice to bill a customer." action={can('invoices.manage') ? <ButtonLink to="/app/invoices/new" size="sm">New invoice</ButtonLink> : undefined} />}
          columns={[
            { key: 'number', header: 'Invoice', sortKey: 'number', cell: (i) => <div><p className="font-semibold text-ink">{i.number}</p>{i.reference && <p className="text-xs text-muted">{i.reference}</p>}</div> },
            { key: 'customer', header: 'Customer', cell: (i) => <span className="font-medium text-ink-2">{i.customer?.name}</span> },
            { key: 'issue', header: 'Issued', sortKey: 'issue_date', hideOnMobile: true, cell: (i) => formatDate(i.issue_date) },
            { key: 'due', header: 'Due', sortKey: 'due_date', hideOnMobile: true, cell: (i) => <span className={i.days_overdue > 0 ? 'font-medium text-danger-600' : ''}>{formatDate(i.due_date)}{i.days_overdue > 0 && <span className="block text-xs">{i.days_overdue} days late</span>}</span> },
            { key: 'status', header: 'Status', cell: (i) => <StatusBadge status={i.status} /> },
            { key: 'total', header: 'Total', sortKey: 'total', align: 'right', hideOnMobile: true, cell: (i) => <Amount value={i.total} currency={i.currency} /> },
            { key: 'balance', header: 'Balance due', sortKey: 'balance_due', align: 'right', cell: (i) => <Amount value={i.balance_due} currency={i.currency} className="font-semibold text-ink" /> },
          ]}
        />
        <Pagination meta={data?.meta} onPage={(p) => setF({ page: String(p) })} />
      </Card>
    </>
  )
}
