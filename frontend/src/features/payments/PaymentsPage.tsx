import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowDownLeft, ArrowUpRight, Clock, CreditCard } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDate, formatMoney } from '@/lib/format'
import { useAuth } from '@/context/AuthContext'
import { useListParams } from '@/hooks/useListParams'
import { Card, DataTable, EmptyState, Pagination, StatCard, Tabs, type Column } from '@/components/ui'
import { Amount, ColorDot, DateRangeFilter, PageHeader, SearchInput, Toolbar } from '@/components/shared'
import type { Expense, Transaction } from '@/types'

type ExpenseMeta = { by_status: Record<string, { count: number; total: string }> }
type View = 'to_pay' | 'paid' | 'received'

/**
 * One place for money moving in and out: approved expenses waiting to be paid,
 * expenses already paid, and income received. Reads the existing expense and
 * transaction endpoints; paying happens on the expense itself.
 */
export default function PaymentsPage() {
  const { company, can } = useAuth()
  const navigate = useNavigate()
  const canExpenses = can(['expenses.view_all', 'expenses.process', 'expenses.approve'])
  const canIncome = can('transactions.view')
  const [f, setF] = useListParams({ view: canExpenses ? 'to_pay' : 'received', search: '', date_from: '', date_to: '' })
  const view = f.view as View
  const cur = company?.currency

  const expenseStatus = view === 'paid' ? 'paid' : 'approved'
  const expenses = useQuery({
    queryKey: ['payments', 'expenses', company?.id, expenseStatus, f.search, f.date_from, f.date_to, f.page],
    queryFn: () => api.list<Expense, ExpenseMeta>('/expenses', { status: expenseStatus, search: f.search, date_from: f.date_from, date_to: f.date_to, page: f.page, per_page: 20 }),
    enabled: canExpenses && view !== 'received',
    placeholderData: (p) => p,
  })
  const income = useQuery({
    queryKey: ['payments', 'income', company?.id, f.search, f.date_from, f.date_to, f.page],
    queryFn: () => api.list<Transaction, { summary: { income: string } }>('/transactions', { type: 'income', search: f.search, date_from: f.date_from, date_to: f.date_to, page: f.page, per_page: 20 }),
    enabled: canIncome && view === 'received',
    placeholderData: (p) => p,
  })
  // Totals for the summary cards come from the same endpoints, unfiltered by view.
  const totals = useQuery({
    queryKey: ['payments', 'totals', company?.id],
    queryFn: () => api.list<Expense, ExpenseMeta>('/expenses', { per_page: 1 }),
    enabled: canExpenses,
  })
  const by = totals.data?.meta.by_status ?? {}

  const expenseCols: Column<Expense>[] = [
    { key: 'date', header: view === 'paid' ? 'Expense date' : 'Due', cell: (e) => <span className="whitespace-nowrap">{formatDate(view === 'paid' ? e.expense_date : (e.due_date ?? e.expense_date))}</span> },
    {
      key: 'title',
      header: 'Expense',
      cell: (e) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-ink">{e.title}</p>
          <p className="text-xs text-muted">{e.reference}{e.requester ? ` · ${e.requester.name}` : ''}</p>
        </div>
      ),
    },
    { key: 'supplier', header: 'Payee', hideOnMobile: true, cell: (e) => e.supplier?.name ?? <span className="text-muted">—</span> },
    { key: 'category', header: 'Category', hideOnMobile: true, cell: (e) => (e.category ? <span className="inline-flex items-center gap-2"><ColorDot color={e.category.color} />{e.category.name}</span> : <span className="text-muted">—</span>) },
    { key: 'amount', header: 'Amount', align: 'right', cell: (e) => <Amount value={e.amount} currency={e.currency} className="font-semibold text-ink" /> },
  ]

  const incomeCols: Column<Transaction>[] = [
    { key: 'date', header: 'Date', cell: (t) => <span className="whitespace-nowrap">{formatDate(t.date)}</span> },
    {
      key: 'desc',
      header: 'Payment',
      cell: (t) => (
        <div className="min-w-0">
          <p className={`truncate font-medium text-ink ${t.status === 'reversed' ? 'line-through opacity-60' : ''}`}>{t.description || t.category?.name || t.reference}</p>
          <p className="text-xs text-muted">{t.reference}</p>
        </div>
      ),
    },
    { key: 'from', header: 'From', hideOnMobile: true, cell: (t) => t.customer?.name ?? <span className="text-muted">—</span> },
    { key: 'account', header: 'Into account', hideOnMobile: true, cell: (t) => t.account?.name },
    { key: 'amount', header: 'Amount', align: 'right', cell: (t) => <Amount value={t.amount} direction="in" currency={t.account?.currency} colored className="font-semibold" /> },
  ]

  const tabs = [
    canExpenses && { value: 'to_pay', label: 'To pay', count: by.approved?.count },
    canExpenses && { value: 'paid', label: 'Paid out', count: by.paid?.count },
    canIncome && { value: 'received', label: 'Received' },
  ].filter(Boolean) as { value: View; label: string; count?: number }[]

  const active = view === 'received' ? income : expenses

  return (
    <>
      <PageHeader title="Payments" description="Money waiting to go out, money paid, and money received." />

      {canExpenses && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <StatCard label="Approved, waiting to be paid" value={formatMoney(by.approved?.total, cur)} icon={<Clock />} tone="warning" hint={`${by.approved?.count ?? 0} expenses`} />
          <StatCard label="Paid out" value={formatMoney(by.paid?.total, cur)} icon={<ArrowUpRight />} tone="primary" hint={`${by.paid?.count ?? 0} expenses`} />
          <StatCard label="Awaiting approval" value={formatMoney(by.pending?.total, cur)} icon={<ArrowDownLeft />} hint={`${by.pending?.count ?? 0} requests, not yet payable`} />
        </div>
      )}

      <Card>
        <Tabs className="px-5" value={view} onChange={(v) => setF({ view: v })} tabs={tabs} />
        <Toolbar>
          <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder={view === 'received' ? 'Search reference or description' : 'Search reference, title, supplier invoice'} className="lg:w-80" />
          <DateRangeFilter from={f.date_from} to={f.date_to} onChange={(a, b) => setF({ date_from: a, date_to: b })} />
        </Toolbar>
        {view === 'received' ? (
          <DataTable
            rows={income.data?.data}
            loading={income.isLoading}
            error={income.error}
            onRetry={() => void income.refetch()}
            rowKey={(t) => t.id}
            columns={incomeCols}
            onRowClick={(t) => navigate(`/app/transactions/${t.id}`)}
            empty={<EmptyState icon={<CreditCard className="size-6" />} title="No payments received" description="Income you record, including invoice payments, appears here." />}
          />
        ) : (
          <DataTable
            rows={expenses.data?.data}
            loading={expenses.isLoading}
            error={expenses.error}
            onRetry={() => void expenses.refetch()}
            rowKey={(e) => e.id}
            columns={expenseCols}
            onRowClick={(e) => navigate(`/app/expenses/${e.id}`)}
            empty={
              <EmptyState
                icon={<CreditCard className="size-6" />}
                title={view === 'paid' ? 'Nothing paid yet' : 'Nothing to pay'}
                description={view === 'paid' ? 'Expenses you pay will be listed here.' : 'Approved expenses waiting for payment will appear here. Open one to pay it from an account.'}
              />
            }
          />
        )}
        <Pagination meta={active.data?.meta} onPage={(p) => setF({ page: String(p) })} />
      </Card>
    </>
  )
}
