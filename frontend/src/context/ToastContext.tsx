import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ApiError } from '@/lib/api'

type Tone = 'success' | 'error' | 'info' | 'warning'
interface Toast {
  id: number
  tone: Tone
  title: string
  description?: string
}

interface ToastState {
  toast: (t: Omit<Toast, 'id'>) => void
  success: (title: string, description?: string) => void
  error: (errorOrTitle: unknown, description?: string) => void
  info: (title: string, description?: string) => void
}

const ToastContext = createContext<ToastState | null>(null)
let seq = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  const toast = useCallback(
    (t: Omit<Toast, 'id'>) => {
      const id = ++seq
      setToasts((list) => [...list.slice(-3), { ...t, id }])
      setTimeout(() => dismiss(id), t.tone === 'error' ? 7000 : 4500)
    },
    [dismiss],
  )

  const value: ToastState = {
    toast,
    success: (title, description) => toast({ tone: 'success', title, description }),
    info: (title, description) => toast({ tone: 'info', title, description }),
    error: (e, description) => {
      if (e instanceof ApiError) {
        const first = Object.values(e.errors)[0]?.[0]
        toast({ tone: 'error', title: e.message, description: first && first !== e.message ? first : description })
      } else if (e instanceof Error) toast({ tone: 'error', title: e.message, description })
      else toast({ tone: 'error', title: String(e), description })
    },
  }

  const icons = { success: CheckCircle2, error: XCircle, info: Info, warning: AlertTriangle }
  const tones = {
    success: 'text-success-600',
    error: 'text-danger-600',
    info: 'text-primary-600',
    warning: 'text-warning-600',
  }

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 p-4 sm:items-end sm:p-6" aria-live="polite">
        {toasts.map((t) => {
          const Icon = icons[t.tone]
          return (
            <div
              key={t.id}
              className="pointer-events-auto flex w-full max-w-sm animate-slide-up items-start gap-3 rounded-xl border border-line bg-surface p-4 shadow-pop"
              role={t.tone === 'error' ? 'alert' : 'status'}
            >
              <Icon className={cn('mt-0.5 size-5 shrink-0', tones[t.tone])} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">{t.title}</p>
                {t.description && <p className="mt-0.5 text-sm text-muted">{t.description}</p>}
              </div>
              <button onClick={() => dismiss(t.id)} className="rounded-md p-0.5 text-muted hover:bg-surface-2 hover:text-ink" aria-label="Dismiss">
                <X className="size-4" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
