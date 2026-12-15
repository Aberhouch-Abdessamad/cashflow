import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Mail } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { Badge, Button, Card, EmptyState, ErrorState, Pagination, PageLoader, Switch } from '@/components/ui'
import { PageHeader } from '@/components/shared'

interface Msg { id: number; name: string; email: string; company: string | null; subject: string | null; message: string; handled_at: string | null; created_at: string }

export default function AdminMessagesPage() {
  const qc = useQueryClient()
  const [unhandled, setUnhandled] = useState(true)
  const [page, setPage] = useState(1)
  const { data, isLoading, error } = useQuery({ queryKey: ['admin', 'messages', unhandled, page], queryFn: () => api.list<Msg>('/admin/contact-messages', { unhandled: unhandled ? 1 : undefined, page }) })
  const handle = useMutation({ mutationFn: (id: number) => api.post(`/admin/contact-messages/${id}/handled`), onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin', 'messages'] }) })
  return (
    <>
      <PageHeader title="Contact messages" description="Enquiries from the public website contact form." actions={<Switch checked={unhandled} onChange={(v) => { setUnhandled(v); setPage(1) }} label="Only unhandled" />} />
      {isLoading ? <PageLoader /> : error ? <Card><ErrorState error={error} /></Card> : !data?.data.length ? (
        <Card><EmptyState icon={<Mail className="size-6" />} title="No messages" description="New contact form submissions appear here." /></Card>
      ) : (
        <div className="space-y-4">
          {data.data.map((m) => (
            <Card key={m.id} className="p-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="font-semibold text-ink">{m.subject || 'No subject'} {m.handled_at && <Badge tone="success" className="ml-2">Handled</Badge>}</p>
                  <p className="text-sm text-muted">{m.name} · <a href={`mailto:${m.email}`} className="text-primary-600 hover:underline">{m.email}</a>{m.company && ` · ${m.company}`} · {formatDateTime(m.created_at)}</p>
                </div>
                {!m.handled_at && <Button size="sm" variant="secondary" loading={handle.isPending} onClick={() => handle.mutate(m.id)}>Mark handled</Button>}
              </div>
              <p className="mt-3 text-sm whitespace-pre-line text-ink-2">{m.message}</p>
            </Card>
          ))}
          <Card><Pagination meta={data.meta} onPage={setPage} /></Card>
        </div>
      )}
    </>
  )
}
