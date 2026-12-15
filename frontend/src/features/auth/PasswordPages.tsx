import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { CheckCircle2, MailCheck, XCircle } from 'lucide-react'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { Button, ButtonLink, Input, Spinner } from '@/components/ui'
import { api, http } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { useToast } from '@/context/ToastContext'
import { useAuth } from '@/context/AuthContext'

export function ForgotPasswordPage() {
  const [sent, setSent] = useState<string | null>(null)
  const toast = useToast()
  const { register, handleSubmit, formState } = useForm<{ email: string }>({
    resolver: zodResolver(z.object({ email: z.string().trim().email('Enter a valid email address') })),
  })
  const onSubmit = handleSubmit(async (v) => {
    try {
      await api.post('/auth/forgot-password', v)
      setSent(v.email)
    } catch (e) {
      toast.error(e)
    }
  })

  return (
    <AuthLayout title="Reset your password" subtitle="We'll email you a secure link to choose a new password." footer={<Link to="/login" className="font-semibold text-primary-600 hover:underline">Back to sign in</Link>}>
      {sent ? (
        <div className="rounded-xl border border-success-100 bg-success-50 p-5 text-sm text-success-700 dark:border-success-700/30 dark:bg-success-700/10 dark:text-success-500">
          <MailCheck className="mb-2 size-6" />
          If an account exists for <strong>{sent}</strong>, a reset link is on its way. The link expires in 60 minutes.
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-5" noValidate>
          <Input label="Email" type="email" autoComplete="email" error={formState.errors.email?.message} {...register('email')} />
          <Button type="submit" size="lg" className="w-full" loading={formState.isSubmitting}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}

const resetSchema = z
  .object({
    password: z.string().min(8, 'At least 8 characters').regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number'),
    password_confirmation: z.string(),
  })
  .refine((d) => d.password === d.password_confirmation, { path: ['password_confirmation'], message: 'Passwords do not match' })

export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const token = params.get('token') ?? ''
  const email = params.get('email') ?? ''
  const { register, handleSubmit, setError, formState } = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema) })

  const onSubmit = handleSubmit(async (v) => {
    try {
      const r = await api.post('/auth/reset-password', { ...v, token, email })
      toast.success(r.message ?? 'Password reset')
      navigate('/login')
    } catch (e) {
      if (!applyApiErrors(e, setError, ['password'])) toast.error(e)
    }
  })

  if (!token || !email) {
    return (
      <AuthLayout title="Invalid reset link" subtitle="This password reset link is incomplete or has expired.">
        <ButtonLink to="/forgot-password" className="w-full">Request a new link</ButtonLink>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Choose a new password" subtitle={`For ${email}`}>
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        <Input label="New password" type="password" autoComplete="new-password" error={formState.errors.password?.message} {...register('password')} />
        <Input label="Confirm new password" type="password" autoComplete="new-password" error={formState.errors.password_confirmation?.message} {...register('password_confirmation')} />
        <Button type="submit" size="lg" className="w-full" loading={formState.isSubmitting}>
          Reset password
        </Button>
      </form>
    </AuthLayout>
  )
}

export function VerifyEmailPage() {
  const [params] = useSearchParams()
  const { status: authStatus, refresh } = useAuth()
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading')
  const [message, setMessage] = useState('')

  useEffect(() => {
    const url = params.get('url')
    if (!url) {
      setState('error')
      setMessage('The verification link is incomplete.')
      return
    }
    // Only follow links that point at our own API.
    const base = http.defaults.baseURL ?? '/api/v1'
    const apiBase = new URL(base, window.location.origin)
    let target: URL
    try {
      target = new URL(url, window.location.origin)
    } catch {
      setState('error')
      setMessage('This verification link is not valid.')
      return
    }
    // When the API is proxied through this origin (relative base URL), call the same path locally.
    const proxied = base.startsWith('/')
    if ((!proxied && target.origin !== apiBase.origin) || !target.pathname.includes('/auth/email/verify/')) {
      setState('error')
      setMessage('This verification link is not valid.')
      return
    }
    const requestUrl = proxied ? `${window.location.origin}${target.pathname}${target.search}` : target.toString()
    http
      .get(requestUrl, { baseURL: '' })
      .then(() => {
        setState('ok')
        if (authStatus === 'authenticated') void refresh()
      })
      .catch((e) => {
        setState('error')
        setMessage(e.message ?? 'The link is invalid or has expired.')
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  return (
    <AuthLayout title="Email verification">
      {state === 'loading' && (
        <div className="flex items-center gap-3 text-sm text-muted">
          <Spinner /> Verifying your email…
        </div>
      )}
      {state === 'ok' && (
        <div className="space-y-5">
          <div className="flex items-start gap-3 rounded-xl border border-success-100 bg-success-50 p-5 text-sm text-success-700 dark:border-success-700/30 dark:bg-success-700/10 dark:text-success-500">
            <CheckCircle2 className="size-5 shrink-0" /> Your email address is verified. Thank you!
          </div>
          <ButtonLink to={authStatus === 'authenticated' ? '/app' : '/login'} className="w-full">
            Continue
          </ButtonLink>
        </div>
      )}
      {state === 'error' && (
        <div className="space-y-5">
          <div className="flex items-start gap-3 rounded-xl border border-danger-100 bg-danger-50 p-5 text-sm text-danger-700 dark:border-danger-700/30 dark:bg-danger-700/10 dark:text-danger-500">
            <XCircle className="size-5 shrink-0" /> {message} Sign in and request a new link from the banner at the top of the app.
          </div>
          <ButtonLink to="/login" variant="secondary" className="w-full">
            Go to sign in
          </ButtonLink>
        </div>
      )}
    </AuthLayout>
  )
}
