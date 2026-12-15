import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import QRCode from 'qrcode'
import { Copy, Download, KeyRound, ShieldCheck, ShieldOff } from 'lucide-react'
import { api, ApiError } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Badge, Button, Card, CardHeader, Input, Modal, Skeleton } from '@/components/ui'

interface Status { enabled: boolean; confirmed_at: string | null; pending: boolean; recovery_codes_remaining: number }

type Step = null | { kind: 'password'; action: 'begin' | 'disable' | 'codes' } | { kind: 'scan'; secret: string; url: string } | { kind: 'codes'; codes: string[] }

/** Authenticator-app setup, recovery codes and turning two-factor off. */
export function TwoFactorCard() {
  const toast = useToast()
  const qc = useQueryClient()
  const { refresh } = useAuth()
  const status = useQuery({ queryKey: ['two-factor'], queryFn: () => api.get<Status>('/profile/two-factor') })
  const [step, setStep] = useState<Step>(null)
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [qr, setQr] = useState<string | null>(null)

  useEffect(() => {
    if (step?.kind === 'scan') {
      QRCode.toDataURL(step.url, { margin: 1, width: 220, color: { dark: '#172C45', light: '#FFFFFF' } }).then(setQr).catch(() => setQr(null))
    }
  }, [step])

  const close = () => {
    setStep(null)
    setPassword('')
    setCode('')
    setError(null)
    void qc.invalidateQueries({ queryKey: ['two-factor'] })
    void refresh()
  }
  const fail = (e: unknown) => {
    if (e instanceof ApiError) setError(Object.values(e.errors)[0]?.[0] ?? e.message)
    else toast.error(e)
  }

  const withPassword = useMutation({
    mutationFn: async (action: 'begin' | 'disable' | 'codes') => {
      if (action === 'begin') return { action, r: await api.post<{ secret: string; otpauth_url: string }>('/profile/two-factor', { password }) }
      if (action === 'disable') return { action, r: await api.post('/profile/two-factor/disable', { password }) }
      return { action, r: await api.post<{ recovery_codes: string[] }>('/profile/two-factor/recovery-codes', { password }) }
    },
    onSuccess: ({ action, r }) => {
      setError(null)
      setPassword('')
      if (action === 'begin') {
        const d = r.data as { secret: string; otpauth_url: string }
        setStep({ kind: 'scan', secret: d.secret, url: d.otpauth_url })
      } else if (action === 'codes') {
        setStep({ kind: 'codes', codes: (r.data as { recovery_codes: string[] }).recovery_codes })
      } else {
        toast.success(r.message ?? 'Two-factor authentication is off.')
        close()
      }
    },
    onError: fail,
  })

  const confirm = useMutation({
    mutationFn: () => api.post<{ recovery_codes: string[] }>('/profile/two-factor/confirm', { code: code.replace(/\s/g, '') }),
    onSuccess: (r) => {
      setError(null)
      toast.success('Two-factor authentication is on.')
      setStep({ kind: 'codes', codes: r.data.recovery_codes })
    },
    onError: fail,
  })

  const s = status.data
  const copyCodes = (codes: string[]) => navigator.clipboard?.writeText(codes.join('\n')).then(() => toast.success('Codes copied'))
  const downloadCodes = (codes: string[]) => {
    const blob = new Blob([`FLOWCASH recovery codes\nEach code works once.\n\n${codes.join('\n')}\n`], { type: 'text/plain' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'flowcash-recovery-codes.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <Card>
      <CardHeader
        title="Two-factor authentication"
        description="Ask for a code from an authenticator app each time you sign in."
        action={s ? s.enabled ? <Badge tone="success" dot>On</Badge> : <Badge dot>Off</Badge> : null}
      />
      <div className="p-5">
        {status.isLoading || !s ? (
          <Skeleton className="h-12" />
        ) : s.enabled ? (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 size-5 text-success-600" />
              <div className="text-sm">
                <p className="font-medium text-ink">Turned on {formatDateTime(s.confirmed_at)}</p>
                <p className={s.recovery_codes_remaining <= 3 ? 'text-warning-600' : 'text-muted'}>{s.recovery_codes_remaining} recovery codes left{s.recovery_codes_remaining <= 3 ? ' — create new ones soon' : ''}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" icon={<KeyRound className="size-4" />} onClick={() => setStep({ kind: 'password', action: 'codes' })}>New recovery codes</Button>
              <Button variant="ghost" size="sm" icon={<ShieldOff className="size-4" />} onClick={() => setStep({ kind: 'password', action: 'disable' })}>Turn off</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted">Works with Google Authenticator, Microsoft Authenticator, 1Password, Authy and similar apps.</p>
            <Button icon={<ShieldCheck className="size-4" />} onClick={() => setStep({ kind: 'password', action: 'begin' })}>Set up</Button>
          </div>
        )}
      </div>

      <Modal
        open={step?.kind === 'password'}
        onClose={close}
        title={step?.kind === 'password' ? (step.action === 'begin' ? 'Confirm your password' : step.action === 'disable' ? 'Turn off two-factor authentication?' : 'Create new recovery codes?') : ''}
        description={step?.kind === 'password' && step.action === 'disable' ? 'Your account will be protected by your password only.' : step?.kind === 'password' && step.action === 'codes' ? 'Your current recovery codes will stop working.' : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={close}>Cancel</Button>
            <Button
              variant={step?.kind === 'password' && step.action === 'disable' ? 'danger' : 'primary'}
              loading={withPassword.isPending}
              disabled={!password}
              onClick={() => step?.kind === 'password' && withPassword.mutate(step.action)}
            >
              Continue
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => { e.preventDefault(); if (step?.kind === 'password' && password) withPassword.mutate(step.action) }}>
          <Input label="Password" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} error={error ?? undefined} />
        </form>
      </Modal>

      <Modal
        open={step?.kind === 'scan'}
        onClose={close}
        title="Scan with your authenticator app"
        footer={
          <>
            <Button variant="secondary" onClick={close}>Cancel</Button>
            <Button loading={confirm.isPending} disabled={!/^\d{6}$/.test(code.replace(/\s/g, ''))} onClick={() => confirm.mutate()}>Turn on</Button>
          </>
        }
      >
        {step?.kind === 'scan' && (
          <div className="space-y-5">
            <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
              {qr ? <img src={qr} alt="QR code for your authenticator app" className="size-44 rounded-lg border border-line bg-white p-1" /> : <Skeleton className="size-44" />}
              <div className="text-sm text-muted">
                <p>Open your authenticator app and scan this code. If you can’t scan, enter this key instead:</p>
                <p className="mt-2 rounded-lg bg-surface-2 px-3 py-2 font-semibold tracking-wider break-all text-ink num">{step.secret.match(/.{1,4}/g)?.join(' ')}</p>
              </div>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); confirm.mutate() }}>
              <Input label="6-digit code from the app" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} error={error ?? undefined} className="tracking-[0.3em] num" />
            </form>
          </div>
        )}
      </Modal>

      <Modal
        open={step?.kind === 'codes'}
        onClose={close}
        title="Save your recovery codes"
        description="If you lose your phone, each code lets you sign in once. They won’t be shown again."
        footer={<Button onClick={close}>I’ve saved them</Button>}
      >
        {step?.kind === 'codes' && (
          <div className="space-y-4">
            <ul className="grid grid-cols-2 gap-2 rounded-lg bg-surface-2 p-4 font-semibold text-ink num">
              {step.codes.map((c) => <li key={c}>{c}</li>)}
            </ul>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" icon={<Copy className="size-4" />} onClick={() => copyCodes(step.codes)}>Copy</Button>
              <Button variant="secondary" size="sm" icon={<Download className="size-4" />} onClick={() => downloadCodes(step.codes)}>Download</Button>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  )
}
