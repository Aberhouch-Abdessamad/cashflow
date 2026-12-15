import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Logo } from '@/components/shared'
import { cn } from '@/lib/utils'

/**
 * Light, centred sign-in frame matching the public site: a white card on a soft grid.
 * Always light, even when the app itself is in dark mode.
 */
export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
  wide,
  aside,
}: {
  title: string
  subtitle?: ReactNode
  children: ReactNode
  footer?: ReactNode
  /** Wider card for longer forms (register). */
  wide?: boolean
  /** Optional short list shown under the card, e.g. trial benefits. */
  aside?: ReactNode
}) {
  const { pathname } = useLocation()
  const onLogin = pathname.startsWith('/login')
  const onRegister = pathname.startsWith('/register')

  return (
    <div className="fc-light relative flex min-h-screen flex-col overflow-hidden bg-[#F5F7FA] text-[#172C45]">
      <div className="fc-grid-light pointer-events-none absolute inset-0" aria-hidden />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[linear-gradient(180deg,#EEF4FF,transparent)]" aria-hidden />

      <header className="relative mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
        <Link to="/" aria-label="FLOWCASH home">
          <Logo />
        </Link>
        {onLogin ? (
          <p className="text-sm text-[#64748B]">
            <span className="hidden sm:inline">New to FLOWCASH? </span>
            <Link to="/register" className="font-semibold text-[#2563EB] hover:underline">Create an account</Link>
          </p>
        ) : onRegister ? (
          <p className="text-sm text-[#64748B]">
            <span className="hidden sm:inline">Have an account? </span>
            <Link to="/login" className="font-semibold text-[#2563EB] hover:underline">Sign in</Link>
          </p>
        ) : (
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-[#64748B] hover:text-[#172C45]">
            <ArrowLeft className="size-4" /> Back to site
          </Link>
        )}
      </header>

      <main className="relative flex flex-1 items-start justify-center px-5 pt-6 pb-16 sm:items-center sm:pt-0">
        <div className={cn('w-full', wide ? 'max-w-[560px]' : 'max-w-[420px]')}>
          <div className="rounded-xl border border-[#E5EAF0] bg-white p-7 shadow-[0_24px_60px_-30px_rgba(23,44,69,0.3)] sm:p-9">
            <h1 className="text-2xl font-bold tracking-[-0.02em] text-[#172C45]">{title}</h1>
            {subtitle && <p className="mt-1.5 text-[15px] text-[#64748B]">{subtitle}</p>}
            <div className="mt-7">{children}</div>
          </div>
          {footer && <div className="mt-6 text-center text-sm text-[#64748B]">{footer}</div>}
          {aside && <div className="mt-6">{aside}</div>}
        </div>
      </main>

      <footer className="relative mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-[#64748B] sm:px-8">
        <span>© {new Date().getFullYear()} FLOWCASH</span>
        <span className="flex gap-5">
          <Link to="/pricing" className="hover:text-[#172C45]">Pricing</Link>
          <Link to="/faq" className="hover:text-[#172C45]">Help</Link>
          <Link to="/contact" className="hover:text-[#172C45]">Contact</Link>
        </span>
      </footer>
    </div>
  )
}
