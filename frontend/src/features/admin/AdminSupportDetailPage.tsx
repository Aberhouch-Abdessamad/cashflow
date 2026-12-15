import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Send } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDateTime, titleCase } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useToast } from '@/context/ToastContext'
import { Button, Card, CardHeader, DefinitionList, ErrorState, PageLoader, Select, StatusBadge, Textarea } from '@/components/ui'
import { PageHeader } from '@/components/shared'
import type { SupportTicket } from '@/types'

export default function AdminSupportDetailPage() {
  const { id } = useParams()
  const toast = useToast()
  const qc = useQueryClient()
  const [reply, setReply] = useState('')
  const [nextStatus, setNextStatus] = useState('waiting')
  const { data: t, isLoading, error, refetch } = useQuery({ queryKey: ['admin', 'support', 'detail', id], queryFn: () => api.get<SupportTicket>(`/admin/support/${id}`) })
  const send = useMutation({
    mutationFn: () => api.post(`/admin/support/${id}/reply`, { message: reply, status: nextStatus }),
    onSuccess: () => { setReply(''); toast.success('Reply sent'); void qc.invalidateQueries({ queryKey: ['admin', 'support'] }) },
    onError: (e) => toast.error(e),
  })
  const update = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch(`/admin/support/${id}`, body),
    onSuccess: () => { toast.success('Updated'); void qc.invalidateQueries({ queryKey: ['admin', 'support'] }) },
    onError: (e) => toast.error(e),
  })
  if (isLoading) return <PageLoader />
  if (error || !t) return <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>
  return (
    <>
      <PageHeader breadcrumbs={[{ label: 'Support', to: '/admin/support' }, { label: t.reference }]} title={t.subject} description={<span className="flex items-center gap-2">{t.reference} · <StatusBadge status={t.status} /> <StatusBadge status={t.priority} /></span>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {t.messages?.map((m) => (
            <div key={m.id} className={cn('flex', m.is_staff ? 'justify-end' : 'justify-start')}>
              <div className={cn('max-w-[85%] rounded-2xl px-4 py-3', m.is_staff ? 'rounded-tr-sm bg-navy-800 text-white' : 'rounded-tl-sm border border-line bg-surface')}>
                <p className={cn('text-xs font-semibold', m.is_staff ? 'text-primary-300' : 'text-primary-600')}>{m.author}{m.is_staff && ' (staff)'}</p>
                <p className="mt-1 text-sm whitespace-pre-line">{m.body}</p>
                <p className={cn('mt-1 text-[11px]', m.is_staff ? 'text-navy-300' : 'text-muted')}>{formatDateTime(m.created_at)}</p>
              </div>
            </div>
          ))}
          <Card className="p-4">
            <Textarea rows={4} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply to the customer…" />
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
              <Select containerClassName="sm:w-56" value={nextStatus} onChange={(e) => setNextStatus(e.target.value)} options={[{ value: 'waiting', label: 'Set to: Waiting on customer' }, { value: 'in_progress', label: 'Set to: In progress' }, { value: 'resolved', label: 'Set to: Resolved' }, { value: 'closed', label: 'Set to: Closed' }]} />
              <Button icon={<Send className="size-4" />} disabled={!reply.trim()} loading={send.isPending} onClick={() => send.mutate()}>Send reply</Button>
            </div>
          </Card>
        </div>
        <Card>
          <CardHeader title="Ticket" />
          <div className="space-y-4 p-5">
            <DefinitionList items={[
              { label: 'Company', value: t.company && <Link to={`/admin/companies/${t.company.id}`} className="text-primary-600 hover:underline">{t.company.name}</Link> },
              { label: 'Requester', value: t.user ? <span>{t.user.name}<br /><span className="text-xs text-muted">{t.requester_email}</span></span> : '—' },
              { label: 'Category', value: titleCase(t.category) },
              { label: 'Opened', value: formatDateTime(t.created_at) },
            ]} />
            <Select label="Status" value={t.status} onChange={(e) => update.mutate({ status: e.target.value })} options={['open', 'in_progress', 'waiting', 'resolved', 'closed'].map((s) => ({ value: s, label: titleCase(s) }))} />
            <Select label="Priority" value={t.priority} onChange={(e) => update.mutate({ priority: e.target.value })} options={['low', 'normal', 'high', 'urgent'].map((s) => ({ value: s, label: titleCase(s) }))} />
            <Select label="Assignee" value={t.assignee ? String(t.assignee.id) : ''} placeholder="Unassigned" onChange={(e) => update.mutate({ assigned_to: e.target.value || null })} options={(t.staff ?? []).map((s) => ({ value: String(s.id), label: s.name }))} />
          </div>
        </Card>
      </div>
    </>
  )
}
