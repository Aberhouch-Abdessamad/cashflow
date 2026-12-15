import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { Button, Checkbox, Input } from '@/components/ui'
import { applyApiErrors } from '@/lib/forms'
import { ApiError } from '@/lib/api'
import type { Session } from '@/types'

const schema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
  remember: z.boolean(),
})
type Values = z.infer<typeof schema>

export default function LoginPage() {
  const { login, completeTwoFactor } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [show, setShow] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [challenge, setChallenge] = useState<string | null>(null)
  const { register, handleSubmit, setError, formState } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '', remember: true } })

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null)
    try {
      const result = await login(v.email, v.password, v.remember)
      if ('two_factor_required' in result) {
        setChallenge(result.challenge)
        return
      }
      goToApp(result)
    } catch (e) {
      if (!applyApiErrors(e, setError)) setFormError(e instanceof ApiError ? e.message : 'Unable to sign in.')
    }
  })

  function goToApp(session: Session) {
    const from = (location.state as { from?: string } | null)?.from
    navigate(from && from !== '/login' ? from : session.current_company ? '/app' : session.user.is_super_admin ? '/admin' : '/onboarding/company', { replace: true })
  }

  if (challenge) {
    return (
      <TwoFactorStep
        onBack={() => setChallenge(null)}
        onSubmit={async (input) => goToApp(await completeTwoFactor(challenge, input))}
      />
    )
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to your FLOWCASH workspace."
    >
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        {formError && <div className="rounded-lg border border-danger-100 bg-danger-50 px-4 py-3 text-sm text-danger-700 dark:border-danger-700/30 dark:bg-danger-700/10 dark:text-danger-500">{formError}</div>}
        <Input label="Email" type="email" autoComplete="email" leading={<Mail className="size-4" />} error={formState.errors.email?.message} {...register('email')} />
        <Input
          label="Password"
          type={show ? 'text' : 'password'}
          autoComplete="current-password"
          leading={<Lock className="size-4" />}
          trailing={
            <button type="button" onClick={() => setShow((s) => !s)} className="text-muted hover:text-ink" aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          }
          error={formState.errors.password?.message}
          {...register('password')}
        />
        <div className="flex items-center justify-between">
          <Checkbox label="Keep me signed in" {...register('remember')} />
          <Link to="/forgot-password" className="text-sm font-semibold text-primary-600 hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" size="lg" className="w-full" loading={formState.isSubmitting}>
          Sign in
        </Button>
      </form>
    </AuthLayout>
  )
}

function TwoFactorStep({ onSubmit, onBack }: { onSubmit: (input: { code?: string; recovery_code?: string }) => Promise<void>; onBack: () => void }) {
  const [useRecovery, setUseRecovery] = useState(false)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const v = value.trim()
    if (!useRecovery && !/^\d{6}$/.test(v.replace(/\s/g, ''))) return setError('Enter the 6-digit code')
    if (useRecovery && v.length < 6) return setError('Enter one of your recovery codes')
    setBusy(true)
    setError(null)
    try {
      await onSubmit(useRecovery ? { recovery_code: v } : { code: v.replace(/\s/g, '') })
    } catch (err) {
      if (err instanceof ApiError) {
        const first = Object.values(err.errors)[0]?.[0]
        setError(first ?? err.message)
        if (first?.includes('expired') || first?.includes('no longer valid')) setTimeout(onBack, 1500)
      } else setError('Unable to verify the code.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout
      title="Two-step verification"
      subtitle={useRecovery ? 'Enter one of the recovery codes you saved when you set up two-factor authentication.' : 'Enter the 6-digit code from your authenticator app.'}
      footer={
        <button type="button" onClick={onBack} className="font-semibold text-primary-600 hover:underline">
          Use a different account
        </button>
      }
    >
      <form onSubmit={submit} className="space-y-5" noValidate>
        <Input
          label={useRecovery ? 'Recovery code' : 'Authentication code'}
          autoFocus
          autoComplete="one-time-code"
          inputMode={useRecovery ? 'text' : 'numeric'}
          maxLength={useRecovery ? 32 : 7}
          leading={<ShieldCheck className="size-4" />}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          error={error ?? undefined}
          className={useRecovery ? undefined : 'tracking-[0.3em] num'}
        />
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Verify and sign in
        </Button>
        <button
          type="button"
          onClick={() => {
            setUseRecovery((r) => !r)
            setValue('')
            setError(null)
          }}
          className="w-full text-center text-sm font-semibold text-primary-600 hover:underline"
        >
          {useRecovery ? 'Use the authenticator app instead' : 'Can’t use your app? Use a recovery code'}
        </button>
      </form>
    </AuthLayout>
  )
}
