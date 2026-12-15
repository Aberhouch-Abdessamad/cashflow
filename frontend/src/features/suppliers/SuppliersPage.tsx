import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Plus, Truck } from 'lucide-react'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { useListParams } from '@/hooks/useListParams'
import { Avatar, Button, Card, DataTable, EmptyState, Pagination, Select, StatusBadge } from '@/components/ui'
import { Amount, PageHeader, SearchInput, Toolbar } from '@/components/shared'
import type { Supplier } from '@/types'
import { SupplierFormModal } from './SupplierFormModal'

export default function SuppliersPage() {
  const { company, can } = useAuth()
  const navigate = useNavigate()
  const [f, setF] = useListParams({ search: '', active: '' })
  const [creating, setCreating] = useState(false)
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['suppliers', company?.id, f], queryFn: () => api.list<Supplier>('/suppliers', f), placeholderData: (p) => p })

  return (
    <>
      <PageHeader title="Suppliers" description="Vendors you pay, with outstanding liabilities from approved expenses." actions={can('suppliers.manage') && <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>New supplier</Button>} />
      <Card>
        <Toolbar>
          <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search suppliers" className="lg:w-80" />
          <Select containerClassName="lg:ml-auto" value={f.active} onChange={(e) => setF({ active: e.target.value })} placeholder="All suppliers" options={[{ value: '1', label: 'Active' }, { value: '0', label: 'Inactive' }]} />
        </Toolbar>
        <DataTable
          rows={data?.data}
          loading={isLoading}
          error={error}
          onRetry={() => void refetch()}
          rowKey={(s) => s.id}
          onRowClick={(s) => navigate(`/app/suppliers/${s.id}`)}
          empty={<EmptyState icon={<Truck className="size-6" />} title="No suppliers yet" description="Add vendors to track what you owe and what you've paid." />}
          columns={[
            { key: 'name', header: 'Supplier', cell: (s) => <div className="flex items-center gap-3"><Avatar name={s.name} size="sm" /><div className="min-w-0"><p className="truncate font-semibold text-ink">{s.name}</p><p className="truncate text-xs text-muted">{s.contact_person ?? s.email ?? '—'}</p></div></div> },
            { key: 'phone', header: 'Phone', hideOnMobile: true, cell: (s) => s.phone ?? '—' },
            { key: 'count', header: 'Expenses', align: 'center', hideOnMobile: true, cell: (s) => s.expenses_count ?? 0 },
            { key: 'status', header: 'Status', hideOnMobile: true, cell: (s) => <StatusBadge status={s.is_active ? 'active' : 'disabled'} /> },
            { key: 'paid', header: 'Total paid', align: 'right', hideOnMobile: true, cell: (s) => <Amount value={s.total_paid} currency={company?.currency} /> },
            { key: 'owed', header: 'Outstanding', align: 'right', cell: (s) => <Amount value={s.outstanding_liabilities} currency={company?.currency} className="font-semibold text-ink" /> },
          ]}
        />
        <Pagination meta={data?.meta} onPage={(p) => setF({ page: String(p) })} />
      </Card>
      <SupplierFormModal open={creating} onClose={() => setCreating(false)} onSaved={(s) => navigate(`/app/suppliers/${s.id}`)} />
    </>
  )
}
