import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Building2 } from 'lucide-react'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { Button, ButtonLink, Input, PageLoader } from '@/components/ui'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import type { Session } from '@/types'

interface InvitationInfo {
  email: string
  company: string
  role: string
  inviter: string | null
  has_account: boolean
  expires_at: string
}

export default function AcceptInvitationPage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const { acceptSession } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const { data, isLoading, error } = useQuery({
    queryKey: ['invitation', token],
    queryFn: () => api.get<InvitationInfo>(`/invitations/${token}`),
    enabled: token.length === 64,
    retry: false,
  })
  const { register, handleSubmit, setError, formState } = useForm<{ name: string; password: string; password_confirmation: string }>()

  const onSubmit = handleSubmit(async (v) => {
    try {
      const { data: res, message } = await api.post<{ token: string; session: Session }>('/invitations/accept', { token, ...v })
      acceptSession(res.token, res.session)
      toast.success(message ?? 'Invitation accepted')
      navigate('/app', { replace: true })
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })

  if (isLoading) return <AuthLayout title="Loading invitation…"><PageLoader /></AuthLayout>
  if (!token || error || !data) {
    return (
      <AuthLayout title="Invitation unavailable" subtitle="This invitation is invalid, has expired or was already used.">
        <ButtonLink to="/login" className="w-full">Go to sign in</ButtonLink>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title={`Join ${data.company}`} subtitle={`${data.inviter ?? 'A teammate'} invited you as ${data.role}.`}>
      <div className="mb-6 flex items-center gap-3 rounded-xl border border-line bg-surface-2 p-4">
        <div className="flex size-10 items-center justify-center rounded-lg bg-primary-600 text-white">
          <Building2 className="size-5" />
        </div>
        <div className="text-sm">
          <p className="font-semibold text-ink">{data.company}</p>
          <p className="text-muted">{data.email}</p>
        </div>
      </div>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {data.has_account ? (
          <Input label="Your FLOWCASH password" type="password" autoComplete="current-password" required error={formState.errors.password?.message} {...register('password', { required: 'Enter your password' })} />
        ) : (
          <>
            <Input label="Full name" required error={formState.errors.name?.message} {...register('name', { required: 'Enter your name' })} />
            <Input label="Create a password" type="password" autoComplete="new-password" required hint="At least 8 characters with letters and numbers" error={formState.errors.password?.message} {...register('password', { required: 'Choose a password', minLength: { value: 8, message: 'At least 8 characters' } })} />
            <Input label="Confirm password" type="password" autoComplete="new-password" required error={formState.errors.password_confirmation?.message} {...register('password_confirmation', { required: 'Confirm your password' })} />
          </>
        )}
        <Button type="submit" size="lg" className="w-full" loading={formState.isSubmitting}>
          Accept invitation
        </Button>
      </form>
    </AuthLayout>
  )
}
