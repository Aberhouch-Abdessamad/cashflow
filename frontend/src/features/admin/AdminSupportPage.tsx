import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { timeAgo, titleCase } from '@/lib/format'
import { useListParams } from '@/hooks/useListParams'
import { Card, DataTable, Pagination, Select, StatusBadge, Tabs } from '@/components/ui'
import { PageHeader, SearchInput, Toolbar } from '@/components/shared'
import type { SupportTicket } from '@/types'

export default function AdminSupportPage() {
  const navigate = useNavigate()
  const [f, setF] = useListParams({ status: 'open,in_progress,waiting', priority: '', search: '' })
  const { data, isLoading, error } = useQuery({ queryKey: ['admin', 'support', f], queryFn: () => api.list<SupportTicket, { counts: Record<string, number> }>('/admin/support', f), placeholderData: (p) => p })
  const c = data?.meta.counts ?? {}
  return (
    <>
      <PageHeader title="Support requests" description="Tickets opened by companies." />
      <Card>
        <Tabs className="px-5" value={f.status} onChange={(v) => setF({ status: v })} tabs={[
          { value: 'open,in_progress,waiting', label: 'Active', count: (c.open ?? 0) + (c.in_progress ?? 0) + (c.waiting ?? 0) },
          { value: 'open', label: 'Open', count: c.open ?? 0 },
          { value: 'resolved', label: 'Resolved', count: c.resolved ?? 0 },
          { value: 'closed', label: 'Closed', count: c.closed ?? 0 },
          { value: '', label: 'All' },
        ]} />
        <Toolbar>
          <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search subject or reference" className="lg:w-72" />
          <Select containerClassName="lg:ml-auto lg:w-44" value={f.priority} onChange={(e) => setF({ priority: e.target.value })} placeholder="Any priority" options={['urgent', 'high', 'normal', 'low'].map((p) => ({ value: p, label: titleCase(p) }))} />
        </Toolbar>
        <DataTable rows={data?.data} loading={isLoading} error={error} rowKey={(t) => t.id} onRowClick={(t) => navigate(`/admin/support/${t.id}`)} columns={[
          { key: 's', header: 'Request', cell: (t) => <div><p className="font-semibold text-ink">{t.subject}</p><p className="text-xs text-muted">{t.reference} · {titleCase(t.category)}</p></div> },
          { key: 'c', header: 'Company', cell: (t) => t.company?.name ?? '—' },
          { key: 'p', header: 'Priority', cell: (t) => <StatusBadge status={t.priority} /> },
          { key: 'st', header: 'Status', cell: (t) => <StatusBadge status={t.status} /> },
          { key: 'a', header: 'Assignee', hideOnMobile: true, cell: (t) => t.assignee?.name ?? '—' },
          { key: 'u', header: 'Updated', align: 'right', cell: (t) => timeAgo(t.last_reply_at ?? t.created_at) },
        ]} />
        <Pagination meta={data?.meta} onPage={(p) => setF({ page: String(p) })} />
      </Card>
    </>
  )
}
