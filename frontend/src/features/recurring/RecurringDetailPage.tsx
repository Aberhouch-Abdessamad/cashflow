import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Pause, Pencil, Play, PlayCircle, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDate, formatDateTime, titleCase } from '@/lib/format'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Button, Card, CardHeader, ConfirmDialog, DataTable, DefinitionList, ErrorState, PageLoader, StatusBadge } from '@/components/ui'
import { Amount, PageHeader } from '@/components/shared'
import type { RecurringTransaction } from '@/types'
import { RecurringFormModal } from './RecurringFormModal'

export default function RecurringDetailPage() {
  const { id } = useParams()
  const { can } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const { data: r, isLoading, error, refetch } = useQuery({ queryKey: ['recurring', 'detail', id], queryFn: () => api.get<RecurringTransaction>(`/recurring/${id}`) })
  const act = useMutation({
    mutationFn: (path: string) => api.post(`/recurring/${id}/${path}`),
    onSuccess: (res) => {
      toast.success(res.message ?? 'Done')
      ;['recurring', 'transactions', 'accounts', 'dashboard'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }))
    },
    onError: (e) => toast.error(e),
  })
  const remove = useMutation({
    mutationFn: () => api.del(`/recurring/${id}`),
    onSuccess: (res) => {
      toast.success(res.message ?? 'Deleted')
      void qc.invalidateQueries({ queryKey: ['recurring'] })
      navigate('/app/recurring')
    },
    onError: (e) => toast.error(e),
  })

  if (isLoading) return <PageLoader />
  if (error || !r) return <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>
  const manage = can('recurring.manage')

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Recurring', to: '/app/recurring' }, { label: r.name }]}
        title={<span className="flex items-center gap-3">{r.name} <StatusBadge status={r.status} /></span>}
        description={`${titleCase(r.frequency)} ${r.type} · ${r.account?.name}`}
        actions={
          manage && (
            <>
              {r.status === 'active' && <Button variant="secondary" icon={<PlayCircle className="size-4" />} loading={act.isPending} onClick={() => act.mutate('run')}>Run due now</Button>}
              {r.status === 'active' && <Button variant="secondary" icon={<Pause className="size-4" />} onClick={() => act.mutate('pause')}>Pause</Button>}
              {r.status === 'paused' && <Button variant="secondary" icon={<Play className="size-4" />} onClick={() => act.mutate('resume')}>Resume</Button>}
              <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Edit</Button>
              <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setDeleting(true)}>Delete</Button>
            </>
          )
        }
      />
      {r.last_error && r.failure_count > 0 && (
        <div className="mb-6 flex gap-3 rounded-xl border border-danger-100 bg-danger-50 p-4 text-sm text-danger-700 dark:border-danger-700/30 dark:bg-danger-700/10 dark:text-danger-500">
          <AlertTriangle className="size-5 shrink-0" />
          <div><p className="font-semibold">Last run failed ({r.failure_count}×)</p><p>{r.last_error}</p><p className="mt-1 text-xs">Failed dates are retried up to 3 times, then skipped.</p></div>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Execution history" />
          <DataTable
            rows={r.executions}
            rowKey={(e) => e.id}
            columns={[
              { key: 'date', header: 'Scheduled for', cell: (e) => formatDate(e.scheduled_for) },
              { key: 'status', header: 'Result', cell: (e) => <StatusBadge status={e.status} /> },
              { key: 'attempts', header: 'Attempts', align: 'center', cell: (e) => e.attempts },
              { key: 'tx', header: 'Transaction', cell: (e) => (e.transaction ? <Link to={`/app/transactions/${e.transaction.id}`} className="font-medium text-primary-600 hover:underline">{e.transaction.reference}</Link> : <span className="text-xs text-danger-600">{e.error}</span>) },
              { key: 'at', header: 'Executed', hideOnMobile: true, cell: (e) => formatDateTime(e.executed_at) },
            ]}
          />
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Schedule" />
            <div className="px-5 py-2">
              <DefinitionList
                items={[
                  { label: 'Amount', value: <Amount value={r.amount} currency={r.account?.currency} direction={r.type === 'income' ? 'in' : 'out'} colored /> },
                  { label: 'Frequency', value: titleCase(r.frequency) },
                  { label: 'Starts', value: formatDate(r.start_date) },
                  { label: 'Ends', value: r.end_date ? formatDate(r.end_date) : 'Never' },
                  { label: 'Runs', value: `${r.occurrences_count}${r.max_occurrences ? ` of ${r.max_occurrences}` : ''}` },
                  { label: 'Next run', value: formatDate(r.next_run_date) },
                  { label: 'Last run', value: formatDate(r.last_run_date) },
                  { label: 'Category', value: r.category?.name },
                  { label: 'Counterparty', value: r.counterparty },
                ]}
              />
            </div>
          </Card>
          <Card>
            <CardHeader title="Upcoming" description="Forecast — not yet posted" />
            <ul className="divide-y divide-line">
              {r.upcoming?.length ? r.upcoming.map((d) => <li key={d} className="px-5 py-2.5 text-sm text-ink-2">{formatDate(d)}</li>) : <li className="px-5 py-6 text-center text-sm text-muted">No upcoming runs.</li>}
            </ul>
          </Card>
        </div>
      </div>
      <RecurringFormModal open={editing} onClose={() => { setEditing(false); void refetch() }} item={r} />
      <ConfirmDialog open={deleting} onClose={() => setDeleting(false)} onConfirm={() => remove.mutate()} loading={remove.isPending} title="Delete this schedule?" description="Future runs stop. Transactions already posted remain in the ledger." confirmLabel="Delete" />
    </>
  )
}
