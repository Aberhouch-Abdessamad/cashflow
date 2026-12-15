import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Ban, BookOpen, CheckCircle2, ExternalLink, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { api, ApiError } from '@/lib/api'
import { formatDate, formatDateTime, formatMoney } from '@/lib/format'
import { cn, isoDate, MONEY_REGEX } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { useListParams } from '@/hooks/useListParams'
import { Badge, Button, Card, CardHeader, ConfirmDialog, DataTable, DefinitionList, EmptyState, ErrorState, PageLoader, Pagination, Tabs } from '@/components/ui'
import { DateRangeFilter, SearchInput, Toolbar } from '@/components/shared'
import type { JournalEntry, LedgerAccount } from '@/types'
import { AccountingFrame, fromCents, toCents } from './shared'
import { useLedgerAccounts } from './AccountingPages'

const ORIGIN_LABELS: Record<JournalEntry['origin'], string> = {
  manual: 'Manual',
  transaction: 'From transaction',
  opening_balance: 'Opening balance',
  reversal: 'Reversal',
}

// ------------------------------------------------------------------ list

export function JournalsPage() {
  const { company, can } = useAuth()
  const navigate = useNavigate()
  const [f, setF] = useListParams({ status: '', origin: '', search: '', date_from: '', date_to: '' })
  const q = useQuery({
    queryKey: ['accounting', 'journals', company?.id, f],
    queryFn: () => api.list<JournalEntry>('/accounting/journals', { ...f, per_page: 25 }),
    enabled: !!company?.accounting_enabled,
    placeholderData: (p) => p,
  })

  return (
    <AccountingFrame
      title="Journal entries"
      description="Every posting in the books. Posted entries never change; corrections are reversals."
      actions={can('accounting.manage') && <Button icon={<Plus className="size-4" />} onClick={() => navigate('/app/accounting/journals/new')}>New journal entry</Button>}
    >
      <Card>
        <Tabs
          className="px-5"
          value={f.status}
          onChange={(v) => setF({ status: v })}
          tabs={[
            { value: '', label: 'All' },
            { value: 'draft', label: 'Drafts' },
            { value: 'posted', label: 'Posted' },
            { value: 'reversed', label: 'Reversed' },
            { value: 'void', label: 'Void' },
          ]}
        />
        <Toolbar>
          <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search number, memo or reference" className="lg:w-80" />
          <select
            aria-label="Origin"
            value={f.origin}
            onChange={(e) => setF({ origin: e.target.value })}
            className="h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-primary-500 focus:outline-none"
          >
            <option value="">All origins</option>
            {Object.entries(ORIGIN_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <DateRangeFilter from={f.date_from} to={f.date_to} onChange={(a, b) => setF({ date_from: a, date_to: b })} />
        </Toolbar>
        <DataTable
          rows={q.data?.data}
          loading={q.isLoading}
          error={q.error}
          onRetry={() => void q.refetch()}
          rowKey={(j) => j.id}
          onRowClick={(j) => navigate(`/app/accounting/journals/${j.id}`)}
          empty={<EmptyState icon={<BookOpen className="size-6" />} title="No journal entries" description="Entries appear here as transactions are posted, or when you add a manual entry." />}
          columns={[
            { key: 'date', header: 'Date', cell: (j) => <span className="whitespace-nowrap">{formatDate(j.date)}</span> },
            { key: 'number', header: 'Entry', cell: (j) => <span className="font-semibold text-ink">{j.number}</span> },
            { key: 'memo', header: 'Memo', cell: (j) => <span className="line-clamp-1 max-w-sm text-ink-2">{j.memo || '—'}</span> },
            { key: 'origin', header: 'Origin', hideOnMobile: true, cell: (j) => <span className="text-muted">{ORIGIN_LABELS[j.origin]}</span> },
            { key: 'status', header: 'Status', cell: (j) => <JournalStatus status={j.status} /> },
            { key: 'total', header: 'Amount', align: 'right', cell: (j) => <span className="font-semibold text-ink num">{formatMoney(j.total, j.currency)}</span> },
          ]}
        />
        <Pagination meta={q.data?.meta} onPage={(p) => setF({ page: String(p) })} />
      </Card>
    </AccountingFrame>
  )
}

function JournalStatus({ status }: { status: JournalEntry['status'] }) {
  return status === 'void' ? <Badge>Void</Badge> : status === 'draft' ? <Badge tone="warning" dot>Draft</Badge> : status === 'reversed' ? <Badge dot>Reversed</Badge> : <Badge tone="success" dot>Posted</Badge>
}

// ------------------------------------------------------------------ editor

interface Line {
  key: number
  ledger_account_id: string
  debit: string
  credit: string
  description: string
}

let lineKey = 0
const blank = (): Line => ({ key: ++lineKey, ledger_account_id: '', debit: '', credit: '', description: '' })

export function JournalEditorPage() {
  const { id } = useParams()
  const editing = !!id
  const { company, can } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const qc = useQueryClient()
  const accounts = useLedgerAccounts(true)
  const existing = useQuery({
    queryKey: ['accounting', 'journal', company?.id, id],
    queryFn: () => api.get<JournalEntry>(`/accounting/journals/${id}`),
    enabled: editing && !!company?.accounting_enabled,
  })

  const [date, setDate] = useState(isoDate())
  const [memo, setMemo] = useState('')
  const [reference, setReference] = useState('')
  const [lines, setLines] = useState<Line[]>(() => [blank(), blank()])
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    const e = existing.data
    if (!e) return
    setDate(e.date)
    setMemo(e.memo ?? '')
    setReference(e.reference ?? '')
    setLines(
      (e.lines ?? []).map((l) => ({
        key: ++lineKey,
        ledger_account_id: String(l.ledger_account_id),
        debit: l.debit !== '0.00' ? l.debit : '',
        credit: l.credit !== '0.00' ? l.credit : '',
        description: l.description ?? '',
      })),
    )
  }, [existing.data])

  const totals = useMemo(() => {
    const dr = lines.reduce((s, l) => s + (MONEY_REGEX.test(l.debit) ? toCents(l.debit) : 0n), 0n)
    const cr = lines.reduce((s, l) => s + (MONEY_REGEX.test(l.credit) ? toCents(l.credit) : 0n), 0n)
    return { dr, cr, diff: dr - cr }
  }, [lines])
  const balanced = totals.dr > 0n && totals.diff === 0n

  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))

  const validate = () => {
    const errs: Record<string, string> = {}
    if (!date) errs.date = 'Choose a date'
    lines.forEach((l, i) => {
      if (!l.ledger_account_id) errs[`lines.${i}.ledger_account_id`] = 'Choose an account'
      const hasDr = l.debit !== ''
      const hasCr = l.credit !== ''
      if (hasDr && !MONEY_REGEX.test(l.debit)) errs[`lines.${i}.debit`] = 'Invalid amount'
      if (hasCr && !MONEY_REGEX.test(l.credit)) errs[`lines.${i}.credit`] = 'Invalid amount'
      if (hasDr === hasCr) errs[`lines.${i}.debit`] = 'Enter a debit or a credit'
    })
    if (lines.length < 2) errs.lines = 'Add at least two lines'
    else if (!balanced) errs.lines = 'Debits and credits must be equal'
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const save = useMutation({
    mutationFn: (post: boolean) => {
      const body = {
        date,
        memo: memo || null,
        reference: reference || null,
        post,
        lines: lines.map((l) => ({ ledger_account_id: Number(l.ledger_account_id), debit: l.debit || null, credit: l.credit || null, description: l.description || null })),
      }
      return editing ? api.put<JournalEntry>(`/accounting/journals/${id}`, body) : api.post<JournalEntry>('/accounting/journals', body)
    },
    onSuccess: async (r, post) => {
      // Editing saves the draft; posting it is a second, separate call.
      let entry = r.data
      if (editing && post) entry = (await api.post<JournalEntry>(`/accounting/journals/${id}/post`)).data
      toast.success(post ? `Entry ${entry.number} posted.` : (r.message ?? 'Draft saved.'))
      void qc.invalidateQueries({ queryKey: ['accounting'] })
      navigate(`/app/accounting/journals/${entry.id}`)
    },
    onError: (e) => {
      if (e instanceof ApiError && Object.keys(e.errors).length) {
        setErrors(Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k, v[0]])))
        toast.error(e.message)
      } else toast.error(e)
    },
  })

  if (editing && existing.isLoading) return <PageLoader />
  if (editing && existing.data && existing.data.status !== 'draft') {
    return (
      <AccountingFrame title={`Entry ${existing.data.number}`}>
        <Card><EmptyState title="This entry can’t be edited" description="Only drafts can be edited. Reverse a posted entry to correct it." action={<Button onClick={() => navigate(`/app/accounting/journals/${id}`)}>Open entry</Button>} /></Card>
      </AccountingFrame>
    )
  }

  const options = (accounts.data ?? []) as LedgerAccount[]
  const cur = company?.currency
  const inputCls = (err?: string) =>
    cn('h-10 w-full rounded-lg border bg-surface px-3 text-sm text-ink focus:ring-4 focus:ring-primary-500/10 focus:outline-none', err ? 'border-danger-500' : 'border-line focus:border-primary-500')

  return (
    <AccountingFrame title={editing ? `Edit ${existing.data?.number ?? 'draft'}` : 'New journal entry'} description="Each line is either a debit or a credit. The entry can be posted once both sides are equal.">
      <Link to="/app/accounting/journals" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> Journal entries
      </Link>
      <Card>
        <div className="grid gap-4 border-b border-line p-5 sm:grid-cols-3">
          <label className="text-sm font-medium text-ink-2">
            Date <span className="text-danger-500">*</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cn(inputCls(errors.date), 'mt-1.5')} />
            {errors.date && <span className="mt-1 block text-xs text-danger-600">{errors.date}</span>}
          </label>
          <label className="text-sm font-medium text-ink-2">
            Reference
            <input value={reference} maxLength={64} onChange={(e) => setReference(e.target.value)} className={cn(inputCls(), 'mt-1.5')} />
          </label>
          <label className="text-sm font-medium text-ink-2 sm:col-span-3">
            Memo
            <input value={memo} maxLength={250} onChange={(e) => setMemo(e.target.value)} placeholder="What is this entry for?" className={cn(inputCls(), 'mt-1.5')} />
          </label>
        </div>

        <div className="scrollbar-thin overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-2 text-xs text-muted">
                <th className="h-10 w-10 px-3 text-left font-semibold">#</th>
                <th className="h-10 px-3 text-left font-semibold">Account</th>
                <th className="h-10 px-3 text-left font-semibold">Description</th>
                <th className="h-10 w-36 px-3 text-right font-semibold">Debit</th>
                <th className="h-10 w-36 px-3 text-right font-semibold">Credit</th>
                <th className="h-10 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {lines.map((l, i) => (
                <tr key={l.key} className="align-top">
                  <td className="px-3 py-2.5 text-muted num">{i + 1}</td>
                  <td className="px-3 py-2">
                    <select
                      aria-label={`Account for line ${i + 1}`}
                      value={l.ledger_account_id}
                      onChange={(e) => update(l.key, { ledger_account_id: e.target.value })}
                      className={inputCls(errors[`lines.${i}.ledger_account_id`])}
                    >
                      <option value="">Choose account…</option>
                      {(['asset', 'liability', 'equity', 'revenue', 'expense'] as const).map((t) => (
                        <optgroup key={t} label={t[0].toUpperCase() + t.slice(1)}>
                          {options.filter((a) => a.type === t).map((a) => (
                            <option key={a.id} value={a.id}>{a.code} {a.name}</option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    {errors[`lines.${i}.ledger_account_id`] && <span className="mt-1 block text-xs text-danger-600">{errors[`lines.${i}.ledger_account_id`]}</span>}
                  </td>
                  <td className="px-3 py-2">
                    <input aria-label={`Description for line ${i + 1}`} value={l.description} maxLength={250} onChange={(e) => update(l.key, { description: e.target.value })} className={inputCls()} />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      aria-label={`Debit for line ${i + 1}`}
                      inputMode="decimal"
                      value={l.debit}
                      onChange={(e) => update(l.key, { debit: e.target.value.trim(), credit: e.target.value.trim() ? '' : l.credit })}
                      className={cn(inputCls(errors[`lines.${i}.debit`]), 'text-right num')}
                      placeholder="0.00"
                    />
                    {errors[`lines.${i}.debit`] && <span className="mt-1 block text-xs text-danger-600">{errors[`lines.${i}.debit`]}</span>}
                  </td>
                  <td className="px-3 py-2">
                    <input
                      aria-label={`Credit for line ${i + 1}`}
                      inputMode="decimal"
                      value={l.credit}
                      onChange={(e) => update(l.key, { credit: e.target.value.trim(), debit: e.target.value.trim() ? '' : l.debit })}
                      className={cn(inputCls(errors[`lines.${i}.credit`]), 'text-right num')}
                      placeholder="0.00"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <button
                      type="button"
                      disabled={lines.length <= 2}
                      onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                      className="rounded-lg p-2 text-muted transition hover:bg-surface-2 hover:text-danger-600 disabled:opacity-30"
                      aria-label={`Remove line ${i + 1}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-line bg-surface-2 font-semibold text-ink">
                <td colSpan={3} className="px-3 py-3">
                  <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setLines((ls) => [...ls, blank()])}>Add line</Button>
                </td>
                <td className="px-3 py-3 text-right num">{formatMoney(fromCents(totals.dr), cur)}</td>
                <td className="px-3 py-3 text-right num">{formatMoney(fromCents(totals.cr), cur)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t border-line p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className={cn('flex items-center gap-2 text-sm font-medium', balanced ? 'text-success-600' : 'text-warning-600')} role="status">
            {balanced ? <CheckCircle2 className="size-4" /> : null}
            {balanced ? 'Balanced' : totals.dr === 0n && totals.cr === 0n ? 'Enter amounts' : `Out of balance by ${formatMoney(fromCents(totals.diff < 0n ? -totals.diff : totals.diff), cur)}`}
            {errors.lines && <span className="text-danger-600">· {errors.lines}</span>}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" loading={save.isPending && save.variables === false} disabled={save.isPending} onClick={() => validate() && save.mutate(false)}>
              Save draft
            </Button>
            {can('accounting.post') && (
              <Button loading={save.isPending && save.variables === true} disabled={save.isPending || !balanced} onClick={() => validate() && save.mutate(true)}>
                Post entry
              </Button>
            )}
          </div>
        </div>
      </Card>
    </AccountingFrame>
  )
}

// ------------------------------------------------------------------ detail

export function JournalDetailPage() {
  const { id } = useParams()
  const { company, can } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const qc = useQueryClient()
  const [confirm, setConfirm] = useState<null | 'post' | 'reverse' | 'void'>(null)
  const q = useQuery({
    queryKey: ['accounting', 'journal', company?.id, id],
    queryFn: () => api.get<JournalEntry>(`/accounting/journals/${id}`),
    enabled: !!company?.accounting_enabled,
  })
  const act = useMutation({
    mutationFn: ({ action, reason }: { action: 'post' | 'reverse' | 'void'; reason?: string }) => api.post<JournalEntry>(`/accounting/journals/${id}/${action}`, reason ? { reason } : undefined),
    onSuccess: (r, v) => {
      toast.success(r.message ?? 'Done')
      setConfirm(null)
      void qc.invalidateQueries({ queryKey: ['accounting'] })
      if (v.action === 'reverse' && r.data?.id) navigate(`/app/accounting/journals/${r.data.id}`)
    },
    onError: (e) => toast.error(e),
  })

  const e = q.data
  const cur = e?.currency
  const sourceLink = e?.source
    ? e.source.type === 'transaction'
      ? `/app/transactions/${e.source.id}`
      : e.source.type === 'account'
        ? `/app/accounts/${e.source.id}`
        : `/app/expenses/${e.source.id}`
    : null

  return (
    <AccountingFrame
      title={e ? `Entry ${e.number}` : 'Journal entry'}
      description={e?.memo ?? undefined}
      actions={
        e && (
          <>
            {e.status === 'draft' && e.origin === 'manual' && can('accounting.manage') && (
              <>
                <Button variant="ghost" icon={<Ban className="size-4" />} onClick={() => setConfirm('void')}>Void</Button>
                <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => navigate(`/app/accounting/journals/${e.id}/edit`)}>Edit</Button>
              </>
            )}
            {e.status === 'draft' && can('accounting.post') && <Button icon={<CheckCircle2 className="size-4" />} onClick={() => setConfirm('post')}>Post</Button>}
            {e.status === 'posted' && e.origin === 'manual' && can('accounting.post') && !e.reversal_of && (
              <Button variant="secondary" icon={<RotateCcw className="size-4" />} onClick={() => setConfirm('reverse')}>Reverse</Button>
            )}
          </>
        )
      }
    >
      <Link to="/app/accounting/journals" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> Journal entries
      </Link>
      {q.error ? (
        <Card><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Card>
      ) : !e ? (
        <PageLoader />
      ) : (
        <div className="grid gap-6 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader title="Lines" action={<JournalStatus status={e.status} />} />
            <div className="scrollbar-thin overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-line bg-surface-2 text-xs text-muted">
                    <th className="h-9 px-5 text-left font-semibold">Account</th>
                    <th className="h-9 px-4 text-left font-semibold">Description</th>
                    <th className="h-9 px-4 text-right font-semibold">Debit</th>
                    <th className="h-9 px-5 text-right font-semibold">Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {e.lines?.map((l) => (
                    <tr key={l.id}>
                      <td className={cn('px-5 py-3', l.credit !== '0.00' && 'pl-10')}>
                        {l.account ? (
                          <Link to={`/app/accounting/ledger/${l.account.id}`} className="font-medium text-ink hover:text-primary-600 hover:underline">
                            <span className="mr-2 text-muted num">{l.account.code}</span>
                            {l.account.name}
                          </Link>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-3 text-ink-2">{l.description || '—'}</td>
                      <td className="px-4 py-3 text-right num">{l.debit !== '0.00' ? formatMoney(l.debit, cur) : ''}</td>
                      <td className="px-5 py-3 text-right num">{l.credit !== '0.00' ? formatMoney(l.credit, cur) : ''}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-line font-bold text-ink">
                    <td className="px-5 py-3" colSpan={2}>Total</td>
                    <td className="px-4 py-3 text-right num">{formatMoney(e.total, cur)}</td>
                    <td className="px-5 py-3 text-right num">{formatMoney(e.total, cur)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>
          <Card>
            <CardHeader title="Details" />
            <div className="p-5">
              <DefinitionList
                items={[
                  { label: 'Date', value: formatDate(e.date) },
                  { label: 'Origin', value: ORIGIN_LABELS[e.origin] },
                  ...(sourceLink ? [{ label: 'Source record', value: <Link to={sourceLink} className="inline-flex items-center gap-1 font-medium text-primary-600 hover:underline">Open <ExternalLink className="size-3.5" /></Link> }] : []),
                  ...(e.reference ? [{ label: 'Reference', value: e.reference }] : []),
                  ...(e.reversal_of ? [{ label: 'Reverses', value: <Link to={`/app/accounting/journals/${e.reversal_of.id}`} className="font-medium text-primary-600 hover:underline">{e.reversal_of.number}</Link> }] : []),
                  ...(e.reversed_by ? [{ label: 'Reversed by', value: <Link to={`/app/accounting/journals/${e.reversed_by.id}`} className="font-medium text-primary-600 hover:underline">{e.reversed_by.number}</Link> }] : []),
                  ...(e.reversal_reason ? [{ label: 'Reversal reason', value: e.reversal_reason }] : []),
                  { label: 'Created by', value: e.created_by ?? 'System' },
                  ...(e.posted_at ? [{ label: 'Posted', value: `${formatDateTime(e.posted_at)}${e.posted_by ? ` by ${e.posted_by}` : ''}` }] : []),
                ]}
              />
              {e.origin !== 'manual' && e.status === 'posted' && (
                <p className="mt-4 rounded-lg bg-surface-2 p-3 text-xs text-muted">This entry was created automatically. To correct it, reverse the source transaction so the account balance stays in step.</p>
              )}
            </div>
          </Card>
        </div>
      )}
      <ConfirmDialog
        open={confirm === 'post'}
        onClose={() => setConfirm(null)}
        onConfirm={() => act.mutate({ action: 'post' })}
        loading={act.isPending}
        title={`Post ${e?.number ?? ''}?`}
        description="Posted entries can’t be edited. To correct one later, you’ll post a reversing entry."
        confirmLabel="Post entry"
        tone="primary"
      />
      <ConfirmDialog
        open={confirm === 'reverse'}
        onClose={() => setConfirm(null)}
        onConfirm={(reason) => act.mutate({ action: 'reverse', reason })}
        loading={act.isPending}
        title={`Reverse ${e?.number ?? ''}?`}
        description="A new entry with debits and credits swapped is posted today. Both stay in the ledger."
        confirmLabel="Reverse entry"
        requireReason
      />
      <ConfirmDialog
        open={confirm === 'void'}
        onClose={() => setConfirm(null)}
        onConfirm={() => act.mutate({ action: 'void' })}
        loading={act.isPending}
        title={`Void draft ${e?.number ?? ''}?`}
        description="The draft is kept for the record but can never be posted."
        confirmLabel="Void draft"
      />
    </AccountingFrame>
  )
}
