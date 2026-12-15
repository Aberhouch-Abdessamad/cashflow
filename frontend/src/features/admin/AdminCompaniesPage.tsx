import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { useListParams } from '@/hooks/useListParams'
import { Card, DataTable, Pagination, Select, StatusBadge } from '@/components/ui'
import { PageHeader, SearchInput, Toolbar } from '@/components/shared'

interface Row { id: string; name: string; email: string | null; country: string | null; currency: string; status: string; users_count: number; owner: { name: string; email: string } | null; plan: string | null; subscription_status: string | null; created_at: string }

export default function AdminCompaniesPage() {
  const navigate = useNavigate()
  const [f, setF] = useListParams({ search: '', status: '' })
  const { data, isLoading, error } = useQuery({ queryKey: ['admin', 'companies', f], queryFn: () => api.list<Row>('/admin/companies', f), placeholderData: (p) => p })
  return (
    <>
      <PageHeader title="Companies" description="All tenants on the platform." />
      <Card>
        <Toolbar>
          <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search name, email or slug" className="lg:w-80" />
          <Select containerClassName="lg:ml-auto lg:w-48" value={f.status} onChange={(e) => setF({ status: e.target.value })} placeholder="All statuses" options={[{ value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }]} />
        </Toolbar>
        <DataTable
          rows={data?.data}
          loading={isLoading}
          error={error}
          rowKey={(c) => c.id}
          onRowClick={(c) => navigate(`/admin/companies/${c.id}`)}
          columns={[
            { key: 'name', header: 'Company', cell: (c) => <div><p className="font-semibold text-ink">{c.name}</p><p className="text-xs text-muted">{c.email ?? '—'}</p></div> },
            { key: 'owner', header: 'Owner', hideOnMobile: true, cell: (c) => c.owner?.name },
            { key: 'users', header: 'Users', align: 'center', hideOnMobile: true, cell: (c) => c.users_count },
            { key: 'plan', header: 'Plan', cell: (c) => <div className="flex items-center gap-2">{c.plan ?? '—'}{c.subscription_status && <StatusBadge status={c.subscription_status} />}</div> },
            { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
            { key: 'created', header: 'Created', align: 'right', hideOnMobile: true, cell: (c) => formatDate(c.created_at) },
          ]}
        />
        <Pagination meta={data?.meta} onPage={(p) => setF({ page: String(p) })} />
      </Card>
    </>
  )
}
