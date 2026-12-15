import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Layers, Mail, MoreHorizontal, Pencil, Plus, Trash2, UserMinus, UserPlus } from 'lucide-react'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { formatDate, timeAgo } from '@/lib/format'
import { ROLE_LABELS } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { useDepartments } from '@/hooks/useLookups'
import { Avatar, Badge, Button, Card, CardHeader, ConfirmDialog, DataTable, Dropdown, DropdownItem, EmptyState, Input, Modal, Select, StatusBadge } from '@/components/ui'
import type { Department, Invitation, Member } from '@/types'

const ASSIGNABLE = ['admin', 'accountant', 'manager', 'employee', 'viewer']

export function TeamSettings() {
  const { company, user, can, refresh } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const manage = can('members.manage')
  const [inviting, setInviting] = useState(false)
  const [editing, setEditing] = useState<Member | null>(null)
  const [removing, setRemoving] = useState<Member | null>(null)
  const { data, isLoading, error } = useQuery({ queryKey: ['members', company?.id], queryFn: () => api.get<{ members: Member[]; invitations: Invitation[] }>('/members') })
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api.get<{ roles: { key: string; label: string; permissions: string[] }[]; permissions: { key: string; label: string }[] }>('/roles'), staleTime: Infinity })
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['members'] })
    void refresh()
  }

  const update = useMutation({
    mutationFn: ({ id, body }: { id: number; body: Record<string, unknown> }) => api.patch(`/members/${id}`, body),
    onSuccess: (r) => { toast.success(r.message ?? 'Updated'); invalidate() },
    onError: (e) => toast.error(e),
  })
  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/members/${id}`),
    onSuccess: (r) => { toast.success(r.message ?? 'Removed'); setRemoving(null); invalidate() },
    onError: (e) => toast.error(e),
  })
  const revoke = useMutation({
    mutationFn: (id: number) => api.del(`/invitations/${id}`),
    onSuccess: () => { toast.success('Invitation revoked'); invalidate() },
    onError: (e) => toast.error(e),
  })

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Team members" description={company?.usage.users.limit ? `${company.usage.users.used} of ${company.usage.users.limit} seats used` : undefined} action={manage && <Button size="sm" icon={<UserPlus className="size-4" />} onClick={() => setInviting(true)}>Invite</Button>} />
        <DataTable
          rows={data?.members}
          loading={isLoading}
          error={error}
          rowKey={(m) => m.id}
          columns={[
            { key: 'name', header: 'Member', cell: (m) => <div className="flex items-center gap-3"><Avatar name={m.name} src={m.avatar_url} size="sm" /><div className="min-w-0"><p className="truncate font-semibold text-ink">{m.name}{m.id === user?.id && <span className="ml-1 text-xs font-normal text-muted">(you)</span>}</p><p className="truncate text-xs text-muted">{m.email}</p></div></div> },
            { key: 'role', header: 'Role', cell: (m) => <Badge tone={m.is_owner ? 'navy' : 'primary'}>{ROLE_LABELS[m.role ?? ''] ?? '—'}</Badge> },
            { key: 'dept', header: 'Department', hideOnMobile: true, cell: (m) => m.department ?? '—' },
            { key: 'status', header: 'Status', hideOnMobile: true, cell: (m) => <StatusBadge status={m.status} /> },
            { key: 'last', header: 'Last active', hideOnMobile: true, cell: (m) => timeAgo(m.last_login_at) },
            {
              key: 'actions',
              header: '',
              align: 'right',
              cell: (m) =>
                manage && !m.is_owner && m.id !== user?.id ? (
                  <Dropdown trigger={<Button size="xs" variant="ghost" icon={<MoreHorizontal className="size-4" />} aria-label="Member actions" />}>
                    <DropdownItem icon={<Pencil />} onClick={() => setEditing(m)}>Edit role & department</DropdownItem>
                    <DropdownItem icon={<UserMinus />} onClick={() => update.mutate({ id: m.id, body: { status: m.status === 'active' ? 'disabled' : 'active' } })}>{m.status === 'active' ? 'Disable access' : 'Restore access'}</DropdownItem>
                    <DropdownItem icon={<Trash2 />} danger onClick={() => setRemoving(m)}>Remove from company</DropdownItem>
                  </Dropdown>
                ) : null,
            },
          ]}
        />
      </Card>

      {!!data?.invitations.length && (
        <Card>
          <CardHeader title="Pending invitations" />
          <ul className="divide-y divide-line">
            {data.invitations.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-5 py-3">
                <Mail className="size-4 text-muted" />
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-ink">{i.email}</p><p className="text-xs text-muted">{ROLE_LABELS[i.role]} · {i.expired ? 'expired' : `expires ${formatDate(i.expires_at)}`}</p></div>
                {manage && <Button size="xs" variant="ghost" onClick={() => revoke.mutate(i.id)}>Revoke</Button>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {roles.data && (
        <Card>
          <CardHeader title="Roles & permissions" description="Roles apply per company. Platform administration is separate." />
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full min-w-[720px] text-xs">
              <thead>
                <tr className="border-b border-line bg-surface-2/70">
                  <th className="px-4 py-2.5 text-left font-semibold text-muted uppercase">Permission</th>
                  {roles.data.roles.map((r) => <th key={r.key} className="px-2 py-2.5 text-center font-semibold text-muted uppercase">{r.label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {roles.data.permissions.map((p) => (
                  <tr key={p.key}>
                    <td className="px-4 py-2 text-ink-2">{p.label}</td>
                    {roles.data.roles.map((r) => <td key={r.key} className="px-2 py-2 text-center">{r.permissions.includes(p.key) ? <span className="text-success-600">●</span> : <span className="text-line">○</span>}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <InviteModal open={inviting} onClose={() => setInviting(false)} onDone={invalidate} />
      <EditMemberModal member={editing} onClose={() => setEditing(null)} onSave={(body) => editing && update.mutate({ id: editing.id, body }, { onSuccess: () => setEditing(null) })} loading={update.isPending} />
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} onConfirm={() => removing && remove.mutate(removing.id)} loading={remove.isPending} title={`Remove ${removing?.name}?`} description="They lose access to this company immediately. Their past activity stays in the audit log." confirmLabel="Remove" />
    </div>
  )
}

function InviteModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const { data: departments } = useDepartments()
  const { register, handleSubmit, setError, reset, formState } = useForm<{ email: string; role: string; department_id: string }>({ defaultValues: { email: '', role: 'employee', department_id: '' } })
  const submit = handleSubmit(async (v) => {
    try {
      const r = await api.post('/members/invite', { ...v, department_id: v.department_id || null })
      toast.success(r.message ?? 'Invitation sent')
      reset()
      onDone()
      onClose()
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })
  return (
    <Modal open={open} onClose={onClose} icon={<UserPlus className="size-5" />} title="Invite a team member" description="They'll receive an email with a link to join (valid 7 days)." footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={formState.isSubmitting} onClick={submit}>Send invitation</Button></>}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Email" type="email" required error={formState.errors.email?.message} {...register('email', { required: 'Enter an email' })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Role" options={ASSIGNABLE.map((r) => ({ value: r, label: ROLE_LABELS[r] }))} {...register('role')} />
          <Select label="Department" placeholder="None" options={(departments ?? []).map((d) => ({ value: String(d.id), label: d.name }))} {...register('department_id')} />
        </div>
      </form>
    </Modal>
  )
}

function EditMemberModal({ member, onClose, onSave, loading }: { member: Member | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void; loading: boolean }) {
  const { data: departments } = useDepartments()
  const { register, handleSubmit } = useForm<{ role: string; department_id: string; job_title: string }>({
    values: { role: member?.role ?? 'employee', department_id: member?.department_id ? String(member.department_id) : '', job_title: member?.job_title ?? '' },
  })
  return (
    <Modal open={!!member} onClose={onClose} title={`Edit ${member?.name ?? ''}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={loading} onClick={handleSubmit((v) => onSave({ ...v, department_id: v.department_id || null, job_title: v.job_title || null }))}>Save</Button></>}>
      <div className="space-y-4">
        <Select label="Role" options={ASSIGNABLE.map((r) => ({ value: r, label: ROLE_LABELS[r] }))} {...register('role')} />
        <Select label="Department" placeholder="None" options={(departments ?? []).map((d) => ({ value: String(d.id), label: d.name }))} {...register('department_id')} />
        <Input label="Job title" {...register('job_title')} />
      </div>
    </Modal>
  )
}

export function DepartmentSettings() {
  const toast = useToast()
  const qc = useQueryClient()
  const { data, isLoading, error } = useDepartments()
  const [editing, setEditing] = useState<Department | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Department | null>(null)
  const { register, handleSubmit, reset, setError, formState } = useForm<{ name: string; code: string }>()
  const invalidate = () => void qc.invalidateQueries({ queryKey: ['departments'] })
  const open = (d: Department | 'new') => {
    setEditing(d)
    reset({ name: d === 'new' ? '' : d.name, code: d === 'new' ? '' : d.code ?? '' })
  }
  const save = handleSubmit(async (v) => {
    try {
      const body = { name: v.name, code: v.code || null, is_active: true }
      const r = editing === 'new' ? await api.post('/departments', body) : await api.put(`/departments/${(editing as Department).id}`, body)
      toast.success(r.message ?? 'Saved')
      invalidate()
      setEditing(null)
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })
  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/departments/${id}`),
    onSuccess: () => { toast.success('Department deleted'); invalidate(); setDeleting(null) },
    onError: (e) => toast.error(e),
  })
  return (
    <Card>
      <CardHeader title="Departments" description="Assign expenses, budgets and people to departments." action={<Button size="sm" icon={<Plus className="size-4" />} onClick={() => open('new')}>Add department</Button>} />
      <DataTable
        rows={data}
        loading={isLoading}
        error={error}
        rowKey={(d) => d.id}
        empty={<EmptyState icon={<Layers className="size-6" />} title="No departments" description="Create departments like Marketing, Operations or Engineering." />}
        columns={[
          { key: 'name', header: 'Name', cell: (d) => <span className="font-semibold text-ink">{d.name}</span> },
          { key: 'code', header: 'Code', cell: (d) => d.code ?? '—' },
          { key: 'actions', header: '', align: 'right', cell: (d) => <div className="flex justify-end gap-1"><Button size="xs" variant="ghost" onClick={() => open(d)}>Edit</Button><Button size="xs" variant="ghost" onClick={() => setDeleting(d)}>Delete</Button></div> },
        ]}
      />
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'New department' : 'Edit department'} footer={<><Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button><Button loading={formState.isSubmitting} onClick={save}>Save</Button></>}>
        <form onSubmit={save} className="grid gap-4 sm:grid-cols-[1fr_140px]">
          <Input label="Name" required error={formState.errors.name?.message} {...register('name', { required: 'Required' })} />
          <Input label="Code" {...register('code')} />
        </form>
      </Modal>
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => deleting && remove.mutate(deleting.id)} loading={remove.isPending} title={`Delete ${deleting?.name}?`} description="Existing records keep their history; the department is unassigned from them." confirmLabel="Delete" />
    </Card>
  )
}
