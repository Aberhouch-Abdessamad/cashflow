import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Ban, CheckCircle2, CreditCard, Pencil } from 'lucide-react'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { formatDate, formatDateTime, formatMoney, timeAgo } from '@/lib/format'
import { isoDate, ROLE_LABELS } from '@/lib/utils'
import { useToast } from '@/context/ToastContext'
import { Badge, Button, Card, CardHeader, ConfirmDialog, DataTable, DefinitionList, ErrorState, Input, Modal, MoneyInput, PageLoader, Select, StatCard, StatusBadge } from '@/components/ui'
import { PageHeader } from '@/components/shared'
import type { Plan, Subscription } from '@/types'

interface CompanyDetail {
  id: string; name: string; slug: string; email: string | null; phone: string | null; country: string | null; currency: string; industry: string | null; status: string; suspension_reason: string | null; created_at: string
  owner: { id: number; name: string; email: string } | null
  subscription: Subscription | null
  subscriptions: Subscription[]
  members: { id: number; name: string; email: string; status: string; role: string | null; last_login_at: string | null }[]
  usage: { accounts: number; transactions: number; invoices: number; last_activity: string | null }
}

export default function AdminCompanyDetailPage() {
  const { id } = useParams()
  const toast = useToast()
  const qc = useQueryClient()
  const [modal, setModal] = useState<null | 'suspend' | 'reactivate' | 'subscription' | 'payment'>(null)
  const { data: c, isLoading, error, refetch } = useQuery({ queryKey: ['admin', 'company', id], queryFn: () => api.get<CompanyDetail>(`/admin/companies/${id}`) })
  const invalidate = () => void qc.invalidateQueries({ queryKey: ['admin'] })
  const status = useMutation({
    mutationFn: (body: { status: string; reason?: string }) => api.patch(`/admin/companies/${id}/status`, body),
    onSuccess: (r) => { toast.success(r.message ?? 'Updated'); invalidate(); setModal(null) },
    onError: (e) => toast.error(e),
  })

  if (isLoading) return <PageLoader />
  if (error || !c) return <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>
  const sub = c.subscription

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Companies', to: '/admin/companies' }, { label: c.name }]}
        title={<span className="flex items-center gap-3">{c.name} <StatusBadge status={c.status} /></span>}
        description={`${c.slug} · ${c.currency} · created ${formatDate(c.created_at)}`}
        actions={
          <>
            <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setModal('subscription')}>Manage subscription</Button>
            <Button variant="secondary" icon={<CreditCard className="size-4" />} disabled={!sub} onClick={() => setModal('payment')}>Record payment</Button>
            {c.status === 'active'
              ? <Button variant="danger" icon={<Ban className="size-4" />} onClick={() => setModal('suspend')}>Suspend</Button>
              : <Button variant="success" icon={<CheckCircle2 className="size-4" />} onClick={() => setModal('reactivate')}>Reactivate</Button>}
          </>
        }
      />
      {c.status === 'suspended' && c.suspension_reason && <div className="mb-6 rounded-xl border border-danger-100 bg-danger-50 p-4 text-sm text-danger-700 dark:border-danger-700/30 dark:bg-danger-700/10 dark:text-danger-500">Suspended: {c.suspension_reason}</div>}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Members" value={c.members.length} />
        <StatCard label="Accounts" value={c.usage.accounts} />
        <StatCard label="Transactions" value={c.usage.transactions.toLocaleString()} />
        <StatCard label="Last activity" value={c.usage.last_activity ? timeAgo(c.usage.last_activity) : '—'} hint={`${c.usage.invoices} invoices`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Members" />
            <DataTable rows={c.members} rowKey={(m) => m.id} columns={[
              { key: 'n', header: 'Name', cell: (m) => <div><p className="font-semibold text-ink">{m.name}</p><p className="text-xs text-muted">{m.email}</p></div> },
              { key: 'r', header: 'Role', cell: (m) => <Badge>{ROLE_LABELS[m.role ?? ''] ?? '—'}</Badge> },
              { key: 's', header: 'Status', cell: (m) => <StatusBadge status={m.status} /> },
              { key: 'l', header: 'Last login', align: 'right', hideOnMobile: true, cell: (m) => timeAgo(m.last_login_at) },
            ]} />
          </Card>
          <Card>
            <CardHeader title="Subscription history" />
            <DataTable dense rows={c.subscriptions} rowKey={(s) => s.id} columns={[
              { key: 'p', header: 'Plan', cell: (s) => s.plan?.name },
              { key: 's', header: 'Status', cell: (s) => <StatusBadge status={s.status} /> },
              { key: 'c', header: 'Cycle', cell: (s) => s.billing_cycle },
              { key: 'a', header: 'Amount', align: 'right', cell: (s) => formatMoney(s.amount, s.currency) },
              { key: 'e', header: 'Ends', align: 'right', cell: (s) => formatDate(s.ends_at ?? s.trial_ends_at) },
            ]} />
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Current subscription" />
            <div className="px-5 py-2">
              <DefinitionList items={[
                { label: 'Plan', value: sub?.plan?.name },
                { label: 'Status', value: sub && <StatusBadge status={sub.status} /> },
                { label: 'Billing', value: sub && `${formatMoney(sub.amount, sub.currency)} / ${sub.billing_cycle}` },
                { label: 'Trial ends', value: formatDate(sub?.trial_ends_at) },
                { label: 'Period ends', value: formatDate(sub?.ends_at) },
                { label: 'Access', value: sub?.grants_access ? <span className="text-success-600">Granted</span> : <span className="text-danger-600">Read-only</span> },
              ]} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Company" />
            <div className="px-5 py-2">
              <DefinitionList items={[
                { label: 'Owner', value: c.owner && <span>{c.owner.name}<br /><span className="text-xs text-muted">{c.owner.email}</span></span> },
                { label: 'Email', value: c.email },
                { label: 'Phone', value: c.phone },
                { label: 'Country', value: c.country },
                { label: 'Industry', value: c.industry },
                { label: 'Created', value: formatDateTime(c.created_at) },
              ]} />
            </div>
          </Card>
          <p className="text-xs text-muted">Platform administrators see aggregate usage only — tenant financial records stay private to each company.</p>
        </div>
      </div>
      <ConfirmDialog open={modal === 'suspend'} onClose={() => setModal(null)} onConfirm={(reason) => status.mutate({ status: 'suspended', reason })} loading={status.isPending} title={`Suspend ${c.name}?`} description="Members keep read-only access to their data but cannot make changes." confirmLabel="Suspend company" requireReason />
      <ConfirmDialog open={modal === 'reactivate'} onClose={() => setModal(null)} onConfirm={() => status.mutate({ status: 'active' })} loading={status.isPending} tone="success" title={`Reactivate ${c.name}?`} confirmLabel="Reactivate" />
      <SubscriptionModal open={modal === 'subscription'} onClose={() => setModal(null)} companyId={c.id} sub={sub} onDone={invalidate} />
      <PaymentModal open={modal === 'payment'} onClose={() => setModal(null)} companyId={c.id} sub={sub} onDone={invalidate} />
    </>
  )
}

function SubscriptionModal({ open, onClose, companyId, sub, onDone }: { open: boolean; onClose: () => void; companyId: string; sub: Subscription | null; onDone: () => void }) {
  const toast = useToast()
  const { data: plans } = useQuery({ queryKey: ['admin', 'plans'], queryFn: () => api.get<Plan[]>('/admin/plans'), enabled: open })
  const { register, handleSubmit, setError, formState } = useForm<{ plan_id: string; status: string; billing_cycle: string; amount: string; ends_at: string; trial_ends_at: string; notes: string }>({
    values: { plan_id: String(sub?.plan?.id ?? ''), status: sub?.status ?? 'active', billing_cycle: sub?.billing_cycle ?? 'monthly', amount: '', ends_at: sub?.ends_at?.slice(0, 10) ?? '', trial_ends_at: sub?.trial_ends_at?.slice(0, 10) ?? '', notes: sub?.notes ?? '' },
  })
  const submit = handleSubmit(async (v) => {
    try {
      const r = await api.put(`/admin/companies/${companyId}/subscription`, { ...v, amount: v.amount || null, ends_at: v.ends_at || null, trial_ends_at: v.trial_ends_at || null, notes: v.notes || null })
      toast.success(r.message ?? 'Saved')
      onDone()
      onClose()
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })
  return (
    <Modal open={open} onClose={onClose} title="Manage subscription" description="Changing plan or billing cycle starts a new subscription record; history is preserved." footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={formState.isSubmitting} onClick={submit}>Save</Button></>}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Plan" options={(plans ?? []).map((p) => ({ value: String(p.id), label: `${p.name} (${formatMoney(p.price_monthly, p.currency)}/mo)` }))} {...register('plan_id')} />
          <Select label="Status" options={['trialing', 'active', 'past_due', 'cancelled', 'expired'].map((s) => ({ value: s, label: s.replace('_', ' ') }))} {...register('status')} />
          <Select label="Billing cycle" options={[{ value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} {...register('billing_cycle')} />
          <MoneyInput label="Custom amount" hint="Leave empty for plan price" {...register('amount')} />
          <Input label="Trial ends" type="date" {...register('trial_ends_at')} />
          <Input label="Period ends" type="date" {...register('ends_at')} />
        </div>
        <Input label="Internal notes" {...register('notes')} />
      </form>
    </Modal>
  )
}

function PaymentModal({ open, onClose, companyId, sub, onDone }: { open: boolean; onClose: () => void; companyId: string; sub: Subscription | null; onDone: () => void }) {
  const toast = useToast()
  const { register, handleSubmit, setError, formState } = useForm<{ amount: string; paid_at: string; method: string; reference: string }>({ values: { amount: sub?.amount ?? '', paid_at: isoDate(), method: 'bank_transfer', reference: '' } })
  const submit = handleSubmit(async (v) => {
    try {
      const r = await api.post(`/admin/companies/${companyId}/payments`, v)
      toast.success(r.message ?? 'Recorded')
      onDone()
      onClose()
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })
  return (
    <Modal open={open} onClose={onClose} icon={<CreditCard className="size-5" />} title="Record subscription payment" description="For payments received offline. Extends the subscription by one billing cycle." footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={formState.isSubmitting} onClick={submit}>Record payment</Button></>}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyInput label="Amount" required currency={sub?.currency} error={formState.errors.amount?.message} {...register('amount')} />
          <Input label="Paid on" type="date" max={isoDate()} required {...register('paid_at')} />
          <Select label="Method" options={[{ value: 'bank_transfer', label: 'Bank transfer' }, { value: 'card', label: 'Card' }, { value: 'cash', label: 'Cash' }, { value: 'cheque', label: 'Cheque' }, { value: 'other', label: 'Other' }]} {...register('method')} />
          <Input label="Reference" {...register('reference')} />
        </div>
      </form>
    </Modal>
  )
}
