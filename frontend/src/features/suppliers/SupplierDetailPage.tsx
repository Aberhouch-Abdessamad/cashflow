import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, Mail, Pencil, Phone, User } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDate, formatMoney } from '@/lib/format'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Avatar, Button, Card, CardHeader, ConfirmDialog, DataTable, ErrorState, PageLoader, Pagination, StatCard, StatusBadge } from '@/components/ui'
import { Amount, PageHeader } from '@/components/shared'
import type { Expense, Supplier } from '@/types'
import { SupplierFormModal } from './SupplierFormModal'

export default function SupplierDetailPage() {
  const { id } = useParams()
  const { company, can } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const { data: s, isLoading, error, refetch } = useQuery({ queryKey: ['supplier', id], queryFn: () => api.get<Supplier>(`/suppliers/${id}`) })
  const expenses = useQuery({ queryKey: ['supplier', id, 'expenses', page], queryFn: () => api.list<Expense>(`/suppliers/${id}/expenses`, { page }), enabled: can('expenses.view_all') })

  const archive = useMutation({
    mutationFn: () => api.del(`/suppliers/${id}`),
    onSuccess: () => {
      toast.success('Supplier archived')
      void qc.invalidateQueries({ queryKey: ['suppliers'] })
      navigate('/app/suppliers')
    },
    onError: (e) => toast.error(e),
  })

  if (isLoading) return <PageLoader />
  if (error || !s) return <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>
  const cur = company?.currency

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Suppliers', to: '/app/suppliers' }, { label: s.name }]}
        title={<span className="flex items-center gap-3"><Avatar name={s.name} />{s.name}</span>}
        actions={
          can('suppliers.manage') && (
            <>
              <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Edit</Button>
              <Button variant="ghost" icon={<Archive className="size-4" />} onClick={() => setArchiving(true)}>Archive</Button>
            </>
          )
        }
      />
      <div className="mb-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
        {s.contact_person && <span className="inline-flex items-center gap-1.5"><User className="size-4" />{s.contact_person}</span>}
        {s.email && <span className="inline-flex items-center gap-1.5"><Mail className="size-4" />{s.email}</span>}
        {s.phone && <span className="inline-flex items-center gap-1.5"><Phone className="size-4" />{s.phone}</span>}
        {s.bank_details && <span>Bank: {s.bank_details}</span>}
      </div>
      {s.stats && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Outstanding liabilities" value={formatMoney(s.stats.outstanding_liabilities, cur)} tone="danger" hint="Approved, not yet paid" />
          <StatCard label="Pending approval" value={formatMoney(s.stats.pending_approval, cur)} tone="warning" />
          <StatCard label="Total paid" value={formatMoney(s.stats.total_paid, cur)} tone="success" />
          <StatCard label="Expenses" value={String(s.stats.expenses_count)} tone="primary" />
        </div>
      )}
      {can('expenses.view_all') && (
        <Card>
          <CardHeader title="Supplier expenses" />
          <DataTable
            rows={expenses.data?.data}
            loading={expenses.isLoading}
            error={expenses.error}
            rowKey={(e) => e.id}
            onRowClick={(e) => navigate(`/app/expenses/${e.id}`)}
            columns={[
              { key: 'ref', header: 'Reference', cell: (e) => <span className="font-semibold text-ink">{e.reference}</span> },
              { key: 'title', header: 'Title', cell: (e) => e.title },
              { key: 'date', header: 'Date', hideOnMobile: true, cell: (e) => formatDate(e.expense_date) },
              { key: 'status', header: 'Status', cell: (e) => <StatusBadge status={e.status} /> },
              { key: 'amount', header: 'Amount', align: 'right', cell: (e) => <Amount value={e.amount} currency={e.currency} className="font-semibold text-ink" /> },
            ]}
          />
          <Pagination meta={expenses.data?.meta} onPage={setPage} />
        </Card>
      )}
      <SupplierFormModal open={editing} onClose={() => setEditing(false)} supplier={s} />
      <ConfirmDialog open={archiving} onClose={() => setArchiving(false)} onConfirm={() => archive.mutate()} loading={archive.isPending} title={`Archive ${s.name}?`} description="Suppliers with unpaid expenses cannot be archived. History is preserved." confirmLabel="Archive" />
    </>
  )
}
