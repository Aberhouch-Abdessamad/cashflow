import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ExternalLink, Paperclip, Plus, RotateCcw, Scale } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDate, formatMoney } from '@/lib/format'
import { useAuth } from '@/context/AuthContext'
import { useListParams } from '@/hooks/useListParams'
import { useAccounts, useCategories } from '@/hooks/useLookups'
import { Badge, Button, Card, ConfirmDialog, DataTable, DefinitionList, Drawer, EmptyState, Pagination, Select, StatCard, StatusBadge, Tabs, type Column } from '@/components/ui'
import { Amount, ColorDot, DateRangeFilter, PageHeader, SearchInput, Toolbar } from '@/components/shared'
import type { Transaction, Transfer } from '@/types'
import { TransactionFormModal } from './TransactionFormModal'
import { TransferModal } from './TransferModal'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useToast } from '@/context/ToastContext'

const DEFAULTS = { search: '', type: '', account_id: '', category_id: '', status: '', date_from: '', date_to: '', view: 'transactions', sort: 'date', direction_sort: 'desc' }

export default function TransactionsPage() {
  const { company, can } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [f, setF] = useListParams(DEFAULTS)
  const [modal, setModal] = useState<null | 'new' | 'transfer'>(null)
  const [selected, setSelected] = useState<Transaction | null>(null)
  const { data: accounts } = useAccounts()
  const { data: categories } = useCategories()

  useEffect(() => {
    if (searchParams.get('new')) setModal('new')
    if (searchParams.get('transfer')) setModal('transfer')
    if (searchParams.get('new') || searchParams.get('transfer')) {
      const next = new URLSearchParams(searchParams)
      next.delete('new')
      next.delete('transfer')
      setSearchParams(next, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['transactions', company?.id, f],
    queryFn: () => api.list<Transaction, { summary: { income: string; expense: string; net: string } }>('/transactions', { ...f, view: undefined, per_page: 20 }),
    enabled: f.view === 'transactions',
    placeholderData: (prev) => prev,
  })

  const columns: Column<Transaction>[] = [
    { key: 'date', header: 'Date', sortKey: 'date', cell: (t) => <span className="whitespace-nowrap text-ink-2">{formatDate(t.date)}</span> },
    {
      key: 'desc',
      header: 'Description',
      cell: (t) => (
        <div className="max-w-xs min-w-0">
          <p className={`truncate font-medium text-ink ${t.status === 'reversed' ? 'line-through opacity-60' : ''}`}>
            {t.description || t.category?.name || t.reference}
          </p>
          <p className="flex items-center gap-1.5 text-xs text-muted">
            {t.reference}
            {!!t.attachments_count && <Paperclip className="size-3" />}
            {t.customer && ` · ${t.customer.name}`}
            {t.supplier && ` · ${t.supplier.name}`}
          </p>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      hideOnMobile: true,
      cell: (t) => (t.category ? <span className="inline-flex items-center gap-2"><ColorDot color={t.category.color} />{t.category.name}</span> : <span className="text-muted">—</span>),
    },
    { key: 'account', header: 'Account', hideOnMobile: true, cell: (t) => t.account?.name },
    {
      key: 'type',
      header: 'Type',
      hideOnMobile: true,
      cell: (t) => (
        <div className="flex items-center gap-1.5">
          <Badge tone={t.type === 'income' ? 'success' : t.type === 'expense' ? 'danger' : t.type === 'transfer' ? 'primary' : 'neutral'}>{t.type}</Badge>
          {t.status === 'reversed' && <StatusBadge status="reversed" />}
        </div>
      ),
    },
    { key: 'amount', header: 'Amount', align: 'right', sortKey: 'amount', cell: (t) => <Amount value={t.amount} direction={t.direction} currency={t.account?.currency} colored className="font-semibold" /> },
  ]

  const s = data?.meta.summary
  return (
    <>
      <PageHeader
        title="Transactions"
        description="Every movement of money, recorded as an immutable ledger entry."
        actions={
          <>
            {can('transfers.create') && <Button variant="secondary" icon={<ArrowLeftRight className="size-4" />} onClick={() => setModal('transfer')}>Transfer</Button>}
            {can('transactions.create') && <Button icon={<Plus className="size-4" />} onClick={() => setModal('new')}>Record transaction</Button>}
          </>
        }
      />

      {f.view === 'transactions' && s && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <StatCard label="Income" value={formatMoney(s.income, company?.currency)} icon={<ArrowDownLeft />} tone="success" hint="Matching the filters below" />
          <StatCard label="Expenses" value={formatMoney(s.expense, company?.currency)} icon={<ArrowUpRight />} tone="danger" hint="Matching the filters below" />
          <StatCard label="Net" value={<Amount value={s.net} currency={company?.currency} colored />} icon={<Scale />} tone="primary" hint="Income minus expenses" />
        </div>
      )}

      <Card>
        <Tabs
          className="px-5"
          value={f.view === 'transfers' ? 'transfers' : f.type === 'income' ? 'income' : f.type === 'expense' ? 'expense' : 'all'}
          onChange={(v) => (v === 'transfers' ? setF({ view: 'transfers' }) : setF({ view: 'transactions', type: v === 'all' ? '' : v }))}
          tabs={[
            { value: 'all', label: 'All' },
            { value: 'income', label: 'Income' },
            { value: 'expense', label: 'Expenses' },
            { value: 'transfers', label: 'Transfers' },
          ]}
        />
        {f.view === 'transactions' ? (
          <>
            <Toolbar>
              <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search reference or description" className="lg:w-72" />
              <div className="grid flex-1 grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                {f.type !== 'income' && f.type !== 'expense' && (
                  <Select value={f.type} onChange={(e) => setF({ type: e.target.value })} placeholder="All types" options={['income', 'expense', 'transfer', 'adjustment', 'reversal'].map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))} />
                )}
                <Select value={f.account_id} onChange={(e) => setF({ account_id: e.target.value })} placeholder="All accounts" options={(accounts ?? []).map((a) => ({ value: String(a.id), label: a.name }))} />
                <Select value={f.category_id} onChange={(e) => setF({ category_id: e.target.value })} placeholder="All categories" options={(categories ?? []).map((c) => ({ value: String(c.id), label: `${c.name} (${c.type})` }))} />
                <Select value={f.status} onChange={(e) => setF({ status: e.target.value })} placeholder="Any status" options={[{ value: 'posted', label: 'Posted' }, { value: 'reversed', label: 'Reversed' }]} />
              </div>
              <DateRangeFilter from={f.date_from} to={f.date_to} onChange={(a, b) => setF({ date_from: a, date_to: b })} />
            </Toolbar>
            <DataTable
              columns={columns}
              rows={data?.data}
              loading={isLoading}
              error={error}
              onRetry={() => void refetch()}
              rowKey={(t) => t.id}
              onRowClick={setSelected}
              sort={{ key: f.sort, dir: f.direction_sort as 'asc' | 'desc' }}
              onSort={(x) => setF({ sort: x.key, direction_sort: x.dir })}
              empty={<EmptyState title="No transactions found" description="Try changing the filters, or record your first transaction." action={can('transactions.create') ? <Button size="sm" onClick={() => setModal('new')}>Record transaction</Button> : undefined} />}
            />
            <Pagination meta={data?.meta} onPage={(p) => setF({ page: String(p) })} />
          </>
        ) : (
          <TransfersTable />
        )}
      </Card>

      <TransactionDrawer transaction={selected} onClose={() => setSelected(null)} onOpen={(t) => navigate(`/app/transactions/${t.id}`)} />
      <TransactionFormModal open={modal === 'new'} onClose={() => setModal(null)} />
      <TransferModal open={modal === 'transfer'} onClose={() => setModal(null)} />
    </>
  )
}

function TransfersTable() {
  const { company, can } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [reversing, setReversing] = useState<Transfer | null>(null)
  const { data, isLoading, error } = useQuery({
    queryKey: ['transfers', company?.id, page],
    queryFn: () => api.list<Transfer>('/transfers', { page }),
  })
  const reverse = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) => api.post(`/transfers/${id}/reverse`, { reason }),
    onSuccess: (r) => {
      toast.success(r.message ?? 'Transfer reversed')
      ;['transfers', 'transactions', 'accounts', 'dashboard'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }))
      setReversing(null)
    },
    onError: (e) => toast.error(e),
  })
  return (
    <>
      <DataTable
        rows={data?.data}
        loading={isLoading}
        error={error}
        rowKey={(t) => t.id}
        empty={<EmptyState icon={<ArrowLeftRight className="size-6" />} title="No transfers yet" description="Move money between your accounts with the Transfer button." />}
        columns={[
          { key: 'date', header: 'Date', cell: (t) => formatDate(t.date) },
          { key: 'ref', header: 'Reference', cell: (t) => <span className="font-medium text-ink">{t.reference}</span> },
          { key: 'route', header: 'From → To', cell: (t) => <span>{t.from_account?.name} <span className="text-muted">→</span> {t.to_account?.name}</span> },
          { key: 'desc', header: 'Description', hideOnMobile: true, cell: (t) => t.description ?? '—' },
          { key: 'status', header: 'Status', cell: (t) => <StatusBadge status={t.status} /> },
          { key: 'amount', header: 'Amount', align: 'right', cell: (t) => <Amount value={t.amount} currency={t.from_account?.currency} className="font-semibold text-ink" /> },
          {
            key: 'actions',
            header: '',
            align: 'right',
            cell: (t) =>
              can('transactions.reverse') && t.status === 'completed' ? (
                <Button size="xs" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => setReversing(t)}>Reverse</Button>
              ) : null,
          },
        ]}
      />
      <Pagination meta={data?.meta} onPage={setPage} />
      <ConfirmDialog
        open={!!reversing}
        onClose={() => setReversing(null)}
        onConfirm={(reason) => reversing && reverse.mutate({ id: reversing.id, reason })}
        loading={reverse.isPending}
        title={`Reverse transfer ${reversing?.reference ?? ''}?`}
        description="Both legs are reversed with offsetting ledger entries. The original entries stay in history."
        confirmLabel="Reverse transfer"
        requireReason
      />
    </>
  )
}

/** Quick look at a ledger entry without leaving the list. Actions live on the full page. */
function TransactionDrawer({ transaction: t, onClose, onOpen }: { transaction: Transaction | null; onClose: () => void; onOpen: (t: Transaction) => void }) {
  return (
    <Drawer
      open={!!t}
      onClose={onClose}
      title={t?.reference ?? ''}
      width="max-w-md"
      footer={
        t && (
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>Close</Button>
            <Button iconRight={<ExternalLink className="size-4" />} onClick={() => onOpen(t)}>Open full details</Button>
          </div>
        )
      }
    >
      {t && (
        <div className="space-y-6">
          <div className="rounded-xl bg-surface-2 p-5 text-center">
            <p className="text-sm font-medium text-muted capitalize">{t.type}</p>
            <p className={`mt-1 text-3xl font-bold tracking-tight num ${t.status === 'reversed' ? 'line-through opacity-60' : ''}`}>
              <Amount value={t.amount} direction={t.direction} currency={t.account?.currency} colored />
            </p>
            <p className="mt-2 text-sm text-ink-2">{t.description || t.category?.name || '—'}</p>
            {t.status === 'reversed' && <div className="mt-3"><StatusBadge status="reversed" /></div>}
          </div>
          <DefinitionList
            items={[
              { label: 'Date', value: formatDate(t.date) },
              { label: 'Account', value: t.account?.name ?? '—' },
              { label: 'Category', value: t.category ? <span className="inline-flex items-center gap-2"><ColorDot color={t.category.color} />{t.category.name}</span> : '—' },
              ...(t.customer ? [{ label: 'Customer', value: t.customer.name }] : []),
              ...(t.supplier ? [{ label: 'Supplier', value: t.supplier.name }] : []),
              ...(t.department ? [{ label: 'Department', value: t.department.name }] : []),
              { label: 'Payment method', value: t.payment_method ? <span className="capitalize">{t.payment_method.replace(/_/g, ' ')}</span> : '—' },
              { label: 'Attachments', value: t.attachments_count ? <span className="inline-flex items-center gap-1.5"><Paperclip className="size-3.5" />{t.attachments_count}</span> : 'None' },
              { label: 'Recorded by', value: t.created_by ?? '—' },
            ]}
          />
        </div>
      )}
    </Drawer>
  )
}
