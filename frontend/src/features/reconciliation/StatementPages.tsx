import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeft, Ban, CheckCircle2, FileUp, Link2, Link2Off, LockOpen, Plus, Search, Sparkles, Undo2 } from 'lucide-react'
import { api, ApiError } from '@/lib/api'
import { formatDate, formatDateTime, formatMoney } from '@/lib/format'
import { cn, isoDate, SIGNED_MONEY_REGEX } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Badge, Button, Card, CardHeader, ConfirmDialog, DataTable, Drawer, EmptyState, ErrorState, Input, Modal, PageLoader, StatCard, Tabs, Textarea } from '@/components/ui'
import { Amount, PageHeader } from '@/components/shared'
import type { FinancialAccount } from '@/types'

// ------------------------------------------------------------------ types

interface Summary {
  lines: number
  matched: number
  unmatched: number
  ignored: number
  cleared_balance: string
  difference: string
  statement_total: string
  statement_complete: boolean
  can_complete: boolean
}

interface Statement {
  id: number
  financial_account_id: number
  period_start: string
  period_end: string
  opening_balance: string
  closing_balance: string
  status: 'in_progress' | 'completed'
  source: string
  notes: string | null
  completed_at: string | null
  completed_by: string | null
  reopened_at: string | null
  reopen_reason: string | null
  summary: Summary
}

interface TxRef { id: number; reference: string; date: string; description: string | null; amount: string; direction: 'in' | 'out' }

interface Line {
  id: number
  date: string
  description: string | null
  reference: string | null
  amount: string
  status: 'unmatched' | 'matched' | 'ignored'
  match_method: 'manual' | 'auto' | null
  matched_by: string | null
  transaction: TxRef | null
}

interface StatementDetail extends Statement {
  account: Pick<FinancialAccount, 'id' | 'name' | 'currency' | 'type'>
  lines: Line[]
  imports: { id: number; filename: string; rows_total: number; rows_imported: number; rows_duplicate: number; rows_failed: number; errors: { row: number; message: string }[]; created_by: string | null; created_at: string }[]
}

interface Suggestion { transaction_id: number; reference: string; date: string; description: string | null; amount: string; direction: 'in' | 'out'; days_apart: number; score: number }

const signed = (t: TxRef) => (t.direction === 'in' ? t.amount : `-${t.amount}`)

// ------------------------------------------------------------------ list (inside the account page)

export function StatementsTab({ account }: { account: FinancialAccount }) {
  const { can } = useAuth()
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)
  const q = useQuery({
    queryKey: ['statements', account.id],
    queryFn: () => api.list<Statement, { bank_feeds: Record<string, { configured: boolean }> }>(`/accounts/${account.id}/statements`),
  })
  const feeds = Object.entries(q.data?.meta.bank_feeds ?? {})

  return (
    <>
      <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">
          Import a statement, match each line to a transaction, and complete it when the balances agree.
          {feeds.length === 0 && ' Statements are imported from CSV; no bank feed is connected.'}
        </p>
        {can('accounts.reconcile') && <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>New statement</Button>}
      </div>
      <DataTable
        rows={q.data?.data}
        loading={q.isLoading}
        error={q.error}
        onRetry={() => void q.refetch()}
        rowKey={(s) => s.id}
        onRowClick={(s) => navigate(`/app/statements/${s.id}`)}
        empty={<EmptyState icon={<FileUp className="size-6" />} title="No statements yet" description="Create a statement for a period, then import the CSV your bank gives you." />}
        columns={[
          { key: 'period', header: 'Period', cell: (s) => <span className="font-medium text-ink">{formatDate(s.period_start)} – {formatDate(s.period_end)}</span> },
          { key: 'closing', header: 'Closing balance', align: 'right', cell: (s) => <Amount value={s.closing_balance} currency={account.currency} /> },
          { key: 'progress', header: 'Matched', hideOnMobile: true, cell: (s) => <span className="text-muted num">{s.summary.matched + s.summary.ignored} / {s.summary.lines}</span> },
          { key: 'diff', header: 'Difference', align: 'right', cell: (s) => <Amount value={s.summary.difference} currency={account.currency} className={Number(s.summary.difference) === 0 ? 'text-ink' : 'font-semibold text-danger-600'} /> },
          { key: 'status', header: 'Status', cell: (s) => (s.status === 'completed' ? <Badge tone="success" dot>Completed</Badge> : <Badge tone="warning" dot>In progress</Badge>) },
        ]}
      />
      <NewStatementModal open={creating} onClose={() => setCreating(false)} account={account} lastClosing={q.data?.data.find((s) => s.status === 'completed')?.closing_balance} />
    </>
  )
}

function NewStatementModal({ open, onClose, account, lastClosing }: { open: boolean; onClose: () => void; account: FinancialAccount; lastClosing?: string }) {
  const toast = useToast()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [v, setV] = useState({ period_start: '', period_end: '', opening_balance: '', closing_balance: '', notes: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) return
    const now = new Date()
    setV({
      period_start: isoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
      period_end: isoDate(new Date(now.getFullYear(), now.getMonth(), 0)),
      opening_balance: lastClosing ?? '',
      closing_balance: '',
      notes: '',
    })
    setErrors({})
  }, [open, lastClosing])

  const save = useMutation({
    mutationFn: () => api.post<Statement>(`/accounts/${account.id}/statements`, { ...v, notes: v.notes || null }),
    onSuccess: (r) => {
      toast.success(r.message ?? 'Statement created')
      void qc.invalidateQueries({ queryKey: ['statements', account.id] })
      onClose()
      navigate(`/app/statements/${r.data.id}`)
    },
    onError: (e) => {
      if (e instanceof ApiError && Object.keys(e.errors).length) setErrors(Object.fromEntries(Object.entries(e.errors).map(([k, m]) => [k, m[0]])))
      else toast.error(e)
    },
  })

  const submit = () => {
    const errs: Record<string, string> = {}
    if (!v.period_start) errs.period_start = 'Choose a date'
    if (!v.period_end) errs.period_end = 'Choose a date'
    if (!SIGNED_MONEY_REGEX.test(v.opening_balance)) errs.opening_balance = 'Enter the balance on the statement'
    if (!SIGNED_MONEY_REGEX.test(v.closing_balance)) errs.closing_balance = 'Enter the balance on the statement'
    setErrors(errs)
    if (!Object.keys(errs).length) save.mutate()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New statement"
      description={`${account.name} · ${account.currency}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={save.isPending} onClick={submit}>Create statement</Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Period start" type="date" required value={v.period_start} onChange={(e) => setV({ ...v, period_start: e.target.value })} error={errors.period_start} />
        <Input label="Period end" type="date" required value={v.period_end} onChange={(e) => setV({ ...v, period_end: e.target.value })} error={errors.period_end} />
        <Input label="Opening balance" required inputMode="decimal" value={v.opening_balance} onChange={(e) => setV({ ...v, opening_balance: e.target.value.trim() })} error={errors.opening_balance} hint={lastClosing ? 'From the last completed statement' : 'As printed on the statement'} />
        <Input label="Closing balance" required inputMode="decimal" value={v.closing_balance} onChange={(e) => setV({ ...v, closing_balance: e.target.value.trim() })} error={errors.closing_balance} hint="As printed on the statement" />
        <Textarea label="Notes" containerClassName="sm:col-span-2" rows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ workspace

export default function StatementWorkspacePage() {
  const { id } = useParams()
  const { can } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const [filter, setFilter] = useState<'all' | 'unmatched' | 'matched' | 'ignored'>('unmatched')
  const [importing, setImporting] = useState(false)
  const [matching, setMatching] = useState<Line | null>(null)
  const [confirm, setConfirm] = useState<null | 'complete' | 'reopen'>(null)

  const q = useQuery({ queryKey: ['statement', id], queryFn: () => api.get<StatementDetail>(`/statements/${id}`) })
  const sug = useQuery({
    queryKey: ['statement', id, 'suggestions'],
    queryFn: () => api.get<Record<string, Suggestion[]>>(`/statements/${id}/suggestions`),
    enabled: !!q.data && q.data.status === 'in_progress',
  })
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['statement', id] })
    void qc.invalidateQueries({ queryKey: ['statements'] })
  }
  const onErr = (e: unknown) => toast.error(e)

  const autoMatch = useMutation({ mutationFn: () => api.post<{ matched: number }>(`/statements/${id}/auto-match`), onSuccess: (r) => { toast.success(r.message ?? 'Done'); refresh() }, onError: onErr })
  const match = useMutation({
    mutationFn: ({ line, tx }: { line: number; tx: number }) => api.post(`/statement-lines/${line}/match`, { transaction_id: tx }),
    onSuccess: (r) => { toast.success(r.message ?? 'Matched'); setMatching(null); refresh() },
    onError: onErr,
  })
  const unmatch = useMutation({ mutationFn: (line: number) => api.post(`/statement-lines/${line}/unmatch`), onSuccess: () => refresh(), onError: onErr })
  const ignore = useMutation({ mutationFn: ({ line, ignored }: { line: number; ignored: boolean }) => api.post(`/statement-lines/${line}/ignore`, { ignored }), onSuccess: () => refresh(), onError: onErr })
  const complete = useMutation({ mutationFn: () => api.post(`/statements/${id}/complete`), onSuccess: (r) => { toast.success(r.message ?? 'Completed'); setConfirm(null); refresh(); void qc.invalidateQueries({ queryKey: ['account'] }) }, onError: onErr })
  const reopen = useMutation({ mutationFn: (reason: string) => api.post(`/statements/${id}/reopen`, { reason }), onSuccess: (r) => { toast.success(r.message ?? 'Reopened'); setConfirm(null); refresh() }, onError: onErr })

  const s = q.data
  const lines = useMemo(() => (s?.lines ?? []).filter((l) => filter === 'all' || l.status === filter), [s, filter])

  if (q.error) return <Card><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Card>
  if (!s) return <PageLoader />

  const cur = s.account.currency
  const open = s.status === 'in_progress'
  const editable = open && can('accounts.reconcile')
  const sm = s.summary

  return (
    <>
      <Link to={`/app/accounts/${s.account.id}`} className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> {s.account.name}
      </Link>
      <PageHeader
        title={`Statement ${formatDate(s.period_start)} – ${formatDate(s.period_end)}`}
        description={open ? 'Match every line to a transaction, or ignore lines that aren’t in your books.' : `Completed ${formatDateTime(s.completed_at)}${s.completed_by ? ` by ${s.completed_by}` : ''}.`}
        actions={
          editable ? (
            <>
              <Button variant="secondary" icon={<FileUp className="size-4" />} onClick={() => setImporting(true)}>Import CSV</Button>
              <Button variant="secondary" icon={<Sparkles className="size-4" />} loading={autoMatch.isPending} disabled={!sm.unmatched} onClick={() => autoMatch.mutate()}>Auto-match</Button>
              <Button icon={<CheckCircle2 className="size-4" />} disabled={!sm.can_complete} onClick={() => setConfirm('complete')}>Complete</Button>
            </>
          ) : !open && can('accounts.reconcile') ? (
            <Button variant="secondary" icon={<LockOpen className="size-4" />} onClick={() => setConfirm('reopen')}>Reopen</Button>
          ) : null
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Statement closing balance" value={formatMoney(s.closing_balance, cur)} hint={`Opening ${formatMoney(s.opening_balance, cur)}`} />
        <StatCard label="Cleared balance" value={formatMoney(sm.cleared_balance, cur)} hint="Opening + matched lines" tone="primary" />
        <StatCard
          label="Difference"
          value={<span className={Number(sm.difference) === 0 ? 'text-success-600' : 'text-danger-600'}>{formatMoney(sm.difference, cur)}</span>}
          icon={Number(sm.difference) === 0 ? <CheckCircle2 /> : <AlertTriangle />}
          tone={Number(sm.difference) === 0 ? 'success' : 'danger'}
          hint={Number(sm.difference) === 0 ? 'Balances agree' : 'Must be zero to complete'}
        />
        <StatCard label="Lines" value={`${sm.matched + sm.ignored} / ${sm.lines}`} hint={`${sm.unmatched} unmatched, ${sm.ignored} ignored`} />
      </div>

      {sm.lines > 0 && !sm.statement_complete && (
        <p className="mb-6 flex items-start gap-2 rounded-lg border border-warning-500/30 bg-warning-50 px-4 py-3 text-sm text-warning-700 dark:bg-warning-700/15 dark:text-warning-500">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          Opening balance plus the imported lines comes to {formatMoney(sm.statement_total, cur)}, not the closing balance of {formatMoney(s.closing_balance, cur)}. Some rows may be missing from the file, or a balance was typed wrong.
        </p>
      )}

      <Card>
        <Tabs
          className="px-5"
          value={filter}
          onChange={setFilter}
          tabs={[
            { value: 'unmatched', label: 'Unmatched', count: sm.unmatched },
            { value: 'matched', label: 'Matched', count: sm.matched },
            { value: 'ignored', label: 'Ignored', count: sm.ignored },
            { value: 'all', label: 'All', count: sm.lines },
          ]}
        />
        <DataTable
          rows={lines}
          rowKey={(l) => l.id}
          empty={
            sm.lines === 0 ? (
              <EmptyState icon={<FileUp className="size-6" />} title="No lines yet" description="Import the CSV export of this statement from your bank." action={editable ? <Button size="sm" onClick={() => setImporting(true)}>Import CSV</Button> : undefined} />
            ) : (
              <EmptyState title="Nothing here" description={filter === 'unmatched' ? 'Every line is matched or ignored.' : 'No lines in this view.'} />
            )
          }
          columns={[
            { key: 'date', header: 'Date', cell: (l) => <span className="whitespace-nowrap">{formatDate(l.date)}</span> },
            {
              key: 'desc',
              header: 'Statement line',
              cell: (l) => (
                <div className="min-w-0 max-w-xs">
                  <p className="truncate font-medium text-ink">{l.description || '—'}</p>
                  {l.reference && <p className="truncate text-xs text-muted">{l.reference}</p>}
                </div>
              ),
            },
            { key: 'amount', header: 'Amount', align: 'right', cell: (l) => <Amount value={l.amount} currency={cur} colored className="font-semibold" /> },
            {
              key: 'match',
              header: 'Matched to',
              cell: (l) => {
                if (l.status === 'ignored') return <Badge>Ignored</Badge>
                if (l.transaction)
                  return (
                    <Link to={`/app/transactions/${l.transaction.id}`} className="block min-w-0 max-w-xs text-sm hover:underline">
                      <span className="font-medium text-ink">{l.transaction.reference}</span>
                      <span className="block truncate text-xs text-muted">{formatDate(l.transaction.date)} · {l.match_method === 'auto' ? 'auto-matched' : `by ${l.matched_by ?? 'someone'}`}</span>
                    </Link>
                  )
                const best = sug.data?.[String(l.id)]?.[0]
                return best && editable ? (
                  <button onClick={() => match.mutate({ line: l.id, tx: best.transaction_id })} disabled={match.isPending} className="group flex min-w-0 max-w-xs flex-col rounded-lg border border-dashed border-primary-500/40 px-2.5 py-1.5 text-left text-xs transition hover:bg-primary-50 dark:hover:bg-primary-900/20">
                    <span className="font-semibold text-primary-600">Suggested: {best.reference}</span>
                    <span className="truncate text-muted">{formatDate(best.date)} · {best.days_apart === 0 ? "same day" : best.days_apart === 1 ? "1 day apart" : `${best.days_apart} days apart`} · click to match</span>
                  </button>
                ) : (
                  <span className="text-xs text-muted">No match yet</span>
                )
              },
            },
            {
              key: 'actions',
              header: '',
              align: 'right',
              cell: (l) =>
                !editable ? null : l.status === 'matched' ? (
                  <Button size="xs" variant="ghost" icon={<Link2Off className="size-3.5" />} onClick={() => unmatch.mutate(l.id)}>Unmatch</Button>
                ) : l.status === 'ignored' ? (
                  <Button size="xs" variant="ghost" icon={<Undo2 className="size-3.5" />} onClick={() => ignore.mutate({ line: l.id, ignored: false })}>Restore</Button>
                ) : (
                  <div className="flex justify-end gap-1">
                    <Button size="xs" variant="secondary" icon={<Link2 className="size-3.5" />} onClick={() => setMatching(l)}>Match</Button>
                    <Button size="xs" variant="ghost" icon={<Ban className="size-3.5" />} onClick={() => ignore.mutate({ line: l.id, ignored: true })}>Ignore</Button>
                  </div>
                ),
            },
          ]}
        />
      </Card>

      {s.imports.length > 0 && (
        <Card className="mt-6">
          <CardHeader title="Import history" />
          <ul className="divide-y divide-line">
            {s.imports.map((i) => (
              <li key={i.id} className="px-5 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-ink">{i.filename}</span>
                  <span className="text-xs text-muted">{i.created_by ?? '—'} · {formatDateTime(i.created_at)}</span>
                </div>
                <p className="mt-0.5 text-xs text-muted">
                  {i.rows_imported} imported · {i.rows_duplicate} duplicates skipped · {i.rows_failed} failed
                </p>
                {i.errors.length > 0 && (
                  <details className="mt-1 text-xs">
                    <summary className="cursor-pointer font-medium text-danger-600">Show rows that failed</summary>
                    <ul className="mt-1 space-y-0.5 text-muted">
                      {i.errors.slice(0, 50).map((e, k) => (
                        <li key={k}>{e.row ? `Row ${e.row}: ` : ''}{e.message}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <ImportModal open={importing} onClose={() => setImporting(false)} statementId={s.id} onDone={refresh} />
      <MatchDrawer line={matching} statementId={s.id} currency={cur} onClose={() => setMatching(null)} onMatch={(tx) => matching && match.mutate({ line: matching.id, tx })} busy={match.isPending} />
      <ConfirmDialog
        open={confirm === 'complete'}
        onClose={() => setConfirm(null)}
        onConfirm={() => complete.mutate()}
        loading={complete.isPending}
        tone="primary"
        title="Complete this reconciliation?"
        description={`The account will be marked reconciled to ${formatDate(s.period_end)} at ${formatMoney(s.closing_balance, cur)}. Matched transactions can’t be reversed until the statement is reopened.`}
        confirmLabel="Complete"
      />
      <ConfirmDialog
        open={confirm === 'reopen'}
        onClose={() => setConfirm(null)}
        onConfirm={(reason) => reopen.mutate(reason)}
        loading={reopen.isPending}
        title="Reopen this statement?"
        description="Matches can be changed again. The reason is saved in the audit log."
        confirmLabel="Reopen"
        requireReason
      />
    </>
  )
}

// ------------------------------------------------------------------ manual match

function MatchDrawer({ line, statementId, currency, onClose, onMatch, busy }: { line: Line | null; statementId: number; currency: string; onClose: () => void; onMatch: (tx: number) => void; busy: boolean }) {
  const [search, setSearch] = useState('')
  const [sameAmount, setSameAmount] = useState(true)
  useEffect(() => {
    setSearch('')
    setSameAmount(true)
  }, [line?.id])
  const q = useQuery({
    queryKey: ['statement', statementId, 'candidates', line?.id, search, sameAmount],
    queryFn: () => api.get<TxRef[]>(`/statements/${statementId}/candidates`, { search, amount: sameAmount && line ? line.amount.replace('-', '') : undefined }),
    enabled: !!line,
  })

  return (
    <Drawer open={!!line} onClose={onClose} title="Match statement line" width="max-w-lg">
      {line && (
        <div className="space-y-5">
          <div className="rounded-xl bg-surface-2 p-4">
            <p className="text-xs text-muted">{formatDate(line.date)}</p>
            <p className="mt-0.5 font-semibold text-ink">{line.description || '—'}</p>
            <Amount value={line.amount} currency={currency} colored className="mt-1 block text-lg font-bold" />
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search reference or description" className="h-10 w-full rounded-lg border border-line bg-surface pr-3 pl-9 text-sm text-ink focus:border-primary-500 focus:outline-none" />
            </div>
            <label className="flex items-center gap-2 text-sm text-ink-2">
              <input type="checkbox" checked={sameAmount} onChange={(e) => setSameAmount(e.target.checked)} className="size-4 rounded border-line" /> Same amount only
            </label>
          </div>
          {q.isLoading ? (
            <PageLoader />
          ) : q.error ? (
            <ErrorState error={q.error} onRetry={() => void q.refetch()} />
          ) : !q.data?.length ? (
            <EmptyState title="No unmatched transactions" description="Nothing in this account within 30 days of the statement fits. If the payment isn’t recorded yet, record it, then match it." />
          ) : (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {q.data.map((t) => {
                const fits = signed(t) === line.amount || (t.direction === 'in' && t.amount === line.amount)
                return (
                  <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{t.description || t.reference}</p>
                      <p className="text-xs text-muted">{t.reference} · {formatDate(t.date)}</p>
                    </div>
                    <Amount value={signed(t)} currency={currency} colored className={cn('text-sm font-semibold', !fits && 'opacity-60')} />
                    <Button size="xs" disabled={busy || !fits} onClick={() => onMatch(t.id)} title={fits ? undefined : 'Amounts must be equal'}>Match</Button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </Drawer>
  )
}

// ------------------------------------------------------------------ CSV import

interface Preview {
  headers: string[]
  sample: string[][]
  delimiter: string
  parsed: { row: number; date: string; amount: string; description: string | null; reference: string | null }[]
  valid_rows: number
  errors: { row: number; message: string }[]
  error_count: number
}

const DATE_FORMATS = [
  { value: 'Y-m-d', label: '2026-03-31' },
  { value: 'd/m/Y', label: '31/03/2026' },
  { value: 'm/d/Y', label: '03/31/2026' },
  { value: 'd.m.Y', label: '31.03.2026' },
  { value: 'd-m-Y', label: '31-03-2026' },
  { value: 'Y/m/d', label: '2026/03/31' },
]

type Mapping = { has_header: boolean; date: string; description: string; reference: string; amount: string; debit: string; credit: string; date_format: string; decimal: '.' | ','; invert: boolean; mode: 'single' | 'split' }

function guess(headers: string[]): Partial<Mapping> {
  const find = (...words: string[]) => {
    const i = headers.findIndex((h) => words.some((w) => h.toLowerCase().includes(w)))
    return i >= 0 ? String(i) : ''
  }
  const debit = find('debit', 'withdrawal', 'out')
  const credit = find('credit', 'deposit', 'in')
  const amount = find('amount', 'montant', 'value')
  return {
    date: find('date', 'posted'),
    description: find('description', 'details', 'narrative', 'libell', 'memo', 'payee'),
    reference: find('reference', 'ref', 'check'),
    amount,
    debit,
    credit,
    mode: !amount && debit && credit ? 'split' : 'single',
  }
}

function ImportModal({ open, onClose, statementId, onDone }: { open: boolean; onClose: () => void; statementId: number; onDone: () => void }) {
  const toast = useToast()
  const [file, setFile] = useState<File | null>(null)
  const [m, setM] = useState<Mapping>({ has_header: true, date: '', description: '', reference: '', amount: '', debit: '', credit: '', date_format: 'Y-m-d', decimal: '.', invert: false, mode: 'single' })
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) {
      setFile(null)
      setPreview(null)
    }
  }, [open])

  const body = (mapping: boolean) => {
    const fd = new FormData()
    if (file) fd.append('file', file)
    fd.append('mapping[has_header]', m.has_header ? '1' : '0')
    if (mapping) {
      fd.append('mapping[date]', m.date)
      fd.append('mapping[date_format]', m.date_format)
      fd.append('mapping[decimal]', m.decimal)
      fd.append('mapping[invert]', m.invert ? '1' : '0')
      if (m.description) fd.append('mapping[description]', m.description)
      if (m.reference) fd.append('mapping[reference]', m.reference)
      if (m.mode === 'single') fd.append('mapping[amount]', m.amount)
      else {
        if (m.debit) fd.append('mapping[debit]', m.debit)
        if (m.credit) fd.append('mapping[credit]', m.credit)
      }
    }
    return fd
  }

  const mappingReady = m.date !== '' && (m.mode === 'single' ? m.amount !== '' : m.debit !== '' || m.credit !== '')

  const runPreview = async (withMapping: boolean) => {
    if (!file) return
    setBusy(true)
    try {
      const r = await api.post<Preview>(`/statements/${statementId}/import/preview`, body(withMapping))
      setPreview(r.data)
      if (!withMapping) setM((x) => ({ ...x, ...guess(r.data.headers) }))
    } catch (e) {
      toast.error(e)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (file) void runPreview(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, m.has_header])

  useEffect(() => {
    if (file && preview && mappingReady) void runPreview(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.date, m.amount, m.debit, m.credit, m.description, m.reference, m.date_format, m.decimal, m.invert, m.mode])

  const doImport = async () => {
    setBusy(true)
    try {
      const r = await api.post<{ rows_imported: number }>(`/statements/${statementId}/import`, body(true))
      toast.success(r.message ?? 'Imported')
      onDone()
      onClose()
    } catch (e) {
      toast.error(e)
    } finally {
      setBusy(false)
    }
  }

  const cols = preview?.headers.map((h, i) => ({ value: String(i), label: h || `Column ${i + 1}` })) ?? []
  const sel = 'h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-primary-500 focus:outline-none'
  const Field = ({ label, k, optional }: { label: string; k: keyof Mapping; optional?: boolean }) => (
    <label className="text-sm font-medium text-ink-2">
      {label}
      <select className={cn(sel, 'mt-1.5')} value={m[k] as string} onChange={(e) => setM({ ...m, [k]: e.target.value })}>
        <option value="">{optional ? 'Not in file' : 'Choose column…'}</option>
        {cols.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
      </select>
    </label>
  )

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Import statement lines"
      description="CSV export from your bank, up to 2 MB and 5,000 rows. Lines already imported for this account are skipped."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} disabled={!file || !mappingReady || !preview?.valid_rows} onClick={doImport}>
            Import {preview?.valid_rows ? `${preview.valid_rows} rows` : ''}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line p-6 text-center transition hover:border-primary-500/50 hover:bg-surface-2">
          <FileUp className="size-6 text-muted" />
          <span className="text-sm font-semibold text-ink">{file ? file.name : 'Choose a CSV file'}</span>
          <span className="text-xs text-muted">Columns are detected automatically; check them below.</span>
          <input type="file" accept=".csv,text/csv,text/plain" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>

        {preview && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Date column" k="date" />
              <label className="text-sm font-medium text-ink-2">
                Date format
                <select className={cn(sel, 'mt-1.5')} value={m.date_format} onChange={(e) => setM({ ...m, date_format: e.target.value })}>
                  {DATE_FORMATS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                </select>
              </label>
              <Field label="Description column" k="description" optional />
              <Field label="Reference column" k="reference" optional />
              <div className="sm:col-span-2">
                <p className="text-sm font-medium text-ink-2">Amounts</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {(['single', 'split'] as const).map((mode) => (
                    <button key={mode} type="button" onClick={() => setM({ ...m, mode })} className={cn('rounded-lg border px-3 py-1.5 text-sm font-medium', m.mode === mode ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300' : 'border-line text-ink-2')}>
                      {mode === 'single' ? 'One signed amount column' : 'Separate debit and credit columns'}
                    </button>
                  ))}
                </div>
              </div>
              {m.mode === 'single' ? <Field label="Amount column" k="amount" /> : (<><Field label="Money out (debit) column" k="debit" optional /><Field label="Money in (credit) column" k="credit" optional /></>)}
              <label className="text-sm font-medium text-ink-2">
                Decimal separator
                <select className={cn(sel, 'mt-1.5')} value={m.decimal} onChange={(e) => setM({ ...m, decimal: e.target.value as '.' | ',' })}>
                  <option value=".">1,234.56</option>
                  <option value=",">1.234,56</option>
                </select>
              </label>
              <div className="flex flex-col justify-end gap-2 text-sm text-ink-2 sm:col-span-2">
                <label className="flex items-center gap-2"><input type="checkbox" checked={m.has_header} onChange={(e) => setM({ ...m, has_header: e.target.checked })} className="size-4 rounded border-line" /> First row is a header</label>
                {m.mode === 'single' && <label className="flex items-center gap-2"><input type="checkbox" checked={m.invert} onChange={(e) => setM({ ...m, invert: e.target.checked })} className="size-4 rounded border-line" /> My bank shows money out as positive (flip signs)</label>}
              </div>
            </div>

            {mappingReady && (
              <div>
                <p className="mb-2 text-sm font-semibold text-ink">
                  Preview <span className="font-normal text-muted">· {preview.valid_rows} rows can be imported{preview.error_count ? `, ${preview.error_count} can’t be read` : ''}</span>
                </p>
                <div className="overflow-x-auto rounded-lg border border-line">
                  <table className="w-full text-sm">
                    <thead><tr className="bg-surface-2 text-xs text-muted"><th className="px-3 py-2 text-left">Row</th><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">Description</th><th className="px-3 py-2 text-right">Amount</th></tr></thead>
                    <tbody className="divide-y divide-line">
                      {preview.parsed.map((r) => (
                        <tr key={r.row}><td className="px-3 py-2 text-muted num">{r.row}</td><td className="px-3 py-2 whitespace-nowrap">{formatDate(r.date)}</td><td className="max-w-56 truncate px-3 py-2">{r.description ?? '—'}</td><td className="px-3 py-2 text-right"><Amount value={r.amount} colored /></td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {preview.errors.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-xs text-danger-600">
                    {preview.errors.slice(0, 8).map((e, i) => <li key={i}>Row {e.row}: {e.message}</li>)}
                    {preview.error_count > 8 && <li>…and {preview.error_count - 8} more</li>}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
