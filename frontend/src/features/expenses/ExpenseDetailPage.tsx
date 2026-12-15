import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Ban, Check, CheckCircle2, CircleDollarSign, Clock, Pencil, RotateCcw, Upload, X, XCircle } from 'lucide-react'
import { api, toFormData } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { formatDate, formatDateTime, formatMoney } from '@/lib/format'
import { cn, isoDate, PAYMENT_METHODS } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { useAccounts } from '@/hooks/useLookups'
import { Button, ButtonLink, Card, CardHeader, ConfirmDialog, DefinitionList, ErrorState, Input, Modal, PageLoader, Select, StatusBadge } from '@/components/ui'
import { AttachmentList, ColorDot, PageHeader } from '@/components/shared'
import type { Expense } from '@/types'

export default function ExpenseDetailPage() {
  const { id } = useParams()
  const { can } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const [modal, setModal] = useState<null | 'reject' | 'process' | 'cancel' | 'reverse'>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const { data: x, isLoading, error, refetch } = useQuery({ queryKey: ['expense', id], queryFn: () => api.get<Expense>(`/expenses/${id}`) })

  const invalidate = () => ['expense', 'expenses', 'dashboard', 'accounts', 'transactions', 'budgets', 'supplier'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }))
  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) => api.post(`/expenses/${id}/${path}`, body),
    onSuccess: (r) => {
      toast.success(r.message ?? 'Done')
      invalidate()
      setModal(null)
    },
    onError: (e) => toast.error(e),
  })
  const upload = useMutation({
    mutationFn: (file: File) => api.post(`/expenses/${id}/receipts`, toFormData({ file }), { headers: { 'Content-Type': 'multipart/form-data' } }),
    onSuccess: () => {
      toast.success('Receipt uploaded')
      void refetch()
    },
    onError: (e) => toast.error(e),
  })

  if (isLoading) return <PageLoader />
  if (error || !x) return <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>

  const steps = [
    { label: 'Submitted', done: true, at: x.created_at, by: x.requester?.name, icon: Clock },
    x.status === 'rejected'
      ? { label: 'Rejected', done: true, at: x.rejected_at, by: x.rejecter, icon: XCircle, danger: true }
      : x.status === 'cancelled'
        ? { label: 'Cancelled', done: true, at: null, by: x.requester?.name, icon: Ban, danger: true }
        : { label: 'Approved', done: !!x.approved_at, at: x.approved_at, by: x.approver, icon: CheckCircle2 },
    ...(x.status === 'rejected' || x.status === 'cancelled' ? [] : [{ label: 'Paid', done: x.status === 'paid', at: x.processed_at, by: x.processor, icon: CircleDollarSign }]),
  ]

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Expenses', to: '/app/expenses' }, { label: x.reference }]}
        title={<span className="flex items-center gap-3">{x.title} <StatusBadge status={x.status} /></span>}
        description={`${x.reference} · requested by ${x.requester?.name} on ${formatDate(x.created_at)}`}
        actions={
          <>
            {x.can?.update && <ButtonLink to={`/app/expenses/${x.id}/edit`} variant="secondary" icon={<Pencil className="size-4" />}>Edit</ButtonLink>}
            {x.can?.cancel && <Button variant="ghost" icon={<Ban className="size-4" />} onClick={() => setModal('cancel')}>Cancel request</Button>}
            {x.can?.approve && <Button variant="danger" icon={<X className="size-4" />} onClick={() => setModal('reject')}>Reject</Button>}
            {x.can?.approve && x.status === 'pending' && <Button variant="success" icon={<Check className="size-4" />} loading={act.isPending} onClick={() => act.mutate({ path: 'approve' })}>Approve</Button>}
            {x.can?.process && <Button icon={<CircleDollarSign className="size-4" />} onClick={() => setModal('process')}>Pay expense</Button>}
            {x.status === 'paid' && can('expenses.process') && <Button variant="secondary" icon={<RotateCcw className="size-4" />} onClick={() => setModal('reverse')}>Reverse payment</Button>}
          </>
        }
      />

      {x.status === 'rejected' && x.rejection_reason && (
        <div className="mb-6 rounded-xl border border-danger-100 bg-danger-50 p-4 text-sm text-danger-700 dark:border-danger-700/30 dark:bg-danger-700/10 dark:text-danger-500">
          <p className="font-semibold">Rejected by {x.rejecter ?? 'approver'}</p>
          <p className="mt-1">{x.rejection_reason}</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-6">
            <p className="text-sm text-muted">Amount</p>
            <p className="text-3xl font-bold tracking-tight text-ink tabular">{formatMoney(x.amount, x.currency)}</p>
            {x.tax_amount !== '0.00' && <p className="mt-1 text-sm text-muted">incl. {formatMoney(x.tax_amount, x.currency)} tax</p>}
            <ol className="mt-8 grid gap-4 sm:grid-cols-3">
              {steps.map((s, i) => (
                <li key={i} className="flex items-start gap-3">
                  <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-full', s.done ? ('danger' in s && s.danger ? 'bg-danger-50 text-danger-600 dark:bg-danger-700/20' : 'bg-success-50 text-success-600 dark:bg-success-700/20') : 'bg-surface-2 text-muted')}>
                    <s.icon className="size-4" />
                  </span>
                  <div className="text-sm">
                    <p className={cn('font-semibold', s.done ? 'text-ink' : 'text-muted')}>{s.label}</p>
                    <p className="text-xs text-muted">{s.done ? `${s.at ? formatDateTime(s.at) : ''}${s.by ? ` · ${s.by}` : ''}` : 'Waiting'}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
          {x.description && (
            <Card className="p-5">
              <p className="text-sm font-semibold text-ink">Description</p>
              <p className="mt-1 text-sm whitespace-pre-line text-muted">{x.description}</p>
            </Card>
          )}
          <Card>
            <CardHeader
              title="Receipts & documents"
              action={
                (x.can?.update || can('expenses.process')) && (
                  <>
                    <Button size="sm" variant="secondary" icon={<Upload className="size-4" />} loading={upload.isPending} onClick={() => fileInput.current?.click()}>Upload</Button>
                    <input ref={fileInput} type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = '' }} />
                  </>
                )
              }
            />
            <div className="p-5">
              <AttachmentList attachments={x.attachments ?? []} canDelete={!!x.can?.update || can('expenses.process')} onDeleted={() => void refetch()} />
            </div>
          </Card>
        </div>
        <Card>
          <CardHeader title="Details" />
          <div className="px-5 py-2">
            <DefinitionList
              items={[
                { label: 'Reference', value: x.reference },
                { label: 'Expense date', value: formatDate(x.expense_date) },
                { label: 'Payment due', value: formatDate(x.due_date) },
                { label: 'Supplier', value: x.supplier && <Link className="text-primary-600 hover:underline" to={`/app/suppliers/${x.supplier.id}`}>{x.supplier.name}</Link> },
                { label: 'Supplier invoice', value: x.vendor_invoice_number },
                { label: 'Category', value: x.category ? <span className="inline-flex items-center gap-2"><ColorDot color={x.category.color} />{x.category.name}</span> : '—' },
                { label: 'Department', value: x.department?.name },
                { label: 'Paid from', value: x.account?.name },
                { label: 'Ledger entry', value: x.transaction_id ? <Link className="text-primary-600 hover:underline" to={`/app/transactions/${x.transaction_id}`}>View transaction</Link> : '—' },
              ]}
            />
          </div>
        </Card>
      </div>

      <ConfirmDialog open={modal === 'reject'} onClose={() => setModal(null)} onConfirm={(reason) => act.mutate({ path: 'reject', body: { reason } })} loading={act.isPending} title="Reject expense" description="The requester will be notified with your reason." confirmLabel="Reject" requireReason reasonLabel="Rejection reason" />
      <ConfirmDialog open={modal === 'cancel'} onClose={() => setModal(null)} onConfirm={() => act.mutate({ path: 'cancel' })} loading={act.isPending} title="Cancel this request?" description="Cancelled requests are kept for reference but can no longer be approved." confirmLabel="Cancel request" />
      <ConfirmDialog open={modal === 'reverse'} onClose={() => setModal(null)} onConfirm={(reason) => act.mutate({ path: 'reverse-payment', body: { reason } })} loading={act.isPending} title="Reverse this payment?" description="The ledger entry is reversed and the expense returns to Approved so it can be paid again correctly." confirmLabel="Reverse payment" requireReason />
      <ProcessModal open={modal === 'process'} onClose={() => setModal(null)} expense={x} onDone={invalidate} />
    </>
  )
}

function ProcessModal({ open, onClose, expense, onDone }: { open: boolean; onClose: () => void; expense: Expense; onDone: () => void }) {
  const toast = useToast()
  const { data: accounts } = useAccounts(open)
  const eligible = (accounts ?? []).filter((a) => a.is_active && a.currency === expense.currency)
  const { register, handleSubmit, setError, formState } = useForm<{ financial_account_id: string; payment_date: string; method: string }>({
    values: { financial_account_id: eligible[0] ? String(eligible[0].id) : '', payment_date: isoDate(), method: 'bank_transfer' },
  })
  const submit = handleSubmit(async (v) => {
    try {
      const r = await api.post(`/expenses/${expense.id}/process`, v)
      toast.success(r.message ?? 'Paid')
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
      icon={<CircleDollarSign className="size-5" />}
      title={`Pay ${expense.reference}`}
      description={`${formatMoney(expense.amount, expense.currency)} will be posted as an expense from the selected account.`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={formState.isSubmitting} onClick={submit}>Confirm payment</Button></>}
    >
      <form onSubmit={submit} className="space-y-4">
        <Select label="Pay from" required options={eligible.map((a) => ({ value: String(a.id), label: `${a.name} · ${formatMoney(a.current_balance, a.currency)}` }))} error={formState.errors.financial_account_id?.message} {...register('financial_account_id')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Payment date" type="date" max={isoDate()} required {...register('payment_date')} />
          <Select label="Method" options={PAYMENT_METHODS} {...register('method')} />
        </div>
      </form>
    </Modal>
  )
}
