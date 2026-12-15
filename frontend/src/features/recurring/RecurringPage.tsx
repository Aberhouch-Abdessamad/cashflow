import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Pause, Play, Plus, Repeat } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDate, titleCase } from '@/lib/format'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { useListParams } from '@/hooks/useListParams'
import { Badge, Button, Card, DataTable, EmptyState, IconButton, Pagination, Tabs } from '@/components/ui'
import { Amount, PageHeader } from '@/components/shared'
import { StatusBadge } from '@/components/ui'
import type { RecurringTransaction } from '@/types'
import { RecurringFormModal } from './RecurringFormModal'

export default function RecurringPage() {
  const { company, can } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const qc = useQueryClient()
  const [f, setF] = useListParams({ status: '', type: '' })
  const [creating, setCreating] = useState(false)
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['recurring', company?.id, f], queryFn: () => api.list<RecurringTransaction>('/recurring', f) })
  const toggle = useMutation({
    mutationFn: (r: RecurringTransaction) => api.post(`/recurring/${r.id}/${r.status === 'active' ? 'pause' : 'resume'}`),
    onSuccess: (r) => {
      toast.success(r.message ?? 'Updated')
      void qc.invalidateQueries({ queryKey: ['recurring'] })
    },
    onError: (e) => toast.error(e),
  })

  return (
    <>
      <PageHeader title="Recurring transactions" description="Rent, payroll, subscriptions and retainers that post themselves on schedule." actions={can('recurring.manage') && <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>New schedule</Button>} />
      <Card>
        <Tabs className="px-5" value={f.status} onChange={(v) => setF({ status: v })} tabs={[{ value: '', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'paused', label: 'Paused' }, { value: 'completed', label: 'Completed' }]} />
        <DataTable
          rows={data?.data}
          loading={isLoading}
          error={error}
          onRetry={() => void refetch()}
          rowKey={(r) => r.id}
          onRowClick={(r) => navigate(`/app/recurring/${r.id}`)}
          empty={<EmptyState icon={<Repeat className="size-6" />} title="No recurring transactions" description="Automate predictable income and expenses." action={can('recurring.manage') ? <Button size="sm" onClick={() => setCreating(true)}>New schedule</Button> : undefined} />}
          columns={[
            { key: 'name', header: 'Name', cell: (r) => <div><p className="font-semibold text-ink">{r.name}</p><p className="text-xs text-muted">{r.account?.name}{r.counterparty && ` · ${r.counterparty}`}</p></div> },
            { key: 'type', header: 'Type', hideOnMobile: true, cell: (r) => <Badge tone={r.type === 'income' ? 'success' : 'danger'}>{r.type}</Badge> },
            { key: 'freq', header: 'Frequency', cell: (r) => titleCase(r.frequency) },
            { key: 'next', header: 'Next run', cell: (r) => (r.next_run_date ? formatDate(r.next_run_date) : '—') },
            { key: 'count', header: 'Runs', align: 'center', hideOnMobile: true, cell: (r) => `${r.occurrences_count}${r.max_occurrences ? ` / ${r.max_occurrences}` : ''}` },
            { key: 'status', header: 'Status', cell: (r) => <span className="inline-flex items-center gap-1.5"><StatusBadge status={r.status} />{r.failure_count > 0 && <AlertTriangle className="size-4 text-danger-600" aria-label="Last run failed" />}</span> },
            { key: 'amount', header: 'Amount', align: 'right', cell: (r) => <Amount value={r.amount} direction={r.type === 'income' ? 'in' : 'out'} currency={r.account?.currency} colored className="font-semibold" /> },
            {
              key: 'actions',
              header: '',
              align: 'right',
              cell: (r) =>
                can('recurring.manage') && r.status !== 'completed' ? (
                  <IconButton label={r.status === 'active' ? 'Pause' : 'Resume'} onClick={(e) => { e.stopPropagation(); toggle.mutate(r) }}>
                    {r.status === 'active' ? <Pause className="size-4" /> : <Play className="size-4" />}
                  </IconButton>
                ) : null,
            },
          ]}
        />
        <Pagination meta={data?.meta} onPage={(p) => setF({ page: String(p) })} />
      </Card>
      <RecurringFormModal open={creating} onClose={() => setCreating(false)} />
    </>
  )
}
