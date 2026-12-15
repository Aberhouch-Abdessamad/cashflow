import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { LifeBuoy, Plus, Send } from 'lucide-react'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { formatDateTime, timeAgo, titleCase } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Button, Card, DataTable, EmptyState, ErrorState, Input, Modal, PageLoader, Pagination, Select, StatusBadge, Textarea } from '@/components/ui'
import { PageHeader } from '@/components/shared'
import type { SupportTicket } from '@/types'

export function SupportListPage() {
  const { company, can } = useAuth()
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [creating, setCreating] = useState(false)
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['support', company?.id, page], queryFn: () => api.list<SupportTicket>('/support', { page }) })
  return (
    <>
      <PageHeader title="Support" description="Get help from the FLOWCASH team." actions={can('support.manage') && <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>New request</Button>} />
      <Card>
        <DataTable
          rows={data?.data}
          loading={isLoading}
          error={error}
          onRetry={() => void refetch()}
          rowKey={(t) => t.id}
          onRowClick={(t) => navigate(`/app/support/${t.id}`)}
          empty={<EmptyState icon={<LifeBuoy className="size-6" />} title="No support requests" description="Questions, billing or technical issues — we're here to help." action={can('support.manage') ? <Button size="sm" onClick={() => setCreating(true)}>Contact support</Button> : undefined} />}
          columns={[
            { key: 'ref', header: 'Request', cell: (t) => <div><p className="font-semibold text-ink">{t.subject}</p><p className="text-xs text-muted">{t.reference} · {titleCase(t.category)}</p></div> },
            { key: 'by', header: 'Opened by', hideOnMobile: true, cell: (t) => t.user?.name },
            { key: 'priority', header: 'Priority', hideOnMobile: true, cell: (t) => <StatusBadge status={t.priority} /> },
            { key: 'status', header: 'Status', cell: (t) => <StatusBadge status={t.status} /> },
            { key: 'updated', header: 'Last update', align: 'right', cell: (t) => timeAgo(t.last_reply_at ?? t.created_at) },
          ]}
        />
        <Pagination meta={data?.meta} onPage={setPage} />
      </Card>
      <NewTicketModal open={creating} onClose={() => setCreating(false)} />
    </>
  )
}

function NewTicketModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { register, handleSubmit, setError, reset, formState } = useForm<{ subject: string; category: string; priority: string; message: string }>({ defaultValues: { subject: '', category: 'general', priority: 'normal', message: '' } })
  const submit = handleSubmit(async (v) => {
    try {
      const r = await api.post<SupportTicket>('/support', v)
      toast.success(r.message ?? 'Request submitted')
      void qc.invalidateQueries({ queryKey: ['support'] })
      reset()
      onClose()
      navigate(`/app/support/${r.data.id}`)
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })
  return (
    <Modal open={open} onClose={onClose} icon={<LifeBuoy className="size-5" />} title="New support request" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={formState.isSubmitting} onClick={submit}>Submit</Button></>}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Subject" required error={formState.errors.subject?.message} {...register('subject', { required: 'Enter a subject' })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Category" options={['general', 'billing', 'technical', 'account', 'feature_request'].map((c) => ({ value: c, label: titleCase(c) }))} {...register('category')} />
          <Select label="Priority" options={['low', 'normal', 'high', 'urgent'].map((c) => ({ value: c, label: titleCase(c) }))} {...register('priority')} />
        </div>
        <Textarea label="How can we help?" rows={6} required error={formState.errors.message?.message} {...register('message', { required: 'Describe your request' })} />
      </form>
    </Modal>
  )
}

export function SupportDetailPage() {
  const { id } = useParams()
  const toast = useToast()
  const qc = useQueryClient()
  const [reply, setReply] = useState('')
  const { data: t, isLoading, error, refetch } = useQuery({ queryKey: ['support', 'detail', id], queryFn: () => api.get<SupportTicket>(`/support/${id}`) })
  const send = useMutation({
    mutationFn: () => api.post<SupportTicket>(`/support/${id}/reply`, { message: reply }),
    onSuccess: () => {
      setReply('')
      void qc.invalidateQueries({ queryKey: ['support'] })
    },
    onError: (e) => toast.error(e),
  })
  if (isLoading) return <PageLoader />
  if (error || !t) return <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>
  return (
    <>
      <PageHeader breadcrumbs={[{ label: 'Support', to: '/app/support' }, { label: t.reference }]} title={t.subject} description={<span className="flex items-center gap-2">{t.reference} · {titleCase(t.category)} · <StatusBadge status={t.status} /></span>} />
      <div className="mx-auto max-w-3xl space-y-4">
        {t.messages?.map((m) => (
          <div key={m.id} className={cn('flex', m.is_staff ? 'justify-start' : 'justify-end')}>
            <div className={cn('max-w-[85%] rounded-2xl px-4 py-3', m.is_staff ? 'rounded-tl-sm border border-line bg-surface' : 'rounded-tr-sm bg-primary-600 text-white')}>
              <p className={cn('text-xs font-semibold', m.is_staff ? 'text-primary-600' : 'text-primary-100')}>{m.author}</p>
              <p className="mt-1 text-sm whitespace-pre-line">{m.body}</p>
              <p className={cn('mt-1 text-[11px]', m.is_staff ? 'text-muted' : 'text-primary-100')}>{formatDateTime(m.created_at)}</p>
            </div>
          </div>
        ))}
        {t.status !== 'closed' ? (
          <Card className="p-4">
            <Textarea rows={3} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply…" />
            <div className="mt-3 flex justify-end">
              <Button icon={<Send className="size-4" />} disabled={!reply.trim()} loading={send.isPending} onClick={() => send.mutate()}>Send reply</Button>
            </div>
          </Card>
        ) : (
          <p className="text-center text-sm text-muted">This request is closed. <Link to="/app/support" className="font-semibold text-primary-600">Open a new one</Link> if you need more help.</p>
        )}
      </div>
    </>
  )
}
