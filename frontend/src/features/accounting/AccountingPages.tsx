import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AlertTriangle, ArrowLeft, BookOpen, CheckCircle2, FileSpreadsheet, Lock, LockOpen, Pencil, Plus, Scale, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { formatDate, formatDateTime, formatMoney } from '@/lib/format'
import { cn, isoDate, startOfYear } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Badge, Button, ButtonLink, Card, CardHeader, ConfirmDialog, DataTable, EmptyState, ErrorState, Input, Modal, PageLoader, SegmentedControl, Select, StatCard, StatusBadge, Switch, Textarea } from '@/components/ui'
import { Amount } from '@/components/shared'
import type { AccountingPeriod, AccountingStatus, LedgerAccount, LedgerAccountType } from '@/types'
import { AccountingFrame, TYPE_LABELS, TYPE_ORDER } from './shared'

// ------------------------------------------------------------------ data hooks

export function useLedgerAccounts(activeOnly = false) {
  const { company } = useAuth()
  return useQuery({
    queryKey: ['accounting', 'accounts', company?.id, activeOnly],
    queryFn: () => api.get<LedgerAccount[]>('/accounting/accounts', { active_only: activeOnly ? 1 : undefined }),
    enabled: !!company?.accounting_enabled,
  })
}

interface StatementRow { id: number; code: string; name: string; type: LedgerAccountType; amount?: string; debit?: string; credit?: string }
interface Section { rows: StatementRow[]; total: string }
interface TrialBalance { as_of: string; currency: string; rows: StatementRow[]; totals: { debit: string; credit: string }; balanced: boolean; excluded_foreign_entries: number }
interface BalanceSheet { as_of: string; currency: string; assets: Section; liabilities: Section; equity: Section & { earnings_to_date: string; total_with_earnings: string }; total_liabilities_and_equity: string; balanced: boolean; excluded_foreign_entries: number }
interface ProfitLoss { from: string; to: string; currency: string; revenue: Section; expenses: Section; net_income: string; excluded_foreign_entries: number }
interface Ledger {
  account: { id: number; code: string; name: string; type: LedgerAccountType }
  from: string
  to: string
  currency: string
  opening_balance: string
  closing_balance: string
  truncated: boolean
  lines: { entry_id: number; number: string; date: string; memo: string | null; description: string | null; status: string; origin: string; debit: string; credit: string; balance: string }[]
}

// ------------------------------------------------------------------ overview

export function AccountingOverviewPage() {
  const { company } = useAuth()
  const status = useQuery({ queryKey: ['accounting', 'status', company?.id], queryFn: () => api.get<AccountingStatus>('/accounting/status') })
  const tb = useQuery({
    queryKey: ['accounting', 'tb', company?.id, isoDate()],
    queryFn: () => api.get<TrialBalance>('/accounting/reports/trial-balance'),
    enabled: !!company?.accounting_enabled,
  })
  const pl = useQuery({
    queryKey: ['accounting', 'pl', company?.id, 'ytd'],
    queryFn: () => api.get<ProfitLoss>('/accounting/reports/profit-and-loss', { from: isoDate(startOfYear()), to: isoDate() }),
    enabled: !!company?.accounting_enabled,
  })
  const c = status.data?.counts
  const cur = company?.currency

  return (
    <AccountingFrame
      title="Accounting"
      description="Double-entry books kept in step with every transaction."
      actions={<ButtonLink to="/app/accounting/journals/new" icon={<Plus className="size-4" />}>New journal entry</ButtonLink>}
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Net income, year to date" value={pl.data ? <Amount value={pl.data.net_income} currency={cur} colored /> : '—'} icon={<Scale />} tone="primary" hint={pl.data ? `Revenue ${formatMoney(pl.data.revenue.total, cur)}` : undefined} />
        <StatCard
          label="Trial balance"
          value={tb.data ? (tb.data.balanced ? 'Balanced' : 'Out of balance') : '—'}
          icon={tb.data && !tb.data.balanced ? <AlertTriangle /> : <CheckCircle2 />}
          tone={tb.data && !tb.data.balanced ? 'danger' : 'success'}
          hint={tb.data ? `Debits ${formatMoney(tb.data.totals.debit, cur)}` : undefined}
        />
        <StatCard label="Posted entries" value={c?.journals ?? '—'} icon={<BookOpen />} hint={c ? `${c.drafts} drafts waiting` : undefined} />
        <StatCard label="Accounts in chart" value={c?.accounts ?? '—'} icon={<Wallet />} hint={c ? `${c.closed_periods} periods closed` : undefined} />
      </div>

      {tb.data && tb.data.excluded_foreign_entries > 0 && (
        <p className="mt-4 rounded-lg border border-warning-500/30 bg-warning-50 px-4 py-3 text-sm text-warning-700 dark:bg-warning-700/15 dark:text-warning-500">
          {tb.data.excluded_foreign_entries} entries are in a currency other than {cur}. Statements show {cur} only, because exchange rates are not set up.
        </p>
      )}

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {[
          { to: '/app/accounting/statements?report=trial-balance', title: 'Trial balance', text: 'Every account’s debit or credit balance on a date.', icon: <Scale className="size-5" /> },
          { to: '/app/accounting/statements?report=balance-sheet', title: 'Balance sheet', text: 'Assets, liabilities and equity on a date.', icon: <FileSpreadsheet className="size-5" /> },
          { to: '/app/accounting/statements?report=profit-and-loss', title: 'Profit and loss', text: 'Revenue and expenses for a period.', icon: <BookOpen className="size-5" /> },
        ].map((r) => (
          <Link key={r.to} to={r.to} className="group rounded-xl border border-line bg-surface p-5 transition hover:border-primary-500/40 hover:bg-surface-2">
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary-50 text-primary-600 dark:bg-primary-900/30 dark:text-primary-300">{r.icon}</span>
            <p className="mt-4 font-semibold text-ink">{r.title}</p>
            <p className="mt-1 text-sm text-muted">{r.text}</p>
          </Link>
        ))}
      </div>

      <p className="mt-6 text-xs text-muted">
        Entries are recorded on a cash basis: income and expenses are booked when money moves. These statements are generated from your records and are not a substitute for advice from a qualified accountant.
      </p>
    </AccountingFrame>
  )
}

// ------------------------------------------------------------------ chart of accounts

export function ChartOfAccountsPage() {
  const { company, can } = useAuth()
  const navigate = useNavigate()
  const { data, isLoading, error, refetch } = useLedgerAccounts()
  const [editing, setEditing] = useState<LedgerAccount | 'new' | null>(null)
  const cur = company?.currency

  return (
    <AccountingFrame
      title="Chart of accounts"
      description="Every account your journal entries post to, with its current balance."
      actions={can('accounting.setup') && <Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>Add account</Button>}
    >
      {error ? (
        <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>
      ) : isLoading || !data ? (
        <PageLoader />
      ) : (
        <div className="space-y-6">
          {TYPE_ORDER.map((type) => {
            const rows = data.filter((a) => a.type === type)
            if (!rows.length) return null
            return (
              <Card key={type}>
                <CardHeader title={TYPE_LABELS[type]} description={`${rows.length} accounts`} />
                <DataTable
                  rows={rows}
                  rowKey={(a) => a.id}
                  dense
                  onRowClick={(a) => navigate(`/app/accounting/ledger/${a.id}`)}
                  columns={[
                    { key: 'code', header: 'Code', cell: (a) => <span className="font-semibold text-ink num">{a.code}</span> },
                    {
                      key: 'name',
                      header: 'Account',
                      cell: (a) => (
                        <span className={cn('inline-flex items-center gap-2', a.parent_id && 'pl-4')}>
                          <span className={cn('font-medium', a.is_active ? 'text-ink' : 'text-muted line-through')}>{a.name}</span>
                          {a.is_system && <Badge>System</Badge>}
                          {a.financial_account_id && <Badge tone="primary">Linked account</Badge>}
                        </span>
                      ),
                    },
                    { key: 'balance', header: 'Balance', align: 'right', cell: (a) => <Amount value={a.balance ?? '0'} currency={cur} className="font-semibold text-ink" /> },
                    {
                      key: 'edit',
                      header: '',
                      align: 'right',
                      cell: (a) =>
                        can('accounting.setup') ? (
                          <Button
                            size="xs"
                            variant="ghost"
                            icon={<Pencil className="size-3.5" />}
                            onClick={(e) => {
                              e.stopPropagation()
                              setEditing(a)
                            }}
                          >
                            Edit
                          </Button>
                        ) : null,
                    },
                  ]}
                />
              </Card>
            )
          })}
        </div>
      )}
      <LedgerAccountModal account={editing === 'new' ? null : editing} open={editing !== null} onClose={() => setEditing(null)} accounts={data ?? []} />
    </AccountingFrame>
  )
}

const accountSchema = z.object({
  code: z.string().trim().min(1, 'Enter a code').max(20).regex(/^[0-9A-Za-z.-]+$/, 'Letters, numbers, dots and dashes only'),
  name: z.string().trim().min(2, 'Enter a name').max(120),
  type: z.enum(['asset', 'liability', 'equity', 'revenue', 'expense']),
  parent_id: z.string().optional(),
  description: z.string().max(255).optional(),
  is_active: z.boolean(),
})
type AccountValues = z.infer<typeof accountSchema>

function LedgerAccountModal({ open, onClose, account, accounts }: { open: boolean; onClose: () => void; account: LedgerAccount | null; accounts: LedgerAccount[] }) {
  const toast = useToast()
  const qc = useQueryClient()
  const { register, handleSubmit, reset, setError, watch, setValue, formState } = useForm<AccountValues>({ resolver: zodResolver(accountSchema) })
  const editing = !!account

  useEffect(() => {
    if (!open) return
    reset({
      code: account?.code ?? '',
      name: account?.name ?? '',
      type: account?.type ?? 'expense',
      parent_id: account?.parent_id ? String(account.parent_id) : '',
      description: account?.description ?? '',
      is_active: account?.is_active ?? true,
    })
  }, [open, account, reset])

  const save = useMutation({
    mutationFn: (v: AccountValues) => {
      const body = { code: v.code, name: v.name, parent_id: v.parent_id ? Number(v.parent_id) : null, description: v.description || null, is_active: v.is_active }
      return editing ? api.put(`/accounting/accounts/${account!.id}`, body) : api.post('/accounting/accounts', { ...body, type: v.type })
    },
    onSuccess: (r) => {
      toast.success(r.message ?? 'Saved')
      void qc.invalidateQueries({ queryKey: ['accounting'] })
      onClose()
    },
    onError: (e) => {
      if (!applyApiErrors(e, setError)) toast.error(e)
    },
  })

  const type = watch('type')
  const e = formState.errors
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `Edit ${account!.code} ${account!.name}` : 'Add account'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={save.isPending} onClick={handleSubmit((v) => save.mutate(v))}>{editing ? 'Save account' : 'Add account'}</Button>
        </>
      }
    >
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit((v) => save.mutate(v))}>
        <Input label="Code" required {...register('code')} error={e.code?.message} hint="Unique within your chart" />
        <Select
          label="Type"
          required
          disabled={editing}
          hint={editing ? 'Fixed once created' : undefined}
          {...register('type')}
          error={e.type?.message}
          options={TYPE_ORDER.map((t) => ({ value: t, label: TYPE_LABELS[t] }))}
        />
        <Input label="Name" required containerClassName="sm:col-span-2" {...register('name')} error={e.name?.message} />
        <Select
          label="Parent account"
          containerClassName="sm:col-span-2"
          placeholder="None"
          {...register('parent_id')}
          error={e.parent_id?.message}
          options={accounts.filter((a) => a.type === type && a.id !== account?.id).map((a) => ({ value: String(a.id), label: `${a.code} ${a.name}` }))}
        />
        <Textarea label="Description" containerClassName="sm:col-span-2" rows={2} {...register('description')} error={e.description?.message} />
        {editing && !account!.is_system && (
          <div className="sm:col-span-2">
            <Switch checked={watch('is_active')} onChange={(v) => setValue('is_active', v)} label="Active" description="Inactive accounts can’t be used in new manual entries." />
          </div>
        )}
      </form>
    </Modal>
  )
}

// ------------------------------------------------------------------ statements

type Report = 'trial-balance' | 'balance-sheet' | 'profit-and-loss'

export function StatementsPage() {
  const { company } = useAuth()
  const params = new URLSearchParams(window.location.search)
  const [report, setReport] = useState<Report>((params.get('report') as Report) || 'trial-balance')
  const [asOf, setAsOf] = useState(isoDate())
  const [from, setFrom] = useState(isoDate(startOfYear()))
  const [to, setTo] = useState(isoDate())
  const cur = company?.currency

  const q = useQuery<TrialBalance | BalanceSheet | ProfitLoss>({
    queryKey: ['accounting', 'statement', company?.id, report, asOf, from, to],
    queryFn: () =>
      report === 'profit-and-loss'
        ? api.get<ProfitLoss>('/accounting/reports/profit-and-loss', { from, to })
        : api.get<TrialBalance | BalanceSheet>(`/accounting/reports/${report}`, { as_of: asOf }),
    enabled: !!company?.accounting_enabled,
  })

  const dateCls = 'h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 focus:outline-none'

  return (
    <AccountingFrame title="Financial statements" description="Generated from posted journal entries.">
      <Card>
        <div className="flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:items-center lg:justify-between">
          <SegmentedControl
            value={report}
            onChange={setReport}
            options={[
              { value: 'trial-balance', label: 'Trial balance' },
              { value: 'balance-sheet', label: 'Balance sheet' },
              { value: 'profit-and-loss', label: 'Profit and loss' },
            ]}
          />
          {report === 'profit-and-loss' ? (
            <div className="flex items-center gap-2 text-sm">
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={dateCls} aria-label="From" />
              <span className="text-muted">–</span>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={dateCls} aria-label="To" />
            </div>
          ) : (
            <label className="flex items-center gap-2 text-sm text-muted">
              As of <input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} className={dateCls} />
            </label>
          )}
        </div>
        {q.error ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : !q.data ? (
          <PageLoader />
        ) : (
          <div className={cn('p-5 transition-opacity sm:p-8', q.isFetching && 'opacity-60')}>
            <StatementHeader title={report === 'trial-balance' ? 'Trial balance' : report === 'balance-sheet' ? 'Balance sheet' : 'Profit and loss'} sub={report === 'profit-and-loss' ? `${formatDate(from)} – ${formatDate(to)}` : `As of ${formatDate(asOf)}`} />
            {report === 'trial-balance' && <TrialBalanceView data={q.data as TrialBalance} cur={cur} />}
            {report === 'balance-sheet' && <BalanceSheetView data={q.data as BalanceSheet} cur={cur} />}
            {report === 'profit-and-loss' && <ProfitLossView data={q.data as ProfitLoss} cur={cur} />}
          </div>
        )}
      </Card>
    </AccountingFrame>
  )
}

function StatementHeader({ title, sub }: { title: string; sub: string }) {
  const { company } = useAuth()
  return (
    <div className="mb-6 text-center">
      <p className="text-sm font-semibold text-muted">{company?.name}</p>
      <h2 className="mt-1 text-xl font-bold text-ink">{title}</h2>
      <p className="text-sm text-muted">{sub} · {company?.currency}</p>
    </div>
  )
}

function AccountLink({ row }: { row: StatementRow }) {
  return (
    <Link to={`/app/accounting/ledger/${row.id}`} className="hover:text-primary-600 hover:underline">
      <span className="mr-2 text-muted num">{row.code}</span>
      {row.name}
    </Link>
  )
}

function TrialBalanceView({ data, cur }: { data: TrialBalance; cur?: string }) {
  if (!data.rows.length) return <EmptyState title="Nothing posted yet" description="Balances appear once entries are posted." />
  return (
    <div className="mx-auto max-w-3xl overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-xs text-muted">
            <th className="py-2 text-left font-semibold">Account</th>
            <th className="py-2 text-right font-semibold">Debit</th>
            <th className="py-2 text-right font-semibold">Credit</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {data.rows.map((r) => (
            <tr key={r.id}>
              <td className="py-2 text-ink-2"><AccountLink row={r} /></td>
              <td className="py-2 text-right text-ink num">{r.debit !== '0.00' ? formatMoney(r.debit, cur) : ''}</td>
              <td className="py-2 text-right text-ink num">{r.credit !== '0.00' ? formatMoney(r.credit, cur) : ''}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-ink/20 font-bold text-ink">
            <td className="py-3">
              Total {data.balanced ? <Badge tone="success" className="ml-2">Balanced</Badge> : <Badge tone="danger" className="ml-2">Out of balance</Badge>}
            </td>
            <td className="py-3 text-right num">{formatMoney(data.totals.debit, cur)}</td>
            <td className="py-3 text-right num">{formatMoney(data.totals.credit, cur)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

function SectionTable({ title, section, cur, totalLabel }: { title: string; section: Section; cur?: string; totalLabel: string }) {
  return (
    <div>
      <p className="border-b border-line pb-2 text-sm font-bold text-ink">{title}</p>
      {section.rows.length ? (
        <ul className="divide-y divide-line text-sm">
          {section.rows.map((r) => (
            <li key={r.id} className="flex justify-between gap-4 py-2 text-ink-2">
              <AccountLink row={r} />
              <span className="text-ink num">{formatMoney(r.amount, cur)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-2 text-sm text-muted">None</p>
      )}
      <div className="flex justify-between border-t border-line py-2 text-sm font-bold text-ink">
        <span>{totalLabel}</span>
        <span className="num">{formatMoney(section.total, cur)}</span>
      </div>
    </div>
  )
}

function BalanceSheetView({ data, cur }: { data: BalanceSheet; cur?: string }) {
  return (
    <div className="mx-auto grid max-w-4xl gap-10 lg:grid-cols-2">
      <SectionTable title="Assets" section={data.assets} cur={cur} totalLabel="Total assets" />
      <div className="space-y-6">
        <SectionTable title="Liabilities" section={data.liabilities} cur={cur} totalLabel="Total liabilities" />
        <div>
          <SectionTable title="Equity" section={data.equity} cur={cur} totalLabel="Equity accounts" />
          <div className="flex justify-between py-2 text-sm text-ink-2">
            <span>Earnings to date</span>
            <span className="num">{formatMoney(data.equity.earnings_to_date, cur)}</span>
          </div>
          <div className="flex justify-between border-t border-line py-2 text-sm font-bold text-ink">
            <span>Total equity</span>
            <span className="num">{formatMoney(data.equity.total_with_earnings, cur)}</span>
          </div>
        </div>
        <div className="flex items-center justify-between rounded-lg bg-surface-2 px-4 py-3 text-sm font-bold text-ink">
          <span>Liabilities and equity {data.balanced ? <Badge tone="success" className="ml-2">Matches assets</Badge> : <Badge tone="danger" className="ml-2">Does not match assets</Badge>}</span>
          <span className="num">{formatMoney(data.total_liabilities_and_equity, cur)}</span>
        </div>
      </div>
    </div>
  )
}

function ProfitLossView({ data, cur }: { data: ProfitLoss; cur?: string }) {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <SectionTable title="Revenue" section={data.revenue} cur={cur} totalLabel="Total revenue" />
      <SectionTable title="Expenses" section={data.expenses} cur={cur} totalLabel="Total expenses" />
      <div className="flex items-center justify-between rounded-lg bg-surface-2 px-4 py-3 font-bold text-ink">
        <span>Net income</span>
        <Amount value={data.net_income} currency={cur} colored className="num" />
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ general ledger

export function GeneralLedgerPage() {
  const { id } = useParams()
  const { company } = useAuth()
  const navigate = useNavigate()
  const [from, setFrom] = useState(isoDate(startOfYear()))
  const [to, setTo] = useState(isoDate())
  const q = useQuery({
    queryKey: ['accounting', 'ledger', company?.id, id, from, to],
    queryFn: () => api.get<Ledger>(`/accounting/reports/general-ledger/${id}`, { from, to }),
    enabled: !!company?.accounting_enabled,
    placeholderData: (p) => p,
  })
  const cur = company?.currency
  const dateCls = 'h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-primary-500 focus:outline-none'
  const d = q.data

  return (
    <AccountingFrame title={d ? `${d.account.code} ${d.account.name}` : 'General ledger'} description={d ? `${TYPE_LABELS[d.account.type]} · general ledger` : undefined}>
      <Link to="/app/accounting/accounts" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> Chart of accounts
      </Link>
      <Card>
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={dateCls} aria-label="From" />
            <span className="text-muted">–</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={dateCls} aria-label="To" />
          </div>
          {d && (
            <div className="flex gap-6 text-sm">
              <span className="text-muted">Opening <span className="font-semibold text-ink num">{formatMoney(d.opening_balance, cur)}</span></span>
              <span className="text-muted">Closing <span className="font-semibold text-ink num">{formatMoney(d.closing_balance, cur)}</span></span>
            </div>
          )}
        </div>
        {q.error ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          <DataTable
            rows={d?.lines}
            loading={q.isLoading}
            rowKey={(l) => `${l.entry_id}-${l.number}-${l.balance}`}
            onRowClick={(l) => navigate(`/app/accounting/journals/${l.entry_id}`)}
            empty={<EmptyState title="No entries in this period" description="Change the dates to see older activity." />}
            columns={[
              { key: 'date', header: 'Date', cell: (l) => <span className="whitespace-nowrap">{formatDate(l.date)}</span> },
              { key: 'number', header: 'Entry', cell: (l) => <span className="font-semibold text-ink">{l.number}</span> },
              { key: 'memo', header: 'Memo', cell: (l) => <span className="line-clamp-1 text-ink-2">{l.description || l.memo || '—'}</span> },
              { key: 'debit', header: 'Debit', align: 'right', cell: (l) => (l.debit !== '0.00' ? <span className="num">{formatMoney(l.debit, cur)}</span> : '') },
              { key: 'credit', header: 'Credit', align: 'right', cell: (l) => (l.credit !== '0.00' ? <span className="num">{formatMoney(l.credit, cur)}</span> : '') },
              { key: 'balance', header: 'Balance', align: 'right', cell: (l) => <span className="font-semibold text-ink num">{formatMoney(l.balance, cur)}</span> },
            ]}
          />
        )}
        {d?.truncated && <p className="border-t border-line px-5 py-3 text-xs text-muted">Showing the first 1,000 lines. Narrow the dates to see the rest.</p>}
      </Card>
    </AccountingFrame>
  )
}

// ------------------------------------------------------------------ periods

export function PeriodsPage() {
  const { company, can } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const [reopening, setReopening] = useState<AccountingPeriod | null>(null)
  const [closing, setClosing] = useState<AccountingPeriod | null>(null)
  const q = useQuery({
    queryKey: ['accounting', 'periods', company?.id],
    queryFn: () => api.get<AccountingPeriod[]>('/accounting/periods'),
    enabled: !!company?.accounting_enabled,
  })
  const done = (r: { message?: string }) => {
    toast.success(r.message ?? 'Saved')
    void qc.invalidateQueries({ queryKey: ['accounting'] })
    setClosing(null)
    setReopening(null)
  }
  const close = useMutation({ mutationFn: (p: AccountingPeriod) => api.post(`/accounting/periods/${p.id}/close`), onSuccess: done, onError: (e) => toast.error(e) })
  const reopen = useMutation({ mutationFn: ({ p, reason }: { p: AccountingPeriod; reason: string }) => api.post(`/accounting/periods/${p.id}/reopen`, { reason }), onSuccess: done, onError: (e) => toast.error(e) })
  const nextYear = useMutation({
    mutationFn: () => {
      const latest = q.data?.[0]
      const d = latest ? new Date(latest.end_date) : new Date()
      d.setDate(d.getDate() + 1)
      return api.post('/accounting/periods/year', { date: isoDate(d) })
    },
    onSuccess: done,
    onError: (e) => toast.error(e),
  })

  return (
    <AccountingFrame
      title="Accounting periods"
      description="Close a month to stop any posting dated inside it, including transactions."
      actions={can('accounting.setup') && <Button variant="secondary" loading={nextYear.isPending} onClick={() => nextYear.mutate()}>Add next fiscal year</Button>}
    >
      <Card>
        {q.error ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          <DataTable
            rows={q.data}
            loading={q.isLoading}
            rowKey={(p) => p.id}
            empty={<EmptyState title="No periods yet" description="Add a fiscal year to start closing months." />}
            columns={[
              { key: 'name', header: 'Period', cell: (p) => <span className="font-semibold text-ink">{p.name}</span> },
              { key: 'dates', header: 'Dates', hideOnMobile: true, cell: (p) => `${formatDate(p.start_date)} – ${formatDate(p.end_date)}` },
              { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
              {
                key: 'by',
                header: 'Last change',
                hideOnMobile: true,
                cell: (p) =>
                  p.status === 'closed' ? (
                    <span className="text-muted">Closed by {p.closed_by ?? '—'} · {formatDateTime(p.closed_at)}</span>
                  ) : p.reopened_at ? (
                    <span className="text-muted" title={p.reopen_reason ?? undefined}>Reopened by {p.reopened_by ?? '—'} · {formatDateTime(p.reopened_at)}</span>
                  ) : (
                    <span className="text-muted">—</span>
                  ),
              },
              {
                key: 'action',
                header: '',
                align: 'right',
                cell: (p) =>
                  p.status === 'open' ? (
                    can('accounting.close_periods') && new Date(p.end_date) <= new Date(isoDate()) ? (
                      <Button size="xs" variant="secondary" icon={<Lock className="size-3.5" />} onClick={() => setClosing(p)}>Close</Button>
                    ) : null
                  ) : can('accounting.reopen_periods') ? (
                    <Button size="xs" variant="ghost" icon={<LockOpen className="size-3.5" />} onClick={() => setReopening(p)}>Reopen</Button>
                  ) : null,
              },
            ]}
          />
        )}
      </Card>
      <ConfirmDialog
        open={!!closing}
        onClose={() => setClosing(null)}
        onConfirm={() => closing && close.mutate(closing)}
        loading={close.isPending}
        title={`Close ${closing?.name ?? ''}?`}
        description="No transaction or journal entry dated in this period can be posted until it is reopened. Earlier periods must already be closed."
        confirmLabel="Close period"
      />
      <ConfirmDialog
        open={!!reopening}
        onClose={() => setReopening(null)}
        onConfirm={(reason) => reopening && reopen.mutate({ p: reopening, reason })}
        loading={reopen.isPending}
        title={`Reopen ${reopening?.name ?? ''}?`}
        description="Postings dated in this period will be allowed again. The reason is kept in the audit log."
        confirmLabel="Reopen period"
        requireReason
        tone="primary"
      />
    </AccountingFrame>
  )
}
