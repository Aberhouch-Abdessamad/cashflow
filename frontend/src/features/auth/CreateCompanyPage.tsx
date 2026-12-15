import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { LogOut } from 'lucide-react'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { Button, Input, Select } from '@/components/ui'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { CURRENCIES } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { queryClient } from '@/lib/queryClient'
import type { Session } from '@/types'

export default function CreateCompanyPage() {
  const { setSession, logout, company, user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const { register, handleSubmit, setError, formState } = useForm<{ name: string; currency: string; industry: string }>({ defaultValues: { name: '', currency: 'USD', industry: '' } })

  const onSubmit = handleSubmit(async (v) => {
    try {
      const { data } = await api.post<Session>('/companies', v)
      queryClient.clear()
      setSession(data)
      toast.success(`${v.name} is ready`)
      navigate('/app', { replace: true })
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })

  return (
    <AuthLayout
      title={company ? 'Create another company' : `Welcome, ${user?.name?.split(' ')[0] ?? ''}`}
      subtitle={company ? 'Each company has its own accounts, team and data.' : "You aren't part of a company yet. Create one, or ask your administrator for an invitation."}
      footer={
        company ? (
          <button onClick={() => navigate(-1)} className="font-semibold text-primary-600 hover:underline">Cancel</button>
        ) : (
          <button onClick={async () => { await logout(); navigate('/login') }} className="inline-flex items-center gap-1.5 font-semibold text-muted hover:text-ink">
            <LogOut className="size-4" /> Sign out
          </button>
        )
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Input label="Company name" required error={formState.errors.name?.message} {...register('name', { required: 'Enter a company name' })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Base currency" required options={CURRENCIES.map((c) => ({ value: c, label: c }))} {...register('currency')} />
          <Input label="Industry" placeholder="e.g. Retail" {...register('industry')} />
        </div>
        <Button type="submit" size="lg" className="w-full" loading={formState.isSubmitting}>
          Create company
        </Button>
      </form>
    </AuthLayout>
  )
}
