import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Check, Package, Pencil, Plus, Star, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { formatMoney } from '@/lib/format'
import { useToast } from '@/context/ToastContext'
import { Badge, Button, Card, Checkbox, ConfirmDialog, EmptyState, ErrorState, Input, Modal, MoneyInput, PageLoader, Textarea } from '@/components/ui'
import { PageHeader } from '@/components/shared'
import type { Plan } from '@/types'

type Values = { name: string; slug: string; description: string; price_monthly: string; price_yearly: string; currency: string; max_users: string; max_accounts: string; max_invoices_per_month: string; features: string; is_active: boolean; is_public: boolean; is_featured: boolean; sort_order: string }

export default function AdminPlansPage() {
  const toast = useToast()
  const qc = useQueryClient()
  const [editing, setEditing] = useState<Plan | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Plan | null>(null)
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['admin', 'plans'], queryFn: () => api.get<Plan[]>('/admin/plans') })
  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/admin/plans/${id}`),
    onSuccess: () => { toast.success('Plan deleted'); void qc.invalidateQueries({ queryKey: ['admin', 'plans'] }); setDeleting(null) },
    onError: (e) => { toast.error(e); setDeleting(null) },
  })
  if (isLoading) return <PageLoader />
  if (error) return <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>
  return (
    <>
      <PageHeader title="Subscription plans" description="Plans shown on the pricing page and their limits." actions={<Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>New plan</Button>} />
      {!data?.length ? <Card><EmptyState icon={<Package className="size-6" />} title="No plans" description="Create plans to offer on the pricing page." /></Card> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.map((p) => (
            <Card key={p.id} className="flex flex-col p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="flex items-center gap-2 text-lg font-bold text-ink">{p.name}{p.is_featured && <Star className="size-4 fill-warning-500 text-warning-500" />}</p>
                  <p className="text-xs text-muted">{p.slug} · {p.subscriptions_count ?? 0} subscriptions</p>
                </div>
                <div className="flex gap-1">{!p.is_active && <Badge>Inactive</Badge>}{!p.is_public && <Badge tone="warning">Hidden</Badge>}</div>
              </div>
              <p className="mt-3 text-2xl font-bold text-ink tabular">{formatMoney(p.price_monthly, p.currency)}<span className="text-sm font-normal text-muted">/mo</span></p>
              <p className="text-xs text-muted">{formatMoney(p.price_yearly, p.currency)}/year</p>
              <p className="mt-3 text-sm text-muted">{p.description}</p>
              <p className="mt-3 text-xs text-ink-2">Users {p.max_users ?? '∞'} · Accounts {p.max_accounts ?? '∞'} · Invoices/mo {p.max_invoices_per_month ?? '∞'}</p>
              <ul className="mt-3 flex-1 space-y-1.5 text-sm">{p.features.map((f) => <li key={f} className="flex gap-2 text-ink-2"><Check className="mt-0.5 size-4 text-success-600" />{f}</li>)}</ul>
              <div className="mt-4 flex gap-2 border-t border-line pt-4">
                <Button size="sm" variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(p)}>Edit</Button>
                <Button size="sm" variant="ghost" icon={<Trash2 className="size-4" />} disabled={!!p.subscriptions_count} onClick={() => setDeleting(p)}>Delete</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <PlanModal plan={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={() => deleting && remove.mutate(deleting.id)} loading={remove.isPending} title={`Delete ${deleting?.name}?`} description="Plans with subscriptions cannot be deleted — deactivate them instead." confirmLabel="Delete" />
    </>
  )
}

function PlanModal({ plan, onClose }: { plan: Plan | 'new' | null; onClose: () => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const p = plan && plan !== 'new' ? plan : null
  const { register, handleSubmit, setError, formState } = useForm<Values>({
    values: {
      name: p?.name ?? '', slug: p?.slug ?? '', description: p?.description ?? '', price_monthly: p?.price_monthly ?? '', price_yearly: p?.price_yearly ?? '', currency: p?.currency ?? 'USD',
      max_users: p?.max_users ? String(p.max_users) : '', max_accounts: p?.max_accounts ? String(p.max_accounts) : '', max_invoices_per_month: p?.max_invoices_per_month ? String(p.max_invoices_per_month) : '',
      features: (p?.features ?? []).join('\n'), is_active: p?.is_active ?? true, is_public: p?.is_public ?? true, is_featured: p?.is_featured ?? false, sort_order: String(p?.sort_order ?? 0),
    },
  })
  const submit = handleSubmit(async (v) => {
    const body = {
      ...v,
      max_users: v.max_users || null, max_accounts: v.max_accounts || null, max_invoices_per_month: v.max_invoices_per_month || null,
      features: v.features.split('\n').map((s) => s.trim()).filter(Boolean),
      sort_order: Number(v.sort_order) || 0,
    }
    try {
      const r = p ? await api.put(`/admin/plans/${p.id}`, body) : await api.post('/admin/plans', body)
      toast.success(r.message ?? 'Saved')
      void qc.invalidateQueries({ queryKey: ['admin', 'plans'] })
      void qc.invalidateQueries({ queryKey: ['public', 'plans'] })
      onClose()
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })
  const e = formState.errors
  return (
    <Modal open={!!plan} onClose={onClose} size="lg" icon={<Package className="size-5" />} title={p ? `Edit ${p.name}` : 'New plan'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={formState.isSubmitting} onClick={submit}>Save plan</Button></>}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label="Name" required error={e.name?.message} {...register('name', { required: 'Required' })} />
          <Input label="Slug" required error={e.slug?.message} {...register('slug', { required: 'Required' })} />
          <Input label="Currency" maxLength={3} {...register('currency')} />
        </div>
        <Input label="Description" {...register('description')} />
        <div className="grid gap-4 sm:grid-cols-3">
          <MoneyInput label="Monthly price" required error={e.price_monthly?.message} {...register('price_monthly')} />
          <MoneyInput label="Yearly price" required error={e.price_yearly?.message} {...register('price_yearly')} />
          <Input label="Sort order" type="number" min={0} {...register('sort_order')} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label="Max users" type="number" min={1} placeholder="Unlimited" {...register('max_users')} />
          <Input label="Max accounts" type="number" min={1} placeholder="Unlimited" {...register('max_accounts')} />
          <Input label="Max invoices / month" type="number" min={1} placeholder="Unlimited" {...register('max_invoices_per_month')} />
        </div>
        <Textarea label="Features (one per line)" rows={5} {...register('features')} />
        <div className="flex flex-wrap gap-6">
          <Checkbox label="Active" {...register('is_active')} />
          <Checkbox label="Shown on pricing page" {...register('is_public')} />
          <Checkbox label="Featured" {...register('is_featured')} />
        </div>
      </form>
    </Modal>
  )
}
