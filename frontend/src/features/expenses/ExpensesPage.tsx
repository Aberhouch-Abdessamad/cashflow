import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CalendarClock, CheckCircle2, Clock, Paperclip, Plus, Receipt } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDate, formatMoney } from '@/lib/format'
import { useAuth } from '@/context/AuthContext'
import { useListParams } from '@/hooks/useListParams'
import { useSupplierOptions } from '@/hooks/useLookups'
import { ButtonLink, Card, DataTable, EmptyState, Pagination, Select, StatCard, StatusBadge, Switch, Tabs } from '@/components/ui'
import { Amount, ColorDot, DateRangeFilter, PageHeader, SearchInput, Toolbar } from '@/components/shared'
import type { Expense } from '@/types'

type Meta = { by_status: Record<string, { count: number; total: string }> }

export default function ExpensesPage() {
  const { company, can } = useAuth()
  const navigate = useNavigate()
  const seeAll = can(['expenses.view_all', 'expenses.approve', 'expenses.process'])
  const [f, setF] = useListParams({ search: '', status: '', supplier_id: '', date_from: '', date_to: '', mine: '' })
  const { data: suppliers } = useSupplierOptions()
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['expenses', company?.id, f], queryFn: () => api.list<Expense, Meta>('/expenses', f), placeholderData: (p) => p })

  const by = data?.meta.by_status ?? {}
  const tabs = [
    { value: '', label: 'All', count: Object.values(by).reduce((a, b) => a + b.count, 0) },
    { value: 'pending', label: 'Pending approval', count: by.pending?.count ?? 0 },
    { value: 'approved', label: 'Approved · to pay', count: by.approved?.count ?? 0 },
    { value: 'paid', label: 'Paid', count: by.paid?.count ?? 0 },
    { value: 'rejected', label: 'Rejected', count: by.rejected?.count ?? 0 },
    { value: 'cancelled', label: 'Cancelled', count: by.cancelled?.count ?? 0 },
  ]

  return (
    <>
      <PageHeader
        title="Expenses"
        description={seeAll ? 'Expense requests from your team: approve, reject and pay.' : 'Submit expenses and follow their approval.'}
        actions={can('expenses.submit') && <ButtonLink to="/app/expenses/new" icon={<Plus className="size-4" />}>Submit expense</ButtonLink>}
      />
      {seeAll && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <StatCard label="Awaiting approval" value={formatMoney(by.pending?.total, company?.currency)} icon={<Clock />} tone="warning" hint={`${by.pending?.count ?? 0} requests`} />
          <StatCard label="Approved, not yet paid" value={formatMoney(by.approved?.total, company?.currency)} icon={<CalendarClock />} tone="primary" hint={`${by.approved?.count ?? 0} expenses owed`} />
          <StatCard label="Paid" value={formatMoney(by.paid?.total, company?.currency)} icon={<CheckCircle2 />} tone="success" hint={`${by.paid?.count ?? 0} expenses`} />
        </div>
      )}
      <Card>
        <Tabs className="px-5" value={f.status} onChange={(v) => setF({ status: v })} tabs={data ? tabs : tabs.map((t) => ({ ...t, count: undefined }))} />
        <Toolbar>
          <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search reference, title, supplier invoice" className="lg:w-80" />
          <Select containerClassName="lg:w-56" value={f.supplier_id} onChange={(e) => setF({ supplier_id: e.target.value })} placeholder="All suppliers" options={(suppliers ?? []).map((s) => ({ value: String(s.id), label: s.name }))} />
          <DateRangeFilter from={f.date_from} to={f.date_to} onChange={(a, b) => setF({ date_from: a, date_to: b })} />
          {seeAll && <div className="lg:ml-auto"><Switch checked={f.mine === '1'} onChange={(v) => setF({ mine: v ? '1' : '' })} label="Only mine" /></div>}
        </Toolbar>
        <DataTable
          rows={data?.data}
          loading={isLoading}
          error={error}
          onRetry={() => void refetch()}
          rowKey={(e) => e.id}
          onRowClick={(e) => navigate(`/app/expenses/${e.id}`)}
          empty={<EmptyState icon={<Receipt className="size-6" />} title="No expenses here" description="Submitted expense requests will appear in this list." action={can('expenses.submit') ? <ButtonLink to="/app/expenses/new" size="sm">Submit expense</ButtonLink> : undefined} />}
          columns={[
            { key: 'ref', header: 'Expense', cell: (e) => <div className="min-w-0 max-w-xs"><p className="truncate font-semibold text-ink">{e.title}</p><p className="flex items-center gap-1.5 text-xs text-muted">{e.reference}{!!e.attachments_count && <Paperclip className="size-3" />}</p></div> },
            { key: 'requester', header: 'Requested by', hideOnMobile: true, cell: (e) => e.requester?.name },
            { key: 'supplier', header: 'Supplier', hideOnMobile: true, cell: (e) => e.supplier?.name ?? '—' },
            { key: 'category', header: 'Category', hideOnMobile: true, cell: (e) => (e.category ? <span className="inline-flex items-center gap-2"><ColorDot color={e.category.color} />{e.category.name}</span> : '—') },
            { key: 'date', header: 'Date', hideOnMobile: true, cell: (e) => formatDate(e.expense_date) },
            { key: 'status', header: 'Status', cell: (e) => <StatusBadge status={e.status} /> },
            { key: 'amount', header: 'Amount', align: 'right', cell: (e) => <Amount value={e.amount} currency={e.currency} className="font-semibold text-ink" /> },
          ]}
        />
        <Pagination meta={data?.meta} onPage={(p) => setF({ page: String(p) })} />
      </Card>
    </>
  )
}
