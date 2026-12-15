import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, LogOut, MoreHorizontal, Shield, ShieldOff, UserCheck, UserX } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDate, timeAgo } from '@/lib/format'
import { useListParams } from '@/hooks/useListParams'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Avatar, Badge, Button, Card, DataTable, Dropdown, DropdownItem, Pagination, Select, StatusBadge } from '@/components/ui'
import { PageHeader, SearchInput, Toolbar } from '@/components/shared'

interface Row { id: number; name: string; email: string; is_active: boolean; is_super_admin: boolean; email_verified: boolean; companies_count: number; last_login_at: string | null; created_at: string }

export default function AdminUsersPage() {
  const { user } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const [f, setF] = useListParams({ search: '', status: '', admins: '' })
  const { data, isLoading, error } = useQuery({ queryKey: ['admin', 'users', f], queryFn: () => api.list<Row>('/admin/users', f), placeholderData: (p) => p })
  const act = useMutation({
    mutationFn: ({ id, path, body, method }: { id: number; path?: string; body?: unknown; method: 'patch' | 'post' }) => (method === 'patch' ? api.patch(`/admin/users/${id}`, body) : api.post(`/admin/users/${id}/${path}`)),
    onSuccess: (r) => { toast.success(r.message ?? 'Done'); void qc.invalidateQueries({ queryKey: ['admin', 'users'] }) },
    onError: (e) => toast.error(e),
  })
  return (
    <>
      <PageHeader title="Users" description="Every account on the platform." />
      <Card>
        <Toolbar>
          <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search name or email" className="lg:w-80" />
          <div className="flex gap-2 lg:ml-auto">
            <Select value={f.status} onChange={(e) => setF({ status: e.target.value })} placeholder="All users" options={[{ value: 'active', label: 'Active' }, { value: 'disabled', label: 'Disabled' }]} />
            <Select value={f.admins} onChange={(e) => setF({ admins: e.target.value })} options={[{ value: '', label: 'All roles' }, { value: '1', label: 'Super admins' }]} />
          </div>
        </Toolbar>
        <DataTable
          rows={data?.data}
          loading={isLoading}
          error={error}
          rowKey={(u) => u.id}
          columns={[
            { key: 'n', header: 'User', cell: (u) => <div className="flex items-center gap-3"><Avatar name={u.name} size="sm" /><div><p className="font-semibold text-ink">{u.name} {u.is_super_admin && <Badge tone="navy" className="ml-1">Admin</Badge>}</p><p className="text-xs text-muted">{u.email}{!u.email_verified && ' · unverified'}</p></div></div> },
            { key: 'c', header: 'Companies', align: 'center', hideOnMobile: true, cell: (u) => u.companies_count },
            { key: 's', header: 'Status', cell: (u) => <StatusBadge status={u.is_active ? 'active' : 'disabled'} /> },
            { key: 'l', header: 'Last login', hideOnMobile: true, cell: (u) => timeAgo(u.last_login_at) },
            { key: 'j', header: 'Joined', hideOnMobile: true, cell: (u) => formatDate(u.created_at) },
            {
              key: 'a', header: '', align: 'right', cell: (u) => u.id === user?.id ? null : (
                <Dropdown trigger={<Button size="xs" variant="ghost" icon={<MoreHorizontal className="size-4" />} aria-label="User actions" />}>
                  <DropdownItem icon={u.is_active ? <UserX /> : <UserCheck />} onClick={() => act.mutate({ id: u.id, method: 'patch', body: { is_active: !u.is_active } })}>{u.is_active ? 'Disable account' : 'Enable account'}</DropdownItem>
                  <DropdownItem icon={u.is_super_admin ? <ShieldOff /> : <Shield />} onClick={() => act.mutate({ id: u.id, method: 'patch', body: { is_super_admin: !u.is_super_admin } })}>{u.is_super_admin ? 'Remove platform admin' : 'Make platform admin'}</DropdownItem>
                  <DropdownItem icon={<KeyRound />} onClick={() => act.mutate({ id: u.id, method: 'post', path: 'password-reset' })}>Send password reset</DropdownItem>
                  <DropdownItem icon={<LogOut />} onClick={() => act.mutate({ id: u.id, method: 'post', path: 'revoke-sessions' })}>Revoke all sessions</DropdownItem>
                </Dropdown>
              ),
            },
          ]}
        />
        <Pagination meta={data?.meta} onPage={(p) => setF({ page: String(p) })} />
      </Card>
    </>
  )
}
