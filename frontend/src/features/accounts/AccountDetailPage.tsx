import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, CheckCircle2, MoreHorizontal, Pencil, Power, Scale, SlidersHorizontal, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDate, formatMoney } from '@/lib/format'
import { applyApiErrors } from '@/lib/forms'
import { isoDate, SIGNED_MONEY_REGEX } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import {
  Badge, Button, Card, Checkbox, ConfirmDialog, DataTable, Dropdown, DropdownItem, ErrorState, Input, Modal, MoneyInput, PageLoader,
  Pagination, StatCard, StatusBadge, Tabs, Textarea, type Column,
} from '@/components/ui'
import { Amount, PageHeader } from '@/components/shared'
import { StatementsTab } from '@/features/reconciliation/StatementPages'
import type { FinancialAccount, Reconciliation, Transaction } from '@/types'
import { AccountFormModal } from './AccountFormModal'

export default function AccountDetailPage() {
  const { id } = useParams()
  const { can } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [tab, setTab] = useState<'history' | 'statements' | 'reconciliations'>('history')
  const [page, setPage] = useState(1)
  const [modal, setModal] = useState<null | 'edit' | 'reconcile' | 'adjust' | 'delete'>(null)

  const { data: account, isLoading, error, refetch } = useQuery({ queryKey: ['account', id], queryFn: () => api.get<FinancialAccount>(`/accounts/${id}`) })
  const history = useQuery({
    queryKey: ['account', id, 'history', page],
    queryFn: () => api.list<Transaction>(`/accounts/${id}/history`, { page, per_page: 20 }),
    enabled: tab === 'history' && can('transactions.view'),
  })
  const recs = useQuery({
    queryKey: ['account', id, 'reconciliations'],
    queryFn: () => api.list<Reconciliation>(`/accounts/${id}/reconciliations`),
    enabled: tab === 'reconciliations',
  })

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['account', id] })
    void qc.invalidateQueries({ queryKey: ['accounts'] })
    void qc.invalidateQueries({ queryKey: ['dashboard'] })
  }

  const toggleActive = useMutation({
    mutationFn: () => api.put(`/accounts/${id}`, { is_active: !account?.is_active }),
    onSuccess: () => {
      toast.success(account?.is_active ? 'Account deactivated' : 'Account reactivated')
      refresh()
    },
    onError: (e) => toast.error(e),
  })
  const remove = useMutation({
    mutationFn: () => api.del(`/accounts/${id}`),
    onSuccess: () => {
      toast.success('Account deleted')
      void qc.invalidateQueries({ queryKey: ['accounts'] })
      navigate('/app/accounts')
    },
    onError: (e) => toast.error(e),
  })

  if (isLoading) return <PageLoader />
  if (error || !account) return <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>

  const columns: Column<Transaction>[] = [
    { key: 'date', header: 'Date', cell: (t) => <span className="whitespace-nowrap">{formatDate(t.date)}</span> },
    {
      key: 'desc',
      header: 'Description',
      cell: (t) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-ink">{t.description || t.category?.name || '—'}</p>
          <p className="text-xs text-muted">{t.reference}</p>
        </div>
      ),
    },
    { key: 'type', header: 'Type', hideOnMobile: true, cell: (t) => <Badge tone={t.type === 'income' ? 'success' : t.type === 'expense' ? 'danger' : 'neutral'}>{t.type}</Badge> },
    { key: 'status', header: 'Status', hideOnMobile: true, cell: (t) => <StatusBadge status={t.status} /> },
    { key: 'amount', header: 'Amount', align: 'right', cell: (t) => <Amount value={t.amount} direction={t.direction} colored className="font-semibold" /> },
    { key: 'balance', header: 'Balance', align: 'right', hideOnMobile: true, cell: (t) => <Amount value={t.balance_after} className="text-muted" /> },
  ]

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Accounts', to: '/app/accounts' }, { label: account.name }]}
        title={
          <span className="flex items-center gap-3">
            <span className="size-3 rounded-full" style={{ backgroundColor: account.color ?? '#2563EB' }} />
            {account.name}
            {!account.is_active && <Badge>Inactive</Badge>}
          </span>
        }
        description={`${account.bank_name ?? account.type.replace('_', ' ')}${account.account_number_masked ? ` · ${account.account_number_masked}` : ''} · ${account.currency}`}
        actions={
          <>
            {can('accounts.reconcile') && (
              <Button variant="secondary" icon={<Scale className="size-4" />} onClick={() => setModal('reconcile')}>
                Quick balance check
              </Button>
            )}
            {can('accounts.manage') && (
              <Dropdown trigger={<Button variant="secondary" icon={<MoreHorizontal className="size-4" />} aria-label="More actions" />}>
                <DropdownItem icon={<Pencil />} onClick={() => setModal('edit')}>Edit details</DropdownItem>
                {can('transactions.reverse') && <DropdownItem icon={<SlidersHorizontal />} onClick={() => setModal('adjust')}>Adjust balance</DropdownItem>}
                <DropdownItem icon={<Power />} onClick={() => toggleActive.mutate()}>{account.is_active ? 'Deactivate' : 'Reactivate'}</DropdownItem>
                <DropdownItem icon={<Trash2 />} danger disabled={(account.transactions_count ?? 0) > 0} onClick={() => setModal('delete')}>
                  Delete {(account.transactions_count ?? 0) > 0 && '(has history)'}
                </DropdownItem>
              </Dropdown>
            )}
          </>
        }
      />

      {account.integrity_ok === false && (
        <div className="mb-6 flex items-center gap-3 rounded-xl border border-danger-100 bg-danger-50 p-4 text-sm text-danger-700 dark:border-danger-700/30 dark:bg-danger-700/10 dark:text-danger-500">
          <AlertTriangle className="size-5" /> The cached balance does not match the ledger. Our team has been alerted by the integrity check.
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Current balance" value={<Amount value={account.current_balance} currency={account.currency} />} tone="primary" />
        <StatCard label="Inflow this month" value={formatMoney(account.month_inflow, account.currency)} icon={<ArrowDownLeft className="size-5" />} tone="success" />
        <StatCard label="Outflow this month" value={formatMoney(account.month_outflow, account.currency)} icon={<ArrowUpRight className="size-5" />} tone="danger" />
        <StatCard
          label="Last reconciled"
          value={account.last_reconciled_at ? formatDate(account.last_reconciled_at) : 'Never'}
          icon={<CheckCircle2 className="size-5" />}
          hint={`Opening ${formatMoney(account.opening_balance, account.currency)} on ${formatDate(account.opening_date)}`}
        />
      </div>

      <Card>
        <Tabs className="px-5" value={tab} onChange={setTab} tabs={[{ value: 'history', label: 'Account history' }, { value: 'statements', label: 'Bank statements' }, { value: 'reconciliations', label: 'Reconciliation log' }]} />
        {tab === 'statements' ? (
          <StatementsTab account={account} />
        ) : tab === 'history' ? (
          <>
            <DataTable columns={columns} rows={history.data?.data} loading={history.isLoading} error={history.error} onRetry={() => void history.refetch()} rowKey={(t) => t.id} onRowClick={(t) => navigate(`/app/transactions/${t.id}`)} />
            <Pagination meta={history.data?.meta} onPage={setPage} />
          </>
        ) : (
          <DataTable
            rows={recs.data?.data}
            loading={recs.isLoading}
            error={recs.error}
            rowKey={(r) => r.id}
            columns={[
              { key: 'date', header: 'Statement date', cell: (r) => formatDate(r.statement_date) },
              { key: 'stmt', header: 'Statement', align: 'right', cell: (r) => <Amount value={r.statement_balance} /> },
              { key: 'sys', header: 'System', align: 'right', cell: (r) => <Amount value={r.system_balance} /> },
              { key: 'diff', header: 'Difference', align: 'right', cell: (r) => <Amount value={r.difference} colored /> },
              { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
              { key: 'by', header: 'By', hideOnMobile: true, cell: (r) => r.reconciled_by ?? '—' },
            ]}
          />
        )}
      </Card>

      <AccountFormModal open={modal === 'edit'} onClose={() => setModal(null)} account={account} />
      <ReconcileModal open={modal === 'reconcile'} onClose={() => setModal(null)} account={account} onDone={() => { refresh(); setTab('reconciliations') }} />
      <AdjustModal open={modal === 'adjust'} onClose={() => setModal(null)} account={account} onDone={refresh} />
      <ConfirmDialog
        open={modal === 'delete'}
        onClose={() => setModal(null)}
        onConfirm={() => remove.mutate()}
        loading={remove.isPending}
        title="Delete this account?"
        description="Only accounts without any transactions can be deleted. This cannot be undone."
        confirmLabel="Delete account"
      />
    </>
  )
}

function ReconcileModal({ open, onClose, account, onDone }: { open: boolean; onClose: () => void; account: FinancialAccount; onDone: () => void }) {
  const toast = useToast()
  const { register, handleSubmit, watch, setError, reset, formState } = useForm<{ statement_date: string; statement_balance: string; create_adjustment: boolean; notes: string }>({
    values: { statement_date: isoDate(), statement_balance: '', create_adjustment: false, notes: '' },
  })
  const submit = handleSubmit(async (v) => {
    if (!SIGNED_MONEY_REGEX.test(v.statement_balance)) {
      setError('statement_balance', { message: 'Enter a valid amount' })
      return
    }
    try {
      const r = await api.post<Reconciliation>(`/accounts/${account.id}/reconcile`, v)
      toast.success(r.message ?? 'Reconciled')
      reset()
      onDone()
      onClose()
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })
  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={<Scale className="size-5" />}
      title="Quick balance check"
      description="Compare your bank or cash statement with FLOWCASH."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={formState.isSubmitting} onClick={submit}>Reconcile</Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="rounded-lg bg-surface-2 p-4 text-sm">
          <span className="text-muted">System balance: </span>
          <Amount value={account.current_balance} currency={account.currency} className="font-semibold text-ink" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Statement date" type="date" max={isoDate()} required {...register('statement_date', { required: true })} />
          <MoneyInput label="Statement closing balance" allowNegative currency={account.currency} required error={formState.errors.statement_balance?.message} {...register('statement_balance', { required: 'Required' })} />
        </div>
        <Checkbox
          label="Post an adjustment for any difference"
          description="Creates an adjustment entry in the ledger. Leave unchecked to record a discrepancy for review."
          {...register('create_adjustment')}
        />
        {watch('create_adjustment') && <p className="text-xs text-warning-700 dark:text-warning-500">Adjustments are audit-logged and can be reversed later.</p>}
        <Textarea label="Notes" rows={2} {...register('notes')} />
      </form>
    </Modal>
  )
}

function AdjustModal({ open, onClose, account, onDone }: { open: boolean; onClose: () => void; account: FinancialAccount; onDone: () => void }) {
  const toast = useToast()
  const { register, handleSubmit, setError, formState } = useForm<{ target_balance: string; reason: string }>({ values: { target_balance: account.current_balance, reason: '' } })
  const submit = handleSubmit(async (v) => {
    try {
      const r = await api.post(`/accounts/${account.id}/adjust`, v)
      toast.success(r.message ?? 'Adjusted')
      onDone()
      onClose()
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })
  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={<SlidersHorizontal className="size-5" />}
      title="Adjust balance"
      description="Posts the difference as an adjustment entry. History is never rewritten."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={formState.isSubmitting} onClick={submit}>Post adjustment</Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <MoneyInput label="Correct balance" allowNegative currency={account.currency} required error={formState.errors.target_balance?.message} {...register('target_balance', { required: 'Required' })} />
        <Textarea label="Reason" required error={formState.errors.reason?.message} {...register('reason', { required: 'Explain the adjustment', minLength: { value: 3, message: 'Too short' } })} />
      </form>
    </Modal>
  )
}

