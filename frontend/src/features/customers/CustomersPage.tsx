import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Plus, Users } from 'lucide-react'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { useListParams } from '@/hooks/useListParams'
import { Avatar, Button, Card, DataTable, EmptyState, Pagination, Select, StatusBadge } from '@/components/ui'
import { Amount, PageHeader, SearchInput, Toolbar } from '@/components/shared'
import type { Customer } from '@/types'
import { CustomerFormModal } from './CustomerFormModal'

export default function CustomersPage() {
  const { company, can } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [f, setF] = useListParams({ search: '', active: '', sort: '' })
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    if (params.get('new')) {
      setCreating(true)
      params.delete('new')
      setParams(params, { replace: true })
    }
  }, [params, setParams])

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['customers', company?.id, f],
    queryFn: () => api.list<Customer>('/customers', f),
    placeholderData: (p) => p,
  })

  return (
    <>
      <PageHeader title="Customers" description="Clients you invoice, with outstanding balances and history." actions={can('customers.manage') && <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>New customer</Button>} />
      <Card>
        <Toolbar>
          <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search name, email or company" className="lg:w-80" />
          <div className="flex gap-2 lg:ml-auto">
            <Select value={f.active} onChange={(e) => setF({ active: e.target.value })} placeholder="All customers" options={[{ value: '1', label: 'Active' }, { value: '0', label: 'Inactive' }]} />
            <Select value={f.sort} onChange={(e) => setF({ sort: e.target.value })} options={[{ value: '', label: 'Sort by name' }, { value: 'balance', label: 'Sort by balance' }]} />
          </div>
        </Toolbar>
        <DataTable
          rows={data?.data}
          loading={isLoading}
          error={error}
          onRetry={() => void refetch()}
          rowKey={(c) => c.id}
          onRowClick={(c) => navigate(`/app/customers/${c.id}`)}
          empty={<EmptyState icon={<Users className="size-6" />} title="No customers yet" description="Add your first customer to start invoicing." action={can('customers.manage') ? <Button size="sm" onClick={() => setCreating(true)}>Add customer</Button> : undefined} />}
          columns={[
            {
              key: 'name',
              header: 'Customer',
              cell: (c) => (
                <div className="flex items-center gap-3">
                  <Avatar name={c.name} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{c.name}</p>
                    <p className="truncate text-xs text-muted">{c.email ?? c.company_name ?? '—'}</p>
                  </div>
                </div>
              ),
            },
            { key: 'phone', header: 'Phone', hideOnMobile: true, cell: (c) => c.phone ?? '—' },
            { key: 'city', header: 'Location', hideOnMobile: true, cell: (c) => [c.city, c.country].filter(Boolean).join(', ') || '—' },
            { key: 'invoices', header: 'Invoices', align: 'center', hideOnMobile: true, cell: (c) => c.invoices_count ?? 0 },
            { key: 'status', header: 'Status', hideOnMobile: true, cell: (c) => <StatusBadge status={c.is_active ? 'active' : 'disabled'} /> },
            { key: 'balance', header: 'Outstanding', align: 'right', cell: (c) => <Amount value={c.outstanding_balance} currency={c.currency ?? company?.currency} className="font-semibold text-ink" /> },
          ]}
        />
        <Pagination meta={data?.meta} onPage={(p) => setF({ page: String(p) })} />
      </Card>
      <CustomerFormModal open={creating} onClose={() => setCreating(false)} onSaved={(c) => navigate(`/app/customers/${c.id}`)} />
    </>
  )
}
