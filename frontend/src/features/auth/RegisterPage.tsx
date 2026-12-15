import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Check } from 'lucide-react'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { Button, Checkbox, Input, Select } from '@/components/ui'
import { applyApiErrors } from '@/lib/forms'
import { api } from '@/lib/api'
import { CURRENCIES } from '@/lib/utils'
import type { Plan } from '@/types'

const schema = z
  .object({
    name: z.string().trim().min(2, 'Enter your full name').max(120),
    email: z.string().trim().email('Enter a valid email address'),
    company_name: z.string().trim().min(2, 'Enter your company name').max(150),
    currency: z.string().length(3),
    plan: z.string().optional(),
    password: z.string().min(8, 'At least 8 characters').regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number'),
    password_confirmation: z.string(),
    terms: z.boolean().refine((v) => v, 'You must accept the terms'),
  })
  .refine((d) => d.password === d.password_confirmation, { path: ['password_confirmation'], message: 'Passwords do not match' })
type Values = z.infer<typeof schema>

export default function RegisterPage() {
  const { register: registerAccount } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { data: plans } = useQuery({ queryKey: ['public', 'plans'], queryFn: () => api.get<Plan[]>('/plans') })

  const { register, handleSubmit, setError, setValue, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', email: '', company_name: '', currency: 'USD', plan: params.get('plan') ?? '', password: '', password_confirmation: '', terms: false },
  })

  useEffect(() => {
    const p = params.get('plan')
    if (p) setValue('plan', p)
  }, [params, setValue])

  const onSubmit = handleSubmit(async (v) => {
    try {
      await registerAccount({ ...v, plan: v.plan || undefined })
      toast.success('Welcome to FLOWCASH!', 'Check your inbox to verify your email address.')
      navigate('/app', { replace: true })
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })

  const e = formState.errors
  return (
    <AuthLayout
      title="Create your workspace"
      subtitle="Free for 14 days. No credit card required."
      wide
      aside={
        <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-[#64748B]">
          {['Every feature included', 'Invite your team', 'Cancel any time'].map((t) => (
            <li key={t} className="inline-flex items-center gap-1.5"><Check className="size-4 text-[#16A36A]" />{t}</li>
          ))}
        </ul>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Full name" autoComplete="name" required error={e.name?.message} {...register('name')} />
          <Input label="Work email" type="email" autoComplete="email" required error={e.email?.message} {...register('email')} />
        </div>
        <Input label="Company name" autoComplete="organization" required error={e.company_name?.message} {...register('company_name')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Base currency" required options={CURRENCIES.map((c) => ({ value: c, label: c }))} error={e.currency?.message} hint="Fixed once created" {...register('currency')} />
          <Select
            label="Plan"
            placeholder="Choose later"
            options={(plans ?? []).map((p) => ({ value: p.slug, label: `${p.name} — ${p.currency} ${p.price_monthly}/mo` }))}
            hint="Starts as a free trial"
            {...register('plan')}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Password" type="password" autoComplete="new-password" required error={e.password?.message} {...register('password')} />
          <Input label="Confirm password" type="password" autoComplete="new-password" required error={e.password_confirmation?.message} {...register('password_confirmation')} />
        </div>
        <div>
          <Checkbox
            label={
              <span className="font-normal text-ink-2">
                I agree to the Terms of Service and Privacy Policy.
              </span>
            }
            {...register('terms')}
          />
          {e.terms && <p className="mt-1 text-xs font-medium text-danger-600">{e.terms.message}</p>}
        </div>
        <Button type="submit" size="lg" className="w-full" loading={formState.isSubmitting}>
          Create account
        </Button>
      </form>
    </AuthLayout>
  )
}
