import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownLeft, ArrowUpRight, Paperclip, RotateCcw, Upload } from 'lucide-react'
import { api, toFormData } from '@/lib/api'
import { formatDate, formatDateTime, titleCase } from '@/lib/format'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Badge, Button, Card, CardHeader, ConfirmDialog, DefinitionList, ErrorState, PageLoader, StatusBadge } from '@/components/ui'
import { Amount, AttachmentList, ColorDot, PageHeader } from '@/components/shared'
import type { Transaction } from '@/types'

const SOURCE_LINKS: Record<string, (id: number) => string> = {
  expense: (id) => `/app/expenses/${id}`,
  recurring_transaction: (id) => `/app/recurring/${id}`,
}

export default function TransactionDetailPage() {
  const { id } = useParams()
  const { can } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const [reversing, setReversing] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const { data: t, isLoading, error, refetch } = useQuery({ queryKey: ['transaction', id], queryFn: () => api.get<Transaction>(`/transactions/${id}`) })

  const reverse = useMutation({
    mutationFn: (reason: string) => api.post(`/transactions/${id}/reverse`, { reason }),
    onSuccess: (r) => {
      toast.success(r.message ?? 'Reversed')
      ;['transaction', 'transactions', 'accounts', 'account', 'dashboard', 'invoice', 'expense'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }))
      setReversing(false)
    },
    onError: (e) => toast.error(e),
  })
  const upload = useMutation({
    mutationFn: (file: File) => api.post(`/transactions/${id}/attachments`, toFormData({ file }), { headers: { 'Content-Type': 'multipart/form-data' } }),
    onSuccess: () => {
      toast.success('File attached')
      void refetch()
    },
    onError: (e) => toast.error(e),
  })

  if (isLoading) return <PageLoader />
  if (error || !t) return <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>

  const sourceLink = t.source_type && t.source_id && SOURCE_LINKS[t.source_type] ? SOURCE_LINKS[t.source_type](t.source_id) : null

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Transactions', to: '/app/transactions' }, { label: t.reference }]}
        title={t.description || t.reference}
        description={`${titleCase(t.type)} · ${formatDate(t.date)}`}
        actions={
          can('transactions.reverse') && t.can_reverse ? (
            <Button variant="secondary" icon={<RotateCcw className="size-4" />} onClick={() => setReversing(true)}>
              Reverse
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-6">
            <div className="flex items-center gap-4">
              <div className={`flex size-12 items-center justify-center rounded-xl ${t.direction === 'in' ? 'bg-success-50 text-success-600 dark:bg-success-700/20' : 'bg-danger-50 text-danger-600 dark:bg-danger-700/20'}`}>
                {t.direction === 'in' ? <ArrowDownLeft className="size-6" /> : <ArrowUpRight className="size-6" />}
              </div>
              <div className="flex-1">
                <p className="text-sm text-muted">{t.direction === 'in' ? 'Money in' : 'Money out'} · {t.account?.name}</p>
                <p className={`text-3xl font-bold tracking-tight ${t.status === 'reversed' ? 'line-through opacity-60' : ''}`}>
                  <Amount value={t.amount} direction={t.direction} currency={t.account?.currency} colored />
                </p>
              </div>
              <StatusBadge status={t.status} />
            </div>
            {t.status === 'reversed' && (
              <div className="mt-5 rounded-lg border border-line bg-surface-2 p-4 text-sm">
                <p className="font-semibold text-ink">This entry was reversed</p>
                <p className="mt-1 text-muted">Reason: {t.reversal_reason}</p>
                {t.reversed_by_id && <Link to={`/app/transactions/${t.reversed_by_id}`} className="mt-2 inline-block font-semibold text-primary-600 hover:underline">View reversal entry →</Link>}
              </div>
            )}
            {t.reversal_of_id && (
              <div className="mt-5 rounded-lg border border-line bg-surface-2 p-4 text-sm">
                This entry reverses <Link to={`/app/transactions/${t.reversal_of_id}`} className="font-semibold text-primary-600 hover:underline">the original transaction</Link>.
              </div>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Attachments"
              icon={<Paperclip className="size-4" />}
              action={
                can('transactions.create') && (
                  <>
                    <Button size="sm" variant="secondary" icon={<Upload className="size-4" />} loading={upload.isPending} onClick={() => fileInput.current?.click()}>
                      Upload
                    </Button>
                    <input ref={fileInput} type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.csv,.xlsx,.docx" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = '' }} />
                  </>
                )
              }
            />
            <div className="p-5">
              <AttachmentList attachments={t.attachments ?? []} canDelete={can('transactions.create')} onDeleted={() => void refetch()} />
            </div>
          </Card>
        </div>

        <Card>
          <CardHeader title="Details" />
          <div className="px-5 py-2">
            <DefinitionList
              items={[
                { label: 'Reference', value: <span className="font-mono text-xs">{t.reference}</span> },
                { label: 'Type', value: <Badge>{t.type}</Badge> },
                { label: 'Date', value: formatDate(t.date) },
                { label: 'Account', value: t.account && <Link to={`/app/accounts/${t.account.id}`} className="text-primary-600 hover:underline">{t.account.name}</Link> },
                { label: 'Category', value: t.category ? <span className="inline-flex items-center gap-2"><ColorDot color={t.category.color} />{t.category.name}</span> : '—' },
                { label: 'Department', value: t.department?.name },
                { label: 'Customer', value: t.customer && <Link to={`/app/customers/${t.customer.id}`} className="text-primary-600 hover:underline">{t.customer.name}</Link> },
                { label: 'Supplier', value: t.supplier && <Link to={`/app/suppliers/${t.supplier.id}`} className="text-primary-600 hover:underline">{t.supplier.name}</Link> },
                { label: 'Payment method', value: t.payment_method ? titleCase(t.payment_method) : '—' },
                { label: 'Tax included', value: <Amount value={t.tax_amount} currency={t.account?.currency} /> },
                { label: 'Balance after', value: <Amount value={t.balance_after} currency={t.account?.currency} /> },
                { label: 'Source', value: sourceLink ? <Link to={sourceLink} className="text-primary-600 hover:underline">{titleCase(t.source_type)}</Link> : t.source_type ? titleCase(t.source_type) : 'Manual entry' },
                { label: 'Recorded by', value: t.created_by ?? 'System' },
                { label: 'Recorded at', value: formatDateTime(t.created_at) },
              ]}
            />
          </div>
        </Card>
      </div>

      <ConfirmDialog
        open={reversing}
        onClose={() => setReversing(false)}
        onConfirm={(reason) => reverse.mutate(reason)}
        loading={reverse.isPending}
        title="Reverse this transaction?"
        description="An offsetting entry will be posted and the account balance restored. The original entry is kept in history. Linked invoices, expenses or transfers are updated accordingly."
        confirmLabel="Reverse transaction"
        requireReason
      />
    </>
  )
}
