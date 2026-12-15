import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, FileText, Mail, MapPin, Pencil, Phone, Plus } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDate, formatMoney } from '@/lib/format'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Avatar, Button, ButtonLink, Card, ConfirmDialog, DataTable, ErrorState, PageLoader, Pagination, StatCard, StatusBadge, Tabs } from '@/components/ui'
import { Amount, PageHeader } from '@/components/shared'
import type { Customer, Invoice, Transaction } from '@/types'
import { CustomerFormModal } from './CustomerFormModal'

export default function CustomerDetailPage() {
  const { id } = useParams()
  const { company, can } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'invoices' | 'payments'>('invoices')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState(false)
  const [archiving, setArchiving] = useState(false)

  const { data: c, isLoading, error, refetch } = useQuery({ queryKey: ['customer', id], queryFn: () => api.get<Customer>(`/customers/${id}`) })
  const invoices = useQuery({ queryKey: ['customer', id, 'invoices', page], queryFn: () => api.list<Invoice>(`/customers/${id}/invoices`, { page }), enabled: tab === 'invoices' && can('invoices.view') })
  const payments = useQuery({ queryKey: ['customer', id, 'payments', page], queryFn: () => api.list<Transaction>(`/customers/${id}/payments`, { page }), enabled: tab === 'payments' && can('transactions.view') })

  const archive = useMutation({
    mutationFn: () => api.del(`/customers/${id}`),
    onSuccess: () => {
      toast.success('Customer archived')
      void qc.invalidateQueries({ queryKey: ['customers'] })
      navigate('/app/customers')
    },
    onError: (e) => toast.error(e),
  })

  if (isLoading) return <PageLoader />
  if (error || !c) return <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>
  const cur = c.currency ?? company?.currency

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Customers', to: '/app/customers' }, { label: c.name }]}
        title={
          <span className="flex items-center gap-3">
            <Avatar name={c.name} />
            {c.name}
          </span>
        }
        actions={
          <>
            {can('customers.manage') && <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Edit</Button>}
            {can('customers.manage') && <Button variant="ghost" icon={<Archive className="size-4" />} onClick={() => setArchiving(true)}>Archive</Button>}
            {can('invoices.manage') && <ButtonLink to={`/app/invoices/new?customer=${c.id}`} icon={<Plus className="size-4" />}>New invoice</ButtonLink>}
          </>
        }
      />
      <div className="mb-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
        {c.email && <span className="inline-flex items-center gap-1.5"><Mail className="size-4" />{c.email}</span>}
        {c.phone && <span className="inline-flex items-center gap-1.5"><Phone className="size-4" />{c.phone}</span>}
        {(c.city || c.country) && <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" />{[c.address, c.city, c.country].filter(Boolean).join(', ')}</span>}
        {c.payment_terms != null && <span>Net {c.payment_terms} days</span>}
        {c.tax_number && <span>Tax ID {c.tax_number}</span>}
      </div>

      {c.stats && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total invoiced" value={formatMoney(c.stats.total_invoiced, cur)} icon={<FileText className="size-5" />} tone="primary" hint={`${c.stats.invoices_count} invoices`} />
          <StatCard label="Total paid" value={formatMoney(c.stats.total_paid, cur)} tone="success" />
          <StatCard label="Outstanding" value={formatMoney(c.stats.outstanding_balance, cur)} tone="warning" />
          <StatCard label="Overdue" value={formatMoney(c.stats.overdue_balance, cur)} tone="danger" />
        </div>
      )}

      <Card>
        <Tabs className="px-5" value={tab} onChange={(t) => { setTab(t); setPage(1) }} tabs={[{ value: 'invoices', label: 'Invoice history' }, { value: 'payments', label: 'Payments received' }]} />
        {tab === 'invoices' ? (
          <>
            <DataTable
              rows={invoices.data?.data}
              loading={invoices.isLoading}
              error={invoices.error}
              rowKey={(i) => i.id}
              onRowClick={(i) => navigate(`/app/invoices/${i.id}`)}
              columns={[
                { key: 'number', header: 'Invoice', cell: (i) => <span className="font-semibold text-ink">{i.number}</span> },
                { key: 'issue', header: 'Issued', cell: (i) => formatDate(i.issue_date) },
                { key: 'due', header: 'Due', hideOnMobile: true, cell: (i) => formatDate(i.due_date) },
                { key: 'status', header: 'Status', cell: (i) => <StatusBadge status={i.status} /> },
                { key: 'total', header: 'Total', align: 'right', cell: (i) => <Amount value={i.total} currency={i.currency} /> },
                { key: 'balance', header: 'Balance', align: 'right', cell: (i) => <Amount value={i.balance_due} currency={i.currency} className="font-semibold text-ink" /> },
              ]}
            />
            <Pagination meta={invoices.data?.meta} onPage={setPage} />
          </>
        ) : (
          <>
            <DataTable
              rows={payments.data?.data}
              loading={payments.isLoading}
              error={payments.error}
              rowKey={(t) => t.id}
              onRowClick={(t) => navigate(`/app/transactions/${t.id}`)}
              columns={[
                { key: 'date', header: 'Date', cell: (t) => formatDate(t.date) },
                { key: 'desc', header: 'Description', cell: (t) => t.description ?? t.reference },
                { key: 'account', header: 'Account', hideOnMobile: true, cell: (t) => t.account?.name },
                { key: 'status', header: 'Status', cell: (t) => <StatusBadge status={t.status} /> },
                { key: 'amount', header: 'Amount', align: 'right', cell: (t) => <Amount value={t.amount} direction={t.direction} currency={t.account?.currency} colored /> },
              ]}
            />
            <Pagination meta={payments.data?.meta} onPage={setPage} />
          </>
        )}
      </Card>

      {c.notes && (
        <Card className="mt-6 p-5">
          <p className="text-sm font-semibold text-ink">Notes</p>
          <p className="mt-1 text-sm whitespace-pre-line text-muted">{c.notes}</p>
        </Card>
      )}

      <CustomerFormModal open={editing} onClose={() => setEditing(false)} customer={c} />
      <ConfirmDialog
        open={archiving}
        onClose={() => setArchiving(false)}
        onConfirm={() => archive.mutate()}
        loading={archive.isPending}
        title={`Archive ${c.name}?`}
        description="Archived customers are hidden from lists. Invoice history is preserved. Customers with open invoices cannot be archived."
        confirmLabel="Archive"
      />
    </>
  )
}
