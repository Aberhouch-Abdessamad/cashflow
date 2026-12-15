import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, CheckCheck, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDateTime, timeAgo } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { Button, ButtonLink, Card, EmptyState, ErrorState, IconButton, Pagination, SegmentedControl, Skeleton } from '@/components/ui'
import { PageHeader } from '@/components/shared'
import type { AppNotification } from '@/types'

export default function NotificationsPage() {
  const { company } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [filter, setFilter] = useState<'all' | 'unread'>('all')
  const [page, setPage] = useState(1)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['notifications', 'page', company?.id, filter, page],
    queryFn: () => api.list<AppNotification, { unread_count: number }>('/notifications', { unread: filter === 'unread' ? 1 : undefined, page }),
  })
  const invalidate = () => void qc.invalidateQueries({ queryKey: ['notifications'] })
  const readAll = useMutation({ mutationFn: () => api.post('/notifications/read-all'), onSuccess: invalidate })
  const remove = useMutation({ mutationFn: (id: string) => api.del(`/notifications/${id}`), onSuccess: invalidate })

  const dot = { info: 'bg-primary-500', success: 'bg-success-500', warning: 'bg-warning-500', danger: 'bg-danger-500' }

  return (
    <>
      <PageHeader
        title="Notifications"
        description={data ? `${data.meta.unread_count} unread` : undefined}
        actions={
          <>
            <ButtonLink to="/app/settings/notifications" variant="ghost">Preferences</ButtonLink>
            <Button variant="secondary" icon={<CheckCheck className="size-4" />} loading={readAll.isPending} onClick={() => readAll.mutate()}>Mark all read</Button>
          </>
        }
      />
      <SegmentedControl className="mb-4" value={filter} onChange={(v) => { setFilter(v); setPage(1) }} options={[{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread' }]} />
      <Card>
        {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : isLoading ? (
          <div className="space-y-3 p-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div>
        ) : !data?.data.length ? (
          <EmptyState icon={<Bell className="size-6" />} title="No notifications" description="You're all caught up." />
        ) : (
          <ul className="divide-y divide-line">
            {data.data.map((n) => (
              <li key={n.id} className={cn('group flex items-start gap-4 px-5 py-4', !n.read_at && 'bg-primary-50/40 dark:bg-primary-900/10')}>
                <span className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', dot[n.level])} />
                <button
                  className="min-w-0 flex-1 text-left"
                  onClick={async () => {
                    if (!n.read_at) await api.post(`/notifications/${n.id}/read`).catch(() => undefined)
                    invalidate()
                    if (n.url) navigate(n.url)
                  }}
                >
                  <p className="text-sm font-semibold text-ink">{n.title}</p>
                  <p className="mt-0.5 text-sm text-muted">{n.body}</p>
                  <p className="mt-1 text-xs text-muted" title={formatDateTime(n.created_at)}>{timeAgo(n.created_at)}</p>
                </button>
                <IconButton label="Delete notification" className="opacity-0 group-hover:opacity-100" onClick={() => remove.mutate(n.id)}>
                  <Trash2 className="size-4" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        <Pagination meta={data?.meta} onPage={setPage} />
      </Card>
    </>
  )
}
