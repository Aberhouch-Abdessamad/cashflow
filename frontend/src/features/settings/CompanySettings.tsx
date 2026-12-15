import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { useQuery } from '@tanstack/react-query'
import { Building2, Check, Upload } from 'lucide-react'
import { api, toFormData } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { formatDate, formatMoney } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Badge, Button, Card, CardHeader, Input, Progress, Select, StatusBadge, Textarea } from '@/components/ui'
import type { Plan } from '@/types'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

type Values = {
  name: string
  email: string
  phone: string
  website: string
  address: string
  city: string
  country: string
  tax_number: string
  industry: string
  fiscal_year_start: string
  invoice_prefix: string
  expense_prefix: string
  default_payment_terms: string
  default_tax_rate: string
  invoice_notes: string
  invoice_terms: string
}

export function CompanySettings() {
  const { company, refresh } = useAuth()
  const toast = useToast()
  const logoInput = useRef<HTMLInputElement>(null)
  const { register, handleSubmit, reset, setError, formState } = useForm<Values>()

  useEffect(() => {
    if (!company) return
    reset({
      name: company.name, email: company.email ?? '', phone: company.phone ?? '', website: company.website ?? '', address: company.address ?? '',
      city: company.city ?? '', country: company.country ?? '', tax_number: company.tax_number ?? '', industry: company.industry ?? '',
      fiscal_year_start: String(company.fiscal_year_start), invoice_prefix: company.invoice_prefix, expense_prefix: company.expense_prefix,
      default_payment_terms: String(company.default_payment_terms), default_tax_rate: company.default_tax_rate,
      invoice_notes: company.invoice_notes ?? '', invoice_terms: company.invoice_terms ?? '',
    })
  }, [company, reset])

  const save = handleSubmit(async (v) => {
    try {
      const body = Object.fromEntries(Object.entries(v).map(([k, val]) => [k, val === '' ? null : val]))
      if (body.country) body.country = String(body.country).toUpperCase()
      const r = await api.put('/company', body)
      toast.success(r.message ?? 'Saved')
      await refresh()
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })

  const uploadLogo = async (file: File) => {
    try {
      await api.post('/company/logo', toFormData({ logo: file }), { headers: { 'Content-Type': 'multipart/form-data' } })
      toast.success('Logo updated')
      await refresh()
    } catch (e) {
      toast.error(e)
    }
  }

  const e = formState.errors
  return (
    <form onSubmit={save} className="space-y-6">
      <Card>
        <CardHeader title="Company profile" description="Shown on invoices and documents." />
        <div className="space-y-4 p-5">
          <div className="flex items-center gap-4">
            <div className="flex size-16 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-2">
              {company?.logo_url ? <img src={company.logo_url} alt="" className="size-full object-contain p-1" /> : <Building2 className="size-6 text-muted" />}
            </div>
            <div>
              <Button size="sm" variant="secondary" icon={<Upload className="size-4" />} onClick={() => logoInput.current?.click()}>Upload logo</Button>
              <p className="mt-1 text-xs text-muted">PNG, JPG or WEBP · max 2 MB</p>
              <input ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(ev) => { const f = ev.target.files?.[0]; if (f) void uploadLogo(f); ev.target.value = '' }} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Company name" required error={e.name?.message} {...register('name', { required: 'Required' })} />
            <Input label="Industry" {...register('industry')} />
            <Input label="Email" type="email" error={e.email?.message} {...register('email')} />
            <Input label="Phone" {...register('phone')} />
            <Input label="Website" placeholder="https://" error={e.website?.message} {...register('website')} />
            <Input label="Tax ID" {...register('tax_number')} />
          </div>
          <Input label="Address" {...register('address')} />
          <div className="grid gap-4 sm:grid-cols-3">
            <Input label="City" {...register('city')} />
            <Input label="Country (ISO)" maxLength={2} error={e.country?.message} {...register('country')} />
            <Input label="Base currency" value={company?.currency ?? ''} disabled hint="Fixed after creation" readOnly />
          </div>
        </div>
      </Card>
      <Card>
        <CardHeader title="Financial settings" />
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
          <Select label="Fiscal year starts" options={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))} {...register('fiscal_year_start')} />
          <Input label="Default payment terms" type="number" min={0} max={365} trailing="days" {...register('default_payment_terms')} />
          <Input label="Default tax rate" inputMode="decimal" trailing="%" error={e.default_tax_rate?.message} {...register('default_tax_rate')} />
          <Input label="Invoice prefix" error={e.invoice_prefix?.message} hint={`Next: ${company?.invoice_prefix}${String(company?.next_invoice_number ?? 1).padStart(5, '0')}`} {...register('invoice_prefix')} />
          <Input label="Expense prefix" error={e.expense_prefix?.message} {...register('expense_prefix')} />
        </div>
        <div className="grid gap-4 px-5 pb-5 md:grid-cols-2">
          <Textarea label="Default invoice notes" rows={3} {...register('invoice_notes')} />
          <Textarea label="Default invoice terms" rows={3} {...register('invoice_terms')} />
        </div>
      </Card>
      <div className="flex justify-end"><Button type="submit" loading={formState.isSubmitting}>Save settings</Button></div>
    </form>
  )
}

export function BillingSettings() {
  const { company } = useAuth()
  const navigate = useNavigate()
  const { data: plans } = useQuery({ queryKey: ['public', 'plans'], queryFn: () => api.get<Plan[]>('/plans') })
  const sub = company?.subscription
  const usage = company?.usage
  const meter = (label: string, u?: { used: number; limit: number | null }) =>
    u && (
      <div>
        <div className="flex justify-between text-sm"><span className="font-medium text-ink">{label}</span><span className="text-muted">{u.used} / {u.limit ?? '∞'}</span></div>
        {u.limit ? <Progress className="mt-1.5" value={(u.used / u.limit) * 100} /> : <div className="mt-1.5 h-2 rounded-full bg-success-100 dark:bg-success-700/20" />}
      </div>
    )

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Current plan" />
        <div className="grid gap-6 p-5 md:grid-cols-2">
          <div>
            <div className="flex items-center gap-3">
              <p className="text-2xl font-bold text-ink">{sub?.plan?.name ?? '—'}</p>
              {sub && <StatusBadge status={sub.status} />}
            </div>
            {sub && <p className="mt-1 text-sm text-muted">{formatMoney(sub.amount, sub.currency)} / {sub.billing_cycle === 'yearly' ? 'year' : 'month'}</p>}
            <ul className="mt-4 space-y-1.5 text-sm text-muted">
              {sub?.status === 'trialing' && sub.trial_ends_at && <li>Trial ends <strong className="text-ink">{formatDate(sub.trial_ends_at)}</strong></li>}
              {sub?.ends_at && <li>Current period ends <strong className="text-ink">{formatDate(sub.ends_at)}</strong></li>}
              {!sub?.grants_access && <li className="text-danger-600">Your workspace is read-only until the plan is renewed.</li>}
            </ul>
            {company?.is_owner && (
              <Button className="mt-5" onClick={() => navigate('/app/support')}>Contact us to change plan</Button>
            )}
          </div>
          <div className="space-y-4">
            {meter('Team members', usage?.users)}
            {meter('Financial accounts', usage?.accounts)}
            {meter('Invoices this month', usage?.invoices_this_month)}
          </div>
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-3">
        {plans?.map((p) => (
          <Card key={p.id} className={cn('p-5', sub?.plan?.id === p.id && 'border-primary-500 ring-4 ring-primary-500/10')}>
            <div className="flex items-center justify-between"><p className="font-bold text-ink">{p.name}</p>{sub?.plan?.id === p.id && <Badge tone="primary">Current</Badge>}</div>
            <p className="mt-2 text-2xl font-bold text-ink tabular">{formatMoney(p.price_monthly, p.currency)}<span className="text-sm font-normal text-muted">/mo</span></p>
            <ul className="mt-4 space-y-2 text-sm">{p.features.map((f) => <li key={f} className="flex gap-2 text-ink-2"><Check className="mt-0.5 size-4 text-success-600" />{f}</li>)}</ul>
          </Card>
        ))}
      </div>
      <p className="text-xs text-muted">Billing is handled by the FLOWCASH team via invoice or bank transfer. Online card payments are not enabled in this installation.</p>
    </div>
  )
}
