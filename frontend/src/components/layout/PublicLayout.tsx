import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { ArrowRight, ChevronDown, HelpCircle, Info, Mail, Menu, X } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { cn } from '@/lib/utils'
import { ButtonLink } from '@/components/ui'
import { Logo } from '@/components/shared'

const LINKS = [
  { to: '/#product', label: 'Product' },
  { to: '/features', label: 'Features' },
  { to: '/pricing', label: 'Pricing' },
]

const RESOURCES = [
  { to: '/faq', label: 'FAQ', text: 'Answers about trials, data and billing', icon: HelpCircle },
  { to: '/about', label: 'About FLOWCASH', text: 'Who we are and how we build', icon: Info },
  { to: '/contact', label: 'Contact', text: 'Talk to the team or book a walkthrough', icon: Mail },
]

function ResourcesMenu() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const location = useLocation()
  useEffect(() => setOpen(false), [location.pathname])
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])
  const active = RESOURCES.some((r) => location.pathname === r.to)
  return (
    <div ref={ref} className="relative" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={cn(
          'inline-flex items-center gap-1 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors',
          active ? 'text-[#2563EB]' : 'text-[#475569] hover:text-[#172C45]',
        )}
      >
        Resources <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div role="menu" className="absolute top-full left-0 mt-2 w-80 animate-slide-up rounded-xl border border-[#E5EAF0] bg-white p-2 shadow-[0_16px_40px_-12px_rgba(23,44,69,0.22)]">
          {RESOURCES.map((r) => (
            <Link key={r.to} to={r.to} role="menuitem" className="flex gap-3 rounded-lg p-3 transition hover:bg-[#F5F7FA]">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#2563EB]/10 text-[#2563EB]"><r.icon className="size-4" /></span>
              <span>
                <span className="block text-sm font-semibold text-[#172C45]">{r.label}</span>
                <span className="block text-xs text-[#64748B]">{r.text}</span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

export function PublicLayout() {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const { status } = useAuth()
  const location = useLocation()

  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 24)
    h()
    window.addEventListener('scroll', h, { passive: true })
    return () => window.removeEventListener('scroll', h)
  }, [])
  useEffect(() => {
    setOpen(false)
    if (!location.hash) window.scrollTo(0, 0)
    else {
      const id = location.hash.slice(1)
      const t = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }), 80)
      return () => window.clearTimeout(t)
    }
  }, [location.pathname, location.hash])


  return (
    <div className="min-h-screen bg-white text-[#172C45]">
      <header className={cn('sticky top-0 z-40 border-b bg-white/90 backdrop-blur-xl transition-colors duration-200', scrolled || open ? 'border-[#E5EAF0]' : 'border-transparent')}>
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-10 px-5 sm:px-8">
          <Link to="/" aria-label="FLOWCASH home">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-1 md:flex">
            {LINKS.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                className={({ isActive }) => {
                  const on = isActive && !l.to.includes('#')
                  return cn(
                    'rounded-lg px-3.5 py-2 text-sm font-medium transition-colors',
                    on ? 'text-[#2563EB]' : 'text-[#475569] hover:text-[#172C45]',
                  )
                }}
              >
                {l.label}
              </NavLink>
            ))}
            <ResourcesMenu />
          </nav>
          <div className="ml-auto hidden items-center gap-2 md:flex">
            {status === 'authenticated' ? (
              <ButtonLink to="/app" iconRight={<ArrowRight className="size-4" />}>Open dashboard</ButtonLink>
            ) : (
              <>
                <Link to="/login" className="rounded-lg px-3.5 py-2 text-sm font-medium text-[#475569] transition-colors hover:text-[#172C45]">
                  Sign in
                </Link>
                <ButtonLink to="/register" iconRight={<ArrowRight className="size-4" />}>Get started</ButtonLink>
              </>
            )}
          </div>
          <button className="ml-auto rounded-lg p-2 text-[#172C45] md:hidden" onClick={() => setOpen((o) => !o)} aria-label="Toggle menu" aria-expanded={open}>
            {open ? <X className="size-6" /> : <Menu className="size-6" />}
          </button>
        </div>
        {open && (
          <div className="border-t border-[#E5EAF0] bg-white px-5 pt-3 pb-6 md:hidden">
            {[...LINKS, ...RESOURCES].map((l) => (
              <NavLink key={l.to} to={l.to} className={({ isActive }) => cn('block rounded-xl px-4 py-3 text-base font-semibold', isActive && !l.to.includes('#') ? 'bg-[#2563EB]/10 text-[#2563EB]' : 'text-[#172C45]')}>
                {l.label}
              </NavLink>
            ))}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <ButtonLink to="/login" variant="secondary" size="lg">Sign in</ButtonLink>
              <ButtonLink to="/register" size="lg">Get started</ButtonLink>
            </div>
          </div>
        )}
      </header>
      <main className="overflow-x-clip">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}

function Footer() {
  const cols = [
    { title: 'Product', links: [['Features', '/features'], ['Pricing', '/pricing'], ['Invoicing', '/features#invoices'], ['Expense approvals', '/features#expenses'], ['Budgets', '/features#budgets'], ['Cash flow', '/features#cashflow']] },
    { title: 'Resources', links: [['FAQ', '/faq'], ['Contact', '/contact'], ['About', '/about']] },
    { title: 'Get started', links: [['Start free trial', '/register'], ['Sign in', '/login'], ['Reset password', '/forgot-password']] },
  ]
  return (
    <footer className="border-t border-[#E5EAF0] bg-[#F5F7FA]">
      <div className="mx-auto max-w-7xl px-5 pt-16 pb-10 sm:px-8">
        <div className="grid gap-10 md:grid-cols-[1.6fr_repeat(3,1fr)]">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-[#64748B]">Smart financial management for modern businesses.</p>
          </div>
          {cols.map((c) => (
            <div key={c.title}>
              <p className="text-sm font-semibold text-[#172C45]">{c.title}</p>
              <ul className="mt-4 space-y-2.5">
                {c.links.map(([label, to]) => (
                  <li key={label}>
                    <Link to={to} className="text-sm text-[#64748B] transition-colors hover:text-[#172C45]">{label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-14 flex flex-col gap-2 border-t border-[#E5EAF0] pt-6 text-sm text-[#64748B] sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} FLOWCASH. All rights reserved.</p>
        </div>
      </div>
    </footer>
  )
}
