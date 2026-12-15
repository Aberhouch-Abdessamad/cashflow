import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { CheckCircle2, XCircle } from 'lucide-react'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { CURRENCIES } from '@/lib/utils'
import { useToast } from '@/context/ToastContext'
import { Button, Card, CardHeader, Checkbox, ErrorState, Input, PageLoader, Select } from '@/components/ui'
import { PageHeader } from '@/components/shared'
import type { Plan } from '@/types'

interface Settings {
  platform_name: string
  support_email: string
  allow_registrations: boolean
  maintenance_banner: string | null
  trial_days: number
  default_plan: string
  default_currency: string
  environment: { app_env: string; mail_mailer: string; mail_configured: boolean; queue_connection: string; uploads_disk: string; storage_configured: boolean }
}

export default function AdminSettingsPage() {
  const toast = useToast()
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => api.get<Settings>('/admin/settings') })
  const { data: plans } = useQuery({ queryKey: ['admin', 'plans'], queryFn: () => api.get<Plan[]>('/admin/plans') })
  const { register, handleSubmit, reset, setError, formState } = useForm<{ platform_name: string; support_email: string; allow_registrations: boolean; maintenance_banner: string; trial_days: string; default_plan: string; default_currency: string }>()

  useEffect(() => {
    if (data) reset({ ...data, maintenance_banner: data.maintenance_banner ?? '', trial_days: String(data.trial_days) })
  }, [data, reset])

  const save = handleSubmit(async (v) => {
    try {
      await api.put('/admin/settings', { ...v, trial_days: Number(v.trial_days), maintenance_banner: v.maintenance_banner || null })
      toast.success('Platform settings saved')
      void qc.invalidateQueries({ queryKey: ['admin', 'settings'] })
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })

  if (isLoading) return <PageLoader />
  if (error || !data) return <Card><ErrorState error={error} /></Card>
  const env = data.environment
  const check = (ok: boolean, label: string, detail: string) => (
    <li className="flex items-center gap-3 py-2.5 text-sm">
      {ok ? <CheckCircle2 className="size-5 text-success-600" /> : <XCircle className="size-5 text-warning-600" />}
      <span className="flex-1 text-ink">{label}</span>
      <span className="text-muted">{detail}</span>
    </li>
  )

  return (
    <>
      <PageHeader title="Platform settings" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="General" />
          <form onSubmit={save} className="space-y-4 p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Platform name" {...register('platform_name')} />
              <Input label="Support email" type="email" error={formState.errors.support_email?.message} {...register('support_email')} />
              <Input label="Trial length" type="number" min={0} max={90} trailing="days" {...register('trial_days')} />
              <Select label="Default plan for new companies" options={(plans ?? []).map((p) => ({ value: p.slug, label: p.name }))} {...register('default_plan')} />
              <Select label="Default currency" options={CURRENCIES.map((c) => ({ value: c, label: c }))} {...register('default_currency')} />
            </div>
            <Input label="Announcement banner" placeholder="Shown to all signed-in users (leave empty to hide)" {...register('maintenance_banner')} />
            <Checkbox label="Allow new registrations" description="When disabled, the public sign-up form is closed. Invitations still work." {...register('allow_registrations')} />
            <div className="flex justify-end"><Button type="submit" loading={formState.isSubmitting}>Save settings</Button></div>
          </form>
        </Card>
        <Card>
          <CardHeader title="Environment" description="Read from server configuration" />
          <ul className="divide-y divide-line px-5">
            {check(true, 'Environment', env.app_env)}
            {check(env.mail_configured, 'Email delivery', env.mail_configured ? env.mail_mailer : `${env.mail_mailer} (not sending)`)}
            {check(env.queue_connection !== 'sync', 'Queue', env.queue_connection)}
            {check(env.storage_configured, 'File storage', env.uploads_disk)}
          </ul>
          <p className="px-5 pb-5 text-xs text-muted">Credentials are configured in the server <code>.env</code> file and are never shown here.</p>
        </Card>
      </div>
    </>
  )
}
