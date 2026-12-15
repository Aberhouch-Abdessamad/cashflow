import { useEffect, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Laptop, LogOut, Monitor, Moon, Sun } from 'lucide-react'
import { api, toFormData } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { formatDateTime, timeAgo } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useTheme, type ThemeMode } from '@/context/ThemeContext'
import { useToast } from '@/context/ToastContext'
import { Avatar, Badge, Button, Card, CardHeader, Input, Select, Skeleton, Switch } from '@/components/ui'
import type { User } from '@/types'
import { TwoFactorCard } from './TwoFactorCard'

const TIMEZONES = (() => {
  try {
    return (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf('timeZone')
  } catch {
    return ['UTC', 'Africa/Casablanca', 'Europe/London', 'Europe/Paris', 'America/New_York', 'Asia/Dubai']
  }
})()

export function ProfileSettings() {
  const { user, refresh } = useAuth()
  const { mode, setMode } = useTheme()
  const toast = useToast()
  const avatarInput = useRef<HTMLInputElement>(null)
  const { register, handleSubmit, reset, setError, formState } = useForm<{ name: string; email: string; phone: string; timezone: string }>()

  useEffect(() => {
    if (user) reset({ name: user.name, email: user.email, phone: user.phone ?? '', timezone: user.timezone })
  }, [user, reset])

  const save = handleSubmit(async (v) => {
    try {
      const r = await api.put<User>('/profile', { ...v, phone: v.phone || null })
      toast.success(r.message ?? 'Saved')
      await refresh()
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })

  const uploadAvatar = async (file: File) => {
    try {
      await api.post('/profile/avatar', toFormData({ avatar: file }), { headers: { 'Content-Type': 'multipart/form-data' } })
      toast.success('Avatar updated')
      await refresh()
    } catch (e) {
      toast.error(e)
    }
  }

  const changeTheme = async (t: ThemeMode) => {
    setMode(t)
    await api.put('/profile', { theme: t }).catch(() => undefined)
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Profile" description="How you appear to your team." />
        <form onSubmit={save} className="space-y-5 p-5">
          <div className="flex items-center gap-4">
            <Avatar name={user?.name} src={user?.avatar_url} size="lg" />
            <div>
              <Button size="sm" variant="secondary" icon={<Camera className="size-4" />} onClick={() => avatarInput.current?.click()}>Change photo</Button>
              <p className="mt-1 text-xs text-muted">PNG, JPG or WEBP · max 2 MB</p>
              <input ref={avatarInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadAvatar(f); e.target.value = '' }} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Full name" required error={formState.errors.name?.message} {...register('name', { required: 'Required' })} />
            <Input label="Email" type="email" required error={formState.errors.email?.message} hint={user?.email_verified ? <span className="text-success-600">Verified</span> : 'Not verified'} {...register('email', { required: 'Required' })} />
            <Input label="Phone" {...register('phone')} />
            <Select label="Timezone" options={TIMEZONES.map((t) => ({ value: t, label: t }))} {...register('timezone')} />
          </div>
          <div className="flex justify-end"><Button type="submit" loading={formState.isSubmitting}>Save profile</Button></div>
        </form>
      </Card>
      <Card>
        <CardHeader title="Appearance" />
        <div className="grid gap-3 p-5 sm:grid-cols-3">
          {([['light', 'Light', Sun], ['dark', 'Dark', Moon], ['system', 'System', Monitor]] as const).map(([value, label, Icon]) => (
            <button key={value} onClick={() => void changeTheme(value)} className={cn('flex items-center gap-3 rounded-xl border-2 p-4 text-left transition', mode === value ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-900/20' : 'border-line hover:border-navy-200')}>
              <Icon className="size-5 text-ink-2" />
              <span className="text-sm font-semibold text-ink">{label}</span>
            </button>
          ))}
        </div>
      </Card>
    </div>
  )
}

export function SecuritySettings() {
  const toast = useToast()
  const qc = useQueryClient()
  const { logout } = useAuth()
  const { register, handleSubmit, reset, setError, formState } = useForm<{ current_password: string; password: string; password_confirmation: string }>()
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => api.get<{ id: number; name: string; last_used_at: string | null; created_at: string; expires_at: string | null; current: boolean }[]>('/profile/sessions') })
  const revoke = useMutation({
    mutationFn: (id: number) => api.del(`/profile/sessions/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['sessions'] }),
    onError: (e) => toast.error(e),
  })

  const save = handleSubmit(async (v) => {
    if (v.password !== v.password_confirmation) {
      setError('password_confirmation', { message: 'Passwords do not match' })
      return
    }
    try {
      const r = await api.put('/profile/password', v)
      toast.success(r.message ?? 'Password updated')
      reset()
      void qc.invalidateQueries({ queryKey: ['sessions'] })
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })

  return (
    <div className="space-y-6">
      <TwoFactorCard />
      <Card>
        <CardHeader title="Change password" description="Other devices are signed out when you change your password." />
        <form onSubmit={save} className="space-y-4 p-5">
          <Input label="Current password" type="password" autoComplete="current-password" required error={formState.errors.current_password?.message} {...register('current_password', { required: 'Required' })} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="New password" type="password" autoComplete="new-password" required error={formState.errors.password?.message} {...register('password', { required: 'Required', minLength: { value: 8, message: 'At least 8 characters' } })} />
            <Input label="Confirm new password" type="password" autoComplete="new-password" required error={formState.errors.password_confirmation?.message} {...register('password_confirmation', { required: 'Required' })} />
          </div>
          <div className="flex justify-end"><Button type="submit" loading={formState.isSubmitting}>Update password</Button></div>
        </form>
      </Card>
      <Card>
        <CardHeader
          title="Active sessions"
          description="Devices signed in to your account."
          action={<Button size="sm" variant="secondary" icon={<LogOut className="size-4" />} onClick={async () => { await api.post('/auth/logout-all'); await logout() }}>Sign out everywhere</Button>}
        />
        <ul className="divide-y divide-line">
          {sessions.isLoading && <li className="p-5"><Skeleton className="h-10" /></li>}
          {sessions.data?.map((s) => (
            <li key={s.id} className="flex items-center gap-4 px-5 py-3">
              <Laptop className="size-5 text-muted" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{s.name}</p>
                <p className="text-xs text-muted">Last active {timeAgo(s.last_used_at ?? s.created_at)} · signed in {formatDateTime(s.created_at)}</p>
              </div>
              {s.current ? <Badge tone="success">This device</Badge> : <Button size="xs" variant="ghost" onClick={() => revoke.mutate(s.id)}>Revoke</Button>}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}

export function NotificationSettings() {
  const toast = useToast()
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['notification-preferences'], queryFn: () => api.get<{ type: string; label: string; in_app: boolean; email: boolean }[]>('/notification-preferences') })
  const save = useMutation({
    mutationFn: (prefs: { type: string; in_app: boolean; email: boolean }[]) => api.put('/notification-preferences', { preferences: prefs }),
    onSuccess: (r) => {
      qc.setQueryData(['notification-preferences'], r.data)
      toast.success('Preferences saved')
    },
    onError: (e) => toast.error(e),
  })
  const update = (type: string, field: 'in_app' | 'email', value: boolean) => {
    if (!data) return
    save.mutate(data.map((p) => ({ type: p.type, in_app: p.type === type && field === 'in_app' ? value : p.in_app, email: p.type === type && field === 'email' ? value : p.email })))
  }
  return (
    <Card>
      <CardHeader title="Notification preferences" description="Choose how you hear about activity in your companies." />
      {isLoading ? <div className="p-5"><Skeleton className="h-40" /></div> : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line bg-surface-2/70 text-xs font-semibold text-muted uppercase">
              <th className="px-5 py-2.5 text-left">Event</th>
              <th className="w-28 px-5 py-2.5 text-center">In-app</th>
              <th className="w-28 px-5 py-2.5 text-center">Email</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data?.map((p) => (
              <tr key={p.type}>
                <td className="px-5 py-3 font-medium text-ink">{p.label}</td>
                <td className="px-5 py-3"><div className="flex justify-center"><Switch checked={p.in_app} onChange={(v) => update(p.type, 'in_app', v)} /></div></td>
                <td className="px-5 py-3"><div className="flex justify-center"><Switch checked={p.email} onChange={(v) => update(p.type, 'email', v)} /></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  )
}
