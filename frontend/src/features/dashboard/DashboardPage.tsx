import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarClock, ClipboardCheck, FileText, Landmark, Plus, Receipt, Repeat, Scale, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { chartValue, formatDate, formatMoney } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { Badge, ButtonLink, Card, CardHeader, EmptyState, ErrorState, Progress, SegmentedControl, Skeleton, StatCard, StatusBadge } from '@/components/ui'
import { Amount, ColorDot } from '@/components/shared'
import { DonutChart, GroupedBarChart, SimpleLineChart } from '@/components/charts'
import type { Expense, Money, RecurringTransaction, Transaction } from '@/types'

interface Dashboard {
  currency: string
  kpis?: {
    total_balance: Money
    month_income: Money
    month_expenses: Money
    month_net: Money
    income_change_percent: string | null
    expenses_change_percent: string | null
    net_change_percent: string | null
  }
  accounts?: { id: number; name: string; type: string; currency: string; current_balance: Money; color: string | null }[]
  monthly?: { label: string; income: Money; expenses: Money; net: Money }[]
  cash_flow?: { label: string; inflow: Money; outflow: Money; closing_balance: Money }[]
  expense_distribution?: { name: string; color: string | null; total: Money }[]
  receivables?: { outstanding: Money; overdue: Money; overdue_count: number; open_count: number }
  upcoming_invoices?: { id: number; number: string; customer: string | null; due_date: string; balance_due: Money; status: string; currency: string }[]
  expenses?: { pending_count: number; pending_total: Money; approved_unpaid_count: number; approved_unpaid_total: Money }
  my_expenses?: Record<string, number>
  budgets?: { id: number; name: string; amount: Money; category: string | null; spent: Money; utilization_percent: string; status: string }[]
  recent_transactions?: Transaction[]
}

interface Analytics {
  monthly: { label: string; income: Money; expenses: Money; net: Money }[]
}

type Period = '6' | '12'

const short = (label: string) => label.replace(/ \d{4}$/, '')

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export default function DashboardPage() {
  const { user, company, can } = useAuth()
  const [period, setPeriod] = useState<Period>('6')
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard', company?.id],
    queryFn: () => api.get<Dashboard>('/dashboard'),
  })
  const reports = can('reports.view')
  const analytics = useQuery({
    queryKey: ['analytics', company?.id, period],
    queryFn: () => api.get<Analytics>('/analytics', { months: period }),
    enabled: reports && period !== '6',
    placeholderData: (p) => p,
  })
  const cur = data?.currency ?? company?.currency
  const monthly = (period === '6' ? data?.monthly : analytics.data?.monthly) ?? data?.monthly
  const last6 = data?.monthly ?? []

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-muted">{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
          <h1 className="mt-1 text-[1.625rem] leading-tight font-bold tracking-tight text-ink">
            {greeting()}, {user?.name.split(' ')[0]}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {reports && (
            <SegmentedControl
              value={period}
              onChange={setPeriod}
              options={[
                { value: '6', label: 'Last 6 months' },
                { value: '12', label: 'Last 12 months' },
              ]}
            />
          )}
          {can('expenses.submit') && (
            <ButtonLink to="/app/expenses/new" variant="secondary" icon={<Receipt className="size-4" />}>
              Submit expense
            </ButtonLink>
          )}
          {can('invoices.manage') && (
            <ButtonLink to="/app/invoices/new" icon={<Plus className="size-4" />}>
              New invoice
            </ButtonLink>
          )}
        </div>
      </div>

      {error ? (
        <Card>
          <ErrorState error={error} onRetry={() => void refetch()} />
        </Card>
      ) : (
        <>
          {/* Summary */}
          {(isLoading || data?.kpis) && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {isLoading || !data?.kpis ? (
                [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[148px] rounded-xl" />)
              ) : (
                <>
                  <StatCard
                    label="Total revenue"
                    value={formatMoney(data.kpis.month_income, cur)}
                    icon={<ArrowDownLeft />}
                    tone="success"
                    change={data.kpis.income_change_percent}
                    trend={last6.map((m) => chartValue(m.income))}
                  />
                  <StatCard
                    label="Total expenses"
                    value={formatMoney(data.kpis.month_expenses, cur)}
                    icon={<ArrowUpRight />}
                    tone="danger"
                    change={data.kpis.expenses_change_percent}
                    invertChange
                    trend={last6.map((m) => chartValue(m.expenses))}
                  />
                  <StatCard
                    label="Net profit"
                    value={<Amount value={data.kpis.month_net} currency={cur} colored />}
                    icon={<Scale />}
                    tone="primary"
                    change={data.kpis.net_change_percent}
                    trend={last6.map((m) => chartValue(m.net))}
                  />
                  <StatCard
                    label="Available balance"
                    value={formatMoney(data.kpis.total_balance, cur)}
                    icon={<Wallet />}
                    hint={`Across ${data.accounts?.filter((a) => a.currency === cur).length ?? 0} ${cur} accounts`}
                    trend={data.cash_flow?.map((c) => chartValue(c.closing_balance))}
                  />
                </>
              )}
            </div>
          )}

          {/* Needs attention */}
          {data && (data.receivables || data.expenses) && (
            <div className="grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2 xl:grid-cols-4">
              {data.receivables && (
                <AttentionTile to="/app/invoices?status=sent,partially_paid,overdue" icon={<FileText />} label="Outstanding invoices" value={formatMoney(data.receivables.outstanding, cur)} note={`${data.receivables.open_count} open`} />
              )}
              {data.receivables && (
                <AttentionTile
                  to="/app/invoices?status=overdue"
                  icon={<AlertTriangle />}
                  tone={Number(data.receivables.overdue_count) > 0 ? 'danger' : undefined}
                  label="Overdue"
                  value={formatMoney(data.receivables.overdue, cur)}
                  note={`${data.receivables.overdue_count} past due`}
                />
              )}
              {data.expenses && (
                <AttentionTile to="/app/expenses?status=pending" icon={<ClipboardCheck />} tone={data.expenses.pending_count > 0 ? 'warning' : undefined} label="Awaiting approval" value={formatMoney(data.expenses.pending_total, cur)} note={`${data.expenses.pending_count} requests`} />
              )}
              {data.expenses && (
                <AttentionTile to="/app/payments?view=to_pay" icon={<CalendarClock />} label="Approved, to pay" value={formatMoney(data.expenses.approved_unpaid_total, cur)} note={`${data.expenses.approved_unpaid_count} expenses`} />
              )}
            </div>
          )}

          {/* Analytics */}
          {monthly && (
            <div className="grid gap-6 xl:grid-cols-3">
              <Card className="xl:col-span-2">
                <CardHeader title="Revenue vs expenses" description={period === '6' ? 'Last 6 months' : 'Last 12 months'} action={<ButtonLink to="/app/analytics" size="sm" variant="ghost" iconRight={<ArrowRight className="size-3.5" />}>Analytics</ButtonLink>} />
                <div className={cn('p-4 transition-opacity', analytics.isFetching && 'opacity-60')}>
                  <GroupedBarChart
                    height={340}
                    currency={cur}
                    data={monthly.map((m) => ({ label: short(m.label), income: chartValue(m.income), expenses: chartValue(m.expenses) }))}
                    series={[
                      { key: 'income', name: 'Revenue', color: '#2563EB' },
                      { key: 'expenses', name: 'Expenses', color: '#B9C6D6' },
                    ]}
                  />
                </div>
              </Card>
              <Card>
                <CardHeader title="Expense distribution" description="This month, by category" />
                <div className="p-5">
                  {data?.expense_distribution?.length ? (
                    <>
                      <DonutChart
                        height={190}
                        currency={cur}
                        data={data.expense_distribution.map((d) => ({ name: d.name, value: chartValue(d.total), color: d.color }))}
                        centerLabel="Total"
                        centerValue={formatMoney(data.kpis?.month_expenses, cur, { compact: true })}
                      />
                      <ul className="mt-4 space-y-2.5">
                        {data.expense_distribution.map((d) => {
                          const total = chartValue(data.kpis?.month_expenses) || 1
                          return (
                            <li key={d.name} className="flex items-center gap-2 text-sm">
                              <ColorDot color={d.color} />
                              <span className="flex-1 truncate text-ink-2">{d.name}</span>
                              <span className="w-10 text-right text-xs text-muted num">{Math.round((chartValue(d.total) / total) * 100)}%</span>
                              <Amount value={d.total} currency={cur} className="w-24 text-right font-semibold text-ink" />
                            </li>
                          )
                        })}
                      </ul>
                    </>
                  ) : (
                    <EmptyState title="No expenses this month" description="Posted expenses will be grouped by category here." className="py-10" />
                  )}
                </div>
              </Card>
            </div>
          )}

          {(data?.cash_flow || monthly) && (
            <div className="grid gap-6 xl:grid-cols-2">
              {data?.cash_flow && (
                <Card>
                  <CardHeader title="Cash flow" description="Money in and out, last 6 months" action={<ButtonLink to="/app/cash-flow" size="sm" variant="ghost" iconRight={<ArrowRight className="size-3.5" />}>Forecast</ButtonLink>} />
                  <div className="p-4">
                    <GroupedBarChart
                      height={250}
                      currency={cur}
                      data={data.cash_flow.map((c) => ({ label: short(c.label), inflow: chartValue(c.inflow), outflow: chartValue(c.outflow) }))}
                      series={[
                        { key: 'inflow', name: 'Inflow', color: '#16A36A' },
                        { key: 'outflow', name: 'Outflow', color: '#DC4C4C' },
                      ]}
                    />
                  </div>
                </Card>
              )}
              {monthly && (
                <Card>
                  <CardHeader title="Revenue trend" description="Revenue and net profit by month" />
                  <div className={cn('p-4 transition-opacity', analytics.isFetching && 'opacity-60')}>
                    <SimpleLineChart
                      height={250}
                      currency={cur}
                      data={monthly.map((m) => ({ label: short(m.label), income: chartValue(m.income), net: chartValue(m.net) }))}
                      series={[
                        { key: 'income', name: 'Revenue', color: '#2563EB' },
                        { key: 'net', name: 'Net profit', color: '#5B7BA6', dashed: true },
                      ]}
                    />
                  </div>
                </Card>
              )}
            </div>
          )}

          {/* Activity */}
          <div className="grid gap-6 xl:grid-cols-3">
            {data?.recent_transactions && <RecentTransactions items={data.recent_transactions} canCreate={can('transactions.create')} />}

            <div className="space-y-6">
              {data?.upcoming_invoices && (
                <Card>
                  <CardHeader title="Outstanding invoices" action={<ButtonLink to="/app/invoices" size="sm" variant="ghost">View all</ButtonLink>} />
                  {data.upcoming_invoices.length ? (
                    <ul className="divide-y divide-line">
                      {data.upcoming_invoices.map((i) => (
                        <li key={i.id}>
                          <Link to={`/app/invoices/${i.id}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-surface-2">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-ink">{i.customer}</p>
                              <p className="text-xs text-muted">{i.number} · due {formatDate(i.due_date)}</p>
                            </div>
                            <div className="text-right">
                              <Amount value={i.balance_due} currency={i.currency} className="text-sm font-semibold text-ink" />
                              <div className="mt-0.5">
                                <StatusBadge status={i.status} />
                              </div>
                            </div>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState icon={<FileText className="size-6" />} title="No open invoices" description="Everything you invoiced has been paid." className="py-8" />
                  )}
                </Card>
              )}
              {can(['recurring.manage', 'transactions.view']) && <UpcomingPayments currency={cur} />}
            </div>
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            {can(['expenses.approve', 'expenses.view_all']) && <PendingRequests />}

            {data?.budgets && (
              <Card>
                <CardHeader title="Budget utilization" action={<ButtonLink to="/app/budgets" size="sm" variant="ghost">View all</ButtonLink>} />
                <div className="space-y-4 p-5">
                  {data.budgets.length ? (
                    data.budgets.map((b) => {
                      const pct = Number(b.utilization_percent)
                      return (
                        <Link key={b.id} to={`/app/budgets/${b.id}`} className="block rounded-lg transition hover:opacity-80">
                          <div className="flex items-center justify-between gap-3 text-sm">
                            <span className="truncate font-medium text-ink">{b.name}</span>
                            <span className={cn('text-xs font-semibold num', pct >= 100 ? 'text-danger-600' : pct >= 80 ? 'text-warning-600' : 'text-muted')}>{pct.toFixed(0)}%</span>
                          </div>
                          <Progress value={pct} className="mt-1.5" />
                          <p className="mt-1 text-xs text-muted num">
                            {formatMoney(b.spent, cur)} of {formatMoney(b.amount, cur)}
                          </p>
                        </Link>
                      )
                    })
                  ) : (
                    <EmptyState title="No active budgets" description="Set a budget to track spending against a limit." className="py-6" action={can('budgets.manage') ? <ButtonLink to="/app/budgets?new=1" size="sm" variant="secondary">Create budget</ButtonLink> : undefined} />
                  )}
                </div>
              </Card>
            )}

            {data?.accounts && data.accounts.length > 0 && (
              <Card>
                <CardHeader title="Accounts" action={<ButtonLink to="/app/accounts" size="sm" variant="ghost">Manage</ButtonLink>} />
                <ul className="divide-y divide-line">
                  {data.accounts.slice(0, 6).map((a) => (
                    <li key={a.id}>
                      <Link to={`/app/accounts/${a.id}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-surface-2">
                        <span className="flex size-8 items-center justify-center rounded-lg bg-surface-2 text-muted">
                          <Landmark className="size-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-2 truncate text-sm font-semibold text-ink">
                            <ColorDot color={a.color} />
                            {a.name}
                          </p>
                          <p className="text-xs text-muted capitalize">{a.type.replace('_', ' ')}</p>
                        </div>
                        <div className="text-right">
                          <Amount value={a.current_balance} currency={a.currency} className="text-sm font-semibold text-ink" />
                          {a.currency !== cur && <Badge className="ml-1.5">{a.currency}</Badge>}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {!data?.kpis && data?.my_expenses && (
              <Card>
                <CardHeader title="My expense requests" action={<ButtonLink to="/app/expenses" size="sm" variant="ghost">Open</ButtonLink>} />
                <div className="grid grid-cols-2 gap-3 p-5">
                  {(['pending', 'approved', 'paid', 'rejected'] as const).map((s) => (
                    <Link key={s} to={`/app/expenses?status=${s}`} className="rounded-lg border border-line p-3 transition hover:bg-surface-2">
                      <StatusBadge status={s} />
                      <p className="mt-2 text-xl font-bold text-ink num">{data.my_expenses?.[s] ?? 0}</p>
                    </Link>
                  ))}
                </div>
              </Card>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function AttentionTile({ to, icon, label, value, note, tone }: { to: string; icon: ReactNode; label: string; value: string; note: string; tone?: 'danger' | 'warning' }) {
  return (
    <Link to={to} className="group flex items-center gap-3 bg-surface px-5 py-4 transition hover:bg-surface-2">
      <span
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-lg [&>svg]:size-4',
          tone === 'danger' ? 'bg-danger-50 text-danger-600 dark:bg-danger-700/20' : tone === 'warning' ? 'bg-warning-50 text-warning-600 dark:bg-warning-700/20' : 'bg-surface-2 text-ink-2',
        )}
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-muted">{label}</p>
        <p className={cn('truncate font-bold num', tone === 'danger' ? 'text-danger-600' : 'text-ink')}>{value}</p>
      </div>
      <div className="text-right">
        <p className="text-xs text-muted">{note}</p>
        <ArrowRight className="ml-auto size-4 text-muted transition group-hover:translate-x-0.5 group-hover:text-primary-600" />
      </div>
    </Link>
  )
}

function RecentTransactions({ items, canCreate }: { items: Transaction[]; canCreate: boolean }) {
  const navigate = useNavigate()
  return (
    <Card className="xl:col-span-2">
      <CardHeader title="Recent transactions" action={<ButtonLink to="/app/transactions" size="sm" variant="ghost">View all</ButtonLink>} />
      {items.length ? (
        <div className="scrollbar-thin overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-2 text-xs text-muted">
                <th className="h-9 px-5 text-left font-semibold">Description</th>
                <th className="hidden h-9 px-4 text-left font-semibold md:table-cell">Category</th>
                <th className="hidden h-9 px-4 text-left font-semibold sm:table-cell">Date</th>
                <th className="h-9 px-5 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((t) => (
                <tr key={t.id} onClick={() => navigate(`/app/transactions/${t.id}`)} className="cursor-pointer transition hover:bg-surface-2">
                  <td className="px-5 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', t.direction === 'in' ? 'bg-success-50 text-success-600 dark:bg-success-700/20' : 'bg-surface-2 text-ink-2')}>
                        {t.direction === 'in' ? <TrendingUp className="size-4" /> : <TrendingDown className="size-4" />}
                      </span>
                      <div className="min-w-0">
                        <p className={cn('truncate font-semibold text-ink', t.status === 'reversed' && 'line-through opacity-60')}>{t.description || t.category?.name || t.reference}</p>
                        <p className="truncate text-xs text-muted">{t.account?.name}</p>
                      </div>
                    </div>
                  </td>
                  <td className="hidden px-4 py-3 md:table-cell">
                    {t.category ? (
                      <span className="inline-flex items-center gap-2 text-ink-2">
                        <ColorDot color={t.category.color} />
                        {t.category.name}
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="hidden px-4 py-3 whitespace-nowrap text-ink-2 sm:table-cell">{formatDate(t.date)}</td>
                  <td className="px-5 py-3 text-right">
                    <Amount value={t.amount} direction={t.direction} currency={t.account?.currency} colored className={cn('font-semibold', t.status === 'reversed' && 'line-through opacity-60')} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="No transactions yet" description="Record income or expenses to see activity here." action={canCreate ? <ButtonLink to="/app/transactions?new=1" size="sm">Record transaction</ButtonLink> : undefined} />
      )}
    </Card>
  )
}

/** Scheduled recurring payments (outgoing), soonest first. */
function UpcomingPayments({ currency }: { currency?: string }) {
  const { company } = useAuth()
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard', 'upcoming-payments', company?.id],
    queryFn: () => api.list<RecurringTransaction>('/recurring', { status: 'active', type: 'expense', per_page: 5 }),
  })
  if (error) return null
  return (
    <Card>
      <CardHeader title="Upcoming payments" description="Scheduled recurring expenses" action={<ButtonLink to="/app/recurring" size="sm" variant="ghost">View all</ButtonLink>} />
      {isLoading ? (
        <div className="space-y-3 p-5">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-9" />
          ))}
        </div>
      ) : data?.data.length ? (
        <ul className="divide-y divide-line">
          {data.data.map((r) => (
            <li key={r.id}>
              <Link to={`/app/recurring/${r.id}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-surface-2">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-ink-2">
                  <Repeat className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{r.name}</p>
                  <p className="text-xs text-muted capitalize">
                    {r.frequency} · next {formatDate(r.next_run_date)}
                  </p>
                </div>
                <Amount value={r.amount} currency={r.account?.currency ?? currency} className="text-sm font-semibold text-ink" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<Repeat className="size-6" />} title="No scheduled payments" description="Rent, payroll and subscriptions you schedule will appear here." className="py-8" />
      )}
    </Card>
  )
}

function PendingRequests() {
  const { company } = useAuth()
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard', 'pending-expenses', company?.id],
    queryFn: () => api.list<Expense>('/expenses', { status: 'pending', per_page: 5 }),
  })
  if (error) return null
  return (
    <Card>
      <CardHeader title="Pending expense requests" action={<ButtonLink to="/app/expenses?status=pending" size="sm" variant="ghost">Review</ButtonLink>} />
      {isLoading ? (
        <div className="space-y-3 p-5">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-9" />
          ))}
        </div>
      ) : data?.data.length ? (
        <ul className="divide-y divide-line">
          {data.data.map((e) => (
            <li key={e.id}>
              <Link to={`/app/expenses/${e.id}`} className="flex items-center gap-3 px-5 py-3 transition hover:bg-surface-2">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-warning-50 text-xs font-bold text-warning-700 dark:bg-warning-700/20 dark:text-warning-500">
                  {(e.requester?.name ?? '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{e.title}</p>
                  <p className="truncate text-xs text-muted">
                    {e.requester?.name} · {formatDate(e.expense_date)}
                  </p>
                </div>
                <Amount value={e.amount} currency={e.currency} className="text-sm font-semibold text-ink" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<ClipboardCheck className="size-6" />} title="Nothing to approve" description="New expense requests from your team will wait here." className="py-8" />
      )}
    </Card>
  )
}
