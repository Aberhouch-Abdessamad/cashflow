import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Ban, Copy, CreditCard, Download, MoreHorizontal, Pencil, RotateCcw, Send, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { formatDate, formatDateTime, formatMoney, titleCase } from '@/lib/format'
import { isoDate, MONEY_REGEX, PAYMENT_METHODS } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { useAccounts, useCategories } from '@/hooks/useLookups'
import { Button, ButtonLink, Card, CardHeader, Checkbox, ConfirmDialog, Dropdown, DropdownItem, ErrorState, Input, Modal, MoneyInput, PageLoader, Select, StatusBadge, Textarea } from '@/components/ui'
import { PageHeader } from '@/components/shared'
import type { Invoice, InvoicePayment } from '@/types'

export default function InvoiceDetailPage() {
  const { id } = useParams()
  const { company, can } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [modal, setModal] = useState<null | 'pay' | 'send' | 'void' | 'delete'>(null)
  const [reversing, setReversing] = useState<InvoicePayment | null>(null)
  const { data: inv, isLoading, error, refetch } = useQuery({ queryKey: ['invoice', id], queryFn: () => api.get<Invoice>(`/invoices/${id}`) })

  const invalidate = () => ['invoice', 'invoices', 'dashboard', 'accounts', 'transactions', 'customer'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }))

  const action = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) => api.post<Invoice>(`/invoices/${id}/${path}`, body),
    onSuccess: (r, vars) => {
      toast.success(r.message ?? 'Done')
      invalidate()
      setModal(null)
      if (vars.path === 'duplicate') navigate(`/app/invoices/${r.data.id}`)
    },
    onError: (e) => toast.error(e),
  })
  const remove = useMutation({
    mutationFn: () => api.del(`/invoices/${id}`),
    onSuccess: () => {
      toast.success('Draft deleted')
      void qc.invalidateQueries({ queryKey: ['invoices'] })
      navigate('/app/invoices')
    },
    onError: (e) => toast.error(e),
  })
  const reversePayment = useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: number; reason: string }) => api.post(`/invoices/${id}/payments/${paymentId}/reverse`, { reason }),
    onSuccess: (r) => {
      toast.success(r.message ?? 'Payment reversed')
      invalidate()
      setReversing(null)
    },
    onError: (e) => toast.error(e),
  })

  if (isLoading) return <PageLoader />
  if (error || !inv) return <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>

  const open = ['sent', 'partially_paid', 'overdue'].includes(inv.status)
  const cur = inv.currency

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Invoices', to: '/app/invoices' }, { label: inv.number }]}
        title={<span className="flex items-center gap-3">{inv.number} <StatusBadge status={inv.status} /></span>}
        description={`${inv.customer?.name} · issued ${formatDate(inv.issue_date)} · due ${formatDate(inv.due_date)}${inv.days_overdue > 0 ? ` · ${inv.days_overdue} days overdue` : ''}`}
        actions={
          <>
            <Button variant="secondary" icon={<Download className="size-4" />} onClick={() => api.download(`/invoices/${id}/pdf`, undefined, `${inv.number}.pdf`).catch((e) => toast.error(e))}>
              PDF
            </Button>
            {inv.is_editable && can('invoices.manage') && <ButtonLink to={`/app/invoices/${id}/edit`} variant="secondary" icon={<Pencil className="size-4" />}>Edit</ButtonLink>}
            {can('invoices.send') && inv.status !== 'void' && (
              <Button variant={inv.status === 'draft' ? 'primary' : 'secondary'} icon={<Send className="size-4" />} onClick={() => setModal('send')}>
                {inv.status === 'draft' ? 'Send' : 'Resend'}
              </Button>
            )}
            {open && can('payments.record') && <Button icon={<CreditCard className="size-4" />} onClick={() => setModal('pay')}>Record payment</Button>}
            {can('invoices.manage') && (
              <Dropdown trigger={<Button variant="secondary" icon={<MoreHorizontal className="size-4" />} aria-label="More" />}>
                <DropdownItem icon={<Copy />} onClick={() => action.mutate({ path: 'duplicate' })}>Duplicate</DropdownItem>
                {inv.status === 'draft' && <DropdownItem icon={<Trash2 />} danger onClick={() => setModal('delete')}>Delete draft</DropdownItem>}
                {inv.status !== 'void' && inv.status !== 'draft' && <DropdownItem icon={<Ban />} danger onClick={() => setModal('void')}>Void invoice</DropdownItem>}
              </Dropdown>
            )}
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        {/* Document */}
        <Card className="overflow-hidden">
          <div className="flex flex-col gap-6 border-b border-line bg-surface-2/50 p-8 sm:flex-row sm:justify-between">
            <div>
              {company?.logo_url ? <img src={company.logo_url} alt="" className="mb-3 h-12 object-contain" /> : null}
              <p className="text-lg font-bold text-ink">{company?.name}</p>
              <p className="mt-1 text-sm whitespace-pre-line text-muted">{[company?.address, [company?.city, company?.country].filter(Boolean).join(' '), company?.email, company?.tax_number && `Tax ID ${company.tax_number}`].filter(Boolean).join('\n')}</p>
            </div>
            <div className="sm:text-right">
              <p className="text-2xl font-extrabold tracking-wider text-ink">INVOICE</p>
              <p className="mt-1 text-sm text-muted">{inv.number}</p>
              {inv.reference && <p className="text-sm text-muted">Ref: {inv.reference}</p>}
            </div>
          </div>
          <div className="grid gap-6 p-8 sm:grid-cols-2">
            <div>
              <p className="text-xs font-semibold tracking-wider text-muted uppercase">Bill to</p>
              <Link to={`/app/customers/${inv.customer?.id}`} className="mt-1 block font-semibold text-ink hover:text-primary-600">{inv.customer?.name}</Link>
              <p className="text-sm whitespace-pre-line text-muted">{[inv.customer?.company_name, inv.customer?.address, [inv.customer?.city, inv.customer?.country].filter(Boolean).join(' '), inv.customer?.email].filter(Boolean).join('\n')}</p>
            </div>
            <dl className="grid grid-cols-2 gap-y-1.5 text-sm sm:justify-self-end">
              <dt className="text-muted">Issue date</dt><dd className="text-right font-medium text-ink">{formatDate(inv.issue_date)}</dd>
              <dt className="text-muted">Due date</dt><dd className="text-right font-medium text-ink">{formatDate(inv.due_date)}</dd>
              <dt className="text-muted">Balance due</dt><dd className="text-right font-bold text-primary-600">{formatMoney(inv.balance_due, cur)}</dd>
            </dl>
          </div>
          <div className="scrollbar-thin overflow-x-auto px-8">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-y border-line text-xs font-semibold text-muted uppercase">
                  <th className="py-2.5 text-left">Description</th>
                  <th className="py-2.5 text-right">Qty</th>
                  <th className="py-2.5 text-right">Unit price</th>
                  <th className="py-2.5 text-right">Disc.</th>
                  <th className="py-2.5 text-right">Tax</th>
                  <th className="py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {inv.items?.map((i) => (
                  <tr key={i.id}>
                    <td className="py-3 text-ink">{i.description}</td>
                    <td className="py-3 text-right tabular">{i.quantity.replace(/\.?0+$/, '')}</td>
                    <td className="py-3 text-right tabular">{formatMoney(i.unit_price)}</td>
                    <td className="py-3 text-right text-muted">{i.discount_rate !== '0.00' ? `${i.discount_rate.replace(/\.?0+$/, '')}%` : '—'}</td>
                    <td className="py-3 text-right text-muted">{i.tax_rate !== '0.00' ? `${i.tax_rate.replace(/\.?0+$/, '')}%` : '—'}</td>
                    <td className="py-3 text-right font-medium text-ink tabular">{formatMoney(i.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end p-8">
            <dl className="w-full max-w-xs space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="tabular">{formatMoney(inv.subtotal, cur)}</dd></div>
              {inv.discount_total !== '0.00' && <div className="flex justify-between"><dt className="text-muted">Discount</dt><dd className="tabular">−{formatMoney(inv.discount_total, cur)}</dd></div>}
              <div className="flex justify-between"><dt className="text-muted">Tax</dt><dd className="tabular">{formatMoney(inv.tax_total, cur)}</dd></div>
              <div className="flex justify-between border-t border-line pt-2 text-base font-bold text-ink"><dt>Total</dt><dd className="tabular">{formatMoney(inv.total, cur)}</dd></div>
              {inv.amount_paid !== '0.00' && (
                <>
                  <div className="flex justify-between text-success-600"><dt>Paid</dt><dd className="tabular">−{formatMoney(inv.amount_paid, cur)}</dd></div>
                  <div className="flex justify-between font-bold text-ink"><dt>Balance due</dt><dd className="tabular">{formatMoney(inv.balance_due, cur)}</dd></div>
                </>
              )}
            </dl>
          </div>
          {(inv.notes || inv.terms) && (
            <div className="grid gap-6 border-t border-line p-8 text-sm sm:grid-cols-2">
              {inv.notes && <div><p className="text-xs font-semibold tracking-wider text-muted uppercase">Notes</p><p className="mt-1 whitespace-pre-line text-ink-2">{inv.notes}</p></div>}
              {inv.terms && <div><p className="text-xs font-semibold tracking-wider text-muted uppercase">Terms</p><p className="mt-1 whitespace-pre-line text-ink-2">{inv.terms}</p></div>}
            </div>
          )}
        </Card>

        <div className="space-y-6">
          <Card className="p-5">
            <p className="text-sm font-medium text-muted">Balance due</p>
            <p className="mt-1 text-3xl font-bold tracking-tight text-ink tabular">{formatMoney(inv.balance_due, cur)}</p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-success-600" style={{ width: `${inv.total === '0.00' ? 0 : Math.min(100, (Number(inv.amount_paid) / Number(inv.total)) * 100)}%` }} />
            </div>
            <p className="mt-2 text-xs text-muted">{formatMoney(inv.amount_paid, cur)} paid of {formatMoney(inv.total, cur)}</p>
            {inv.status === 'void' && <p className="mt-3 rounded-lg bg-surface-2 p-3 text-sm text-muted">Voided {formatDateTime(inv.voided_at)} — {inv.void_reason}</p>}
            {inv.status === 'draft' && <p className="mt-3 rounded-lg bg-primary-50 p-3 text-sm text-primary-700 dark:bg-primary-900/30 dark:text-primary-300">This is a draft. Send or finalize it to start recording payments.</p>}
          </Card>

          <Card>
            <CardHeader title="Payment history" />
            {inv.payments?.length ? (
              <ul className="divide-y divide-line">
                {inv.payments.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-semibold ${p.status === 'reversed' ? 'text-muted line-through' : 'text-ink'}`}>{formatMoney(p.amount, cur)}</p>
                      <p className="text-xs text-muted">{formatDate(p.payment_date)} · {titleCase(p.method)} · {p.account?.name}</p>
                      {p.reference && <p className="text-xs text-muted">Ref {p.reference}</p>}
                    </div>
                    {p.status === 'reversed' ? (
                      <StatusBadge status="reversed" />
                    ) : (
                      can('transactions.reverse') && <Button size="xs" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => setReversing(p)}>Reverse</Button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-8 text-center text-sm text-muted">No payments recorded yet.</p>
            )}
          </Card>

          <Card className="p-5 text-sm">
            <p className="font-semibold text-ink">Activity</p>
            <ul className="mt-3 space-y-2 text-muted">
              <li>Created {formatDateTime(inv.created_at)}{inv.created_by && ` by ${inv.created_by}`}</li>
              {inv.sent_at && <li>Sent {formatDateTime(inv.sent_at)}</li>}
              {inv.paid_at && <li>Paid in full {formatDateTime(inv.paid_at)}</li>}
              {inv.voided_at && <li>Voided {formatDateTime(inv.voided_at)}</li>}
            </ul>
          </Card>
        </div>
      </div>

      <PaymentModal open={modal === 'pay'} onClose={() => setModal(null)} invoice={inv} onDone={invalidate} />
      <SendModal open={modal === 'send'} onClose={() => setModal(null)} invoice={inv} onSend={(body) => action.mutate({ path: 'send', body })} loading={action.isPending} />
      <ConfirmDialog open={modal === 'void'} onClose={() => setModal(null)} onConfirm={(reason) => action.mutate({ path: 'void', body: { reason } })} loading={action.isPending} title={`Void ${inv.number}?`} description="Voided invoices stay in history but no longer count as receivables. Invoices with payments must have them reversed first." confirmLabel="Void invoice" requireReason />
      <ConfirmDialog open={modal === 'delete'} onClose={() => setModal(null)} onConfirm={() => remove.mutate()} loading={remove.isPending} title="Delete this draft?" description="Drafts have no financial impact and can be deleted permanently." confirmLabel="Delete draft" />
      <ConfirmDialog
        open={!!reversing}
        onClose={() => setReversing(null)}
        onConfirm={(reason) => reversing && reversePayment.mutate({ paymentId: reversing.id, reason })}
        loading={reversePayment.isPending}
        title="Reverse this payment?"
        description={`The ${formatMoney(reversing?.amount, cur)} receipt is reversed in the ledger and the invoice balance reopened.`}
        confirmLabel="Reverse payment"
        requireReason
      />
    </>
  )
}

function PaymentModal({ open, onClose, invoice, onDone }: { open: boolean; onClose: () => void; invoice: Invoice; onDone: () => void }) {
  const toast = useToast()
  const { data: accounts } = useAccounts(open)
  const { data: categories } = useCategories('income')
  const eligible = (accounts ?? []).filter((a) => a.is_active && a.currency === invoice.currency)
  const { register, handleSubmit, setError, setValue, formState } = useForm<{ amount: string; financial_account_id: string; payment_date: string; method: string; reference: string; notes: string; category_id: string }>({
    values: { amount: invoice.balance_due, financial_account_id: eligible[0] ? String(eligible[0].id) : '', payment_date: isoDate(), method: 'bank_transfer', reference: '', notes: '', category_id: '' },
  })
  const submit = handleSubmit(async (v) => {
    if (!MONEY_REGEX.test(v.amount) || /^0*(\.0*)?$/.test(v.amount)) {
      setError('amount', { message: 'Enter a valid amount' })
      return
    }
    try {
      const r = await api.post(`/invoices/${invoice.id}/payments`, { ...v, category_id: v.category_id || null })
      toast.success(r.message ?? 'Payment recorded')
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
      icon={<CreditCard className="size-5" />}
      title={`Record payment · ${invoice.number}`}
      description={`Outstanding: ${formatMoney(invoice.balance_due, invoice.currency)}. Partial payments are supported.`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="success" loading={formState.isSubmitting} onClick={submit}>Record payment</Button></>}
    >
      <form onSubmit={submit} className="space-y-4">
        <MoneyInput
          label="Amount received"
          required
          currency={invoice.currency}
          error={formState.errors.amount?.message}
          {...register('amount')}
          hint={<button type="button" className="font-semibold text-primary-600" onClick={() => setValue('amount', invoice.balance_due)}>Pay full balance</button>}
        />
        <Select
          label="Deposit to account"
          required
          placeholder={eligible.length ? undefined : `No active ${invoice.currency} account`}
          options={eligible.map((a) => ({ value: String(a.id), label: `${a.name} (${a.currency})` }))}
          error={formState.errors.financial_account_id?.message}
          {...register('financial_account_id')}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Payment date" type="date" max={isoDate()} required {...register('payment_date')} />
          <Select label="Method" options={PAYMENT_METHODS} {...register('method')} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Reference" placeholder="Bank ref, cheque no." {...register('reference')} />
          <Select label="Income category" placeholder="Sales (default)" options={(categories ?? []).map((c) => ({ value: String(c.id), label: c.name }))} {...register('category_id')} />
        </div>
        <Input label="Notes" {...register('notes')} />
      </form>
    </Modal>
  )
}

function SendModal({ open, onClose, invoice, onSend, loading }: { open: boolean; onClose: () => void; invoice: Invoice; onSend: (body: { email: boolean; to?: string; message?: string }) => void; loading: boolean }) {
  const { register, handleSubmit, watch } = useForm<{ email: boolean; to: string; message: string }>({ values: { email: true, to: invoice.customer?.email ?? '', message: '' } })
  const email = watch('email')
  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={<Send className="size-5" />}
      title={invoice.status === 'draft' ? 'Send invoice' : 'Resend invoice'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={loading} onClick={handleSubmit((v) => onSend({ email: v.email, to: v.to || undefined, message: v.message || undefined }))}>{email ? 'Send email' : 'Mark as sent'}</Button></>}
    >
      <div className="space-y-4">
        <Checkbox label="Email the PDF to the customer" description="Uncheck to finalize without sending (e.g. delivered by hand)." {...register('email')} />
        {email && (
          <>
            <Input label="Recipient" type="email" required {...register('to')} />
            <Textarea label="Message" rows={4} placeholder="Optional personal message" {...register('message')} />
          </>
        )}
      </div>
    </Modal>
  )
}
