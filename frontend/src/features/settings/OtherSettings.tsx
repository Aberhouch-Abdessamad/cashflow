import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { formatDateTime, titleCase } from '@/lib/format'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { useCategories } from '@/hooks/useLookups'
import { Badge, Button, Card, CardHeader, ConfirmDialog, DataTable, Input, Modal, Pagination, Select, Switch } from '@/components/ui'
import { ColorDot, SearchInput, Toolbar } from '@/components/shared'
import type { AuditLog, Category } from '@/types'

const COLORS = ['#2563EB', '#60A5FA', '#16A36A', '#0F8256', '#D99A32', '#DC4C4C', '#5B7BA6', '#172C45', '#94A3B8']

export function CategorySettings() {
  const toast = useToast()
  const qc = useQueryClient()
  const { data, isLoading, error } = useCategories()
  const [type, setType] = useState<'income' | 'expense'>('expense')
  const [editing, setEditing] = useState<Category | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Category | null>(null)
  const { register, handleSubmit, reset, setError, setValue, watch, formState } = useForm<{ name: string; color: string }>()
  const invalidate = () => void qc.invalidateQueries({ queryKey: ['categories'] })

  const open = (c: Category | 'new') => {
    setEditing(c)
    reset({ name: c === 'new' ? '' : c.name, color: c === 'new' ? COLORS[0] : c.color ?? COLORS[0] })
  }
  const save = handleSubmit(async (v) => {
    try {
      const r = editing === 'new' ? await api.post('/categories', { ...v, type }) : await api.put(`/categories/${(editing as Category).id}`, v)
      toast.success(r.message ?? 'Saved')
      invalidate()
      setEditing(null)
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })
  const toggle = useMutation({
    mutationFn: (c: Category) => api.put(`/categories/${c.id}`, { name: c.name, is_active: !c.is_active }),
    onSuccess: invalidate,
    onError: (e) => toast.error(e),
  })
  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/categories/${id}`),
    onSuccess: () => { toast.success('Category deleted'); invalidate(); setDeleting(null) },
    onError: (e) => { toast.error(e); setDeleting(null) },
  })

  return (
    <Card>
      <CardHeader
        title="Categories"
        description="Organize income and expenses for reporting."
        action={
          <>
            <Select value={type} onChange={(e) => setType(e.target.value as 'income' | 'expense')} options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]} />
            <Button size="sm" icon={<Plus className="size-4" />} onClick={() => open('new')}>Add</Button>
          </>
        }
      />
      <DataTable
        rows={data?.filter((c) => c.type === type)}
        loading={isLoading}
        error={error}
        rowKey={(c) => c.id}
        columns={[
          { key: 'name', header: 'Name', cell: (c) => <span className="inline-flex items-center gap-2 font-semibold text-ink"><ColorDot color={c.color} />{c.name}</span> },
          { key: 'count', header: 'Transactions', align: 'center', cell: (c) => c.transactions_count ?? 0 },
          { key: 'active', header: 'Active', cell: (c) => <Switch checked={c.is_active} onChange={() => toggle.mutate(c)} /> },
          { key: 'actions', header: '', align: 'right', cell: (c) => <div className="flex justify-end gap-1"><Button size="xs" variant="ghost" onClick={() => open(c)}>Edit</Button>{!c.transactions_count && <Button size="xs" variant="ghost" onClick={() => setDeleting(c)}>Delete</Button>}</div> },
        ]}
      />
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? `New ${type} category` : 'Edit category'} footer={<><Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button><Button loading={formState.isSubmitting} onClick={save}>Save</Button></>}>
        <form onSubmit={save} className="space-y-4">
          <Input label="Name" required error={formState.errors.name?.message} {...register('name', { required: 'Required' })} />
          <div className="flex gap-2">
            {COLORS.map((c) => <button key={c} type="button" onClick={() => setValue('color', c)} className={`size-7 rounded-full ring-offset-2 ring-offset-surface ${watch('color') === c ? 'ring-2 ring-primary-500' : ''}`} style={{ backgroundColor: c }} aria-label={c} />)}
          </div>
        </form>
      </Modal>
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => deleting && remove.mutate(deleting.id)} loading={remove.isPending} title={`Delete ${deleting?.name}?`} description="Only unused categories can be deleted. Deactivate used categories instead." confirmLabel="Delete" />
    </Card>
  )
}

export function AuditLogTable({ endpoint, showCompany }: { endpoint: string; showCompany?: boolean }) {
  const { company } = useAuth()
  const [search, setSearch] = useState('')
  const [event, setEvent] = useState('')
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState<number | null>(null)
  const { data, isLoading, error } = useQuery({ queryKey: ['audit', endpoint, company?.id, search, event, page], queryFn: () => api.list<AuditLog>(endpoint, { search, event, page }), placeholderData: (p) => p })
  const prefixes = ['auth', 'transaction', 'transfer', 'account', 'invoice', 'expense', 'budget', 'recurring', 'member', 'company', 'admin']
  return (
    <>
      <Toolbar>
        <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1) }} placeholder="Search events" className="lg:w-72" />
        <Select containerClassName="lg:w-48" value={event} onChange={(e) => { setEvent(e.target.value); setPage(1) }} placeholder="All events" options={prefixes.map((p) => ({ value: p, label: titleCase(p) }))} />
      </Toolbar>
      <DataTable
        dense
        rows={data?.data}
        loading={isLoading}
        error={error}
        rowKey={(l) => l.id}
        onRowClick={(l) => setExpanded(expanded === l.id ? null : l.id)}
        columns={[
          { key: 'x', header: '', cell: (l) => (expanded === l.id ? <ChevronDown className="size-4 text-muted" /> : <ChevronRight className="size-4 text-muted" />) },
          { key: 'when', header: 'When', cell: (l) => <span className="whitespace-nowrap">{formatDateTime(l.created_at)}</span> },
          { key: 'event', header: 'Event', cell: (l) => (
            <div className="max-w-md">
              <Badge tone={l.event.startsWith('admin') ? 'navy' : l.event.includes('revers') || l.event.includes('fail') ? 'warning' : 'neutral'}>{l.event}</Badge>
              {l.description && <p className="mt-1 text-xs text-muted">{l.description}</p>}
              {expanded === l.id && (
                <pre className="mt-2 max-w-xl overflow-x-auto rounded-lg bg-surface-2 p-3 text-[11px] whitespace-pre-wrap text-ink-2">{JSON.stringify({ before: l.old_values, after: l.new_values, subject: l.subject_type ? `${l.subject_type}#${l.subject_id}` : null, ua: l.user_agent }, null, 2)}</pre>
              )}
            </div>
          ) },
          ...(showCompany ? [{ key: 'company', header: 'Company', cell: (l: AuditLog) => l.company?.name ?? '—' }] : []),
          { key: 'user', header: 'User', cell: (l) => l.user?.name ?? 'System' },
          { key: 'ip', header: 'IP', hideOnMobile: true, cell: (l) => <span className="font-mono text-xs">{l.ip_address ?? '—'}</span> },
        ]}
      />
      <Pagination meta={data?.meta} onPage={setPage} />
    </>
  )
}

export function AuditSettings() {
  return (
    <Card>
      <CardHeader title="Audit log" description="Append-only record of security and financial events in this company." />
      <AuditLogTable endpoint="/audit-logs" />
    </Card>
  )
}
