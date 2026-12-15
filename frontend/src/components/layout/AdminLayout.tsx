import { Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity, ArrowLeft, Building2, CreditCard, Gauge, LifeBuoy, LogOut, Mail, Menu, Moon, Package, PanelLeftClose, PanelLeftOpen, Settings, Shield, Sun, TrendingUp, Users, X,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useTheme } from '@/context/ThemeContext'
import { cn } from '@/lib/utils'
import { Avatar, Dropdown, DropdownItem, IconButton, PageLoader } from '@/components/ui'
import { Logo } from '@/components/shared'

const NAV: { section?: string; items: { to: string; label: string; icon: React.ReactNode; end?: boolean }[] }[] = [
  { items: [{ to: '/admin', label: 'Overview', icon: <Gauge />, end: true }] },
  {
    section: 'Customers',
    items: [
      { to: '/admin/companies', label: 'Companies', icon: <Building2 /> },
      { to: '/admin/users', label: 'Users', icon: <Users /> },
    ],
  },
  {
    section: 'Billing',
    items: [
      { to: '/admin/subscriptions', label: 'Subscriptions', icon: <CreditCard /> },
      { to: '/admin/plans', label: 'Plans', icon: <Package /> },
      { to: '/admin/revenue', label: 'Platform revenue', icon: <TrendingUp /> },
    ],
  },
  {
    section: 'Operations',
    items: [
      { to: '/admin/support', label: 'Support', icon: <LifeBuoy /> },
      { to: '/admin/messages', label: 'Contact messages', icon: <Mail /> },
      { to: '/admin/activity', label: 'Audit logs', icon: <Activity /> },
      { to: '/admin/settings', label: 'Settings', icon: <Settings /> },
    ],
  },
]

const KEY = 'fc.admin.sidebar.collapsed'

export function AdminLayout() {
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(KEY) === '1'
    } catch {
      return false
    }
  })
  const { user, company, logout } = useAuth()
  const { resolved, toggle } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()
  useEffect(() => setOpen(false), [location.pathname])

  const toggleCollapsed = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(KEY, c ? '0' : '1')
      } catch {
        /* storage unavailable */
      }
      return !c
    })

  const sidebar = (mini: boolean, onToggle?: () => void) => (
    <div className="flex h-full flex-col border-r border-white/5 bg-navy-950 text-navy-200">
      <div className={cn('flex h-16 shrink-0 items-center', mini ? 'justify-center' : 'justify-between px-5')}>
        <Link to="/admin" aria-label="Admin overview">
          <Logo light compact={mini} />
        </Link>
        {onToggle && !mini && (
          <button onClick={onToggle} className="rounded-md p-1.5 text-navy-300 transition hover:bg-white/5 hover:text-white" aria-label="Collapse sidebar">
            <PanelLeftClose className="size-4" />
          </button>
        )}
      </div>
      {!mini && (
        <div className="mx-3 mb-3 flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs">
          <Shield className="size-3.5 text-primary-400" />
          <span className="font-semibold text-white">Platform admin</span>
          <span className="ml-auto text-navy-400">All companies</span>
        </div>
      )}
      <nav className="scrollbar-thin flex-1 space-y-4 overflow-y-auto px-3 py-1" aria-label="Admin">
        {NAV.map((g, gi) => (
          <div key={gi}>
            {g.section && !mini && <p className="mb-1 px-3 text-xs font-medium text-navy-400">{g.section}</p>}
            {g.section && mini && <div className="mx-auto mb-2 h-px w-6 bg-white/10" />}
            <div className="space-y-0.5">
              {g.items.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.end}
                  title={mini ? n.label : undefined}
                  className={({ isActive }) =>
                    cn(
                      'relative flex h-8 items-center gap-3 rounded-lg px-3 text-sm font-medium transition [&>svg]:size-[18px] [&>svg]:shrink-0',
                      mini && 'justify-center px-0',
                      isActive ? 'bg-white/10 text-white before:absolute before:top-1.5 before:bottom-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-primary-500' : 'hover:bg-white/5 hover:text-white',
                    )
                  }
                >
                  {n.icon}
                  {!mini && n.label}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="space-y-0.5 border-t border-white/10 p-3">
        {onToggle && mini && (
          <button onClick={onToggle} className="flex h-8 w-full items-center justify-center rounded-lg hover:bg-white/5 hover:text-white" aria-label="Expand sidebar" title="Expand sidebar">
            <PanelLeftOpen className="size-[18px]" />
          </button>
        )}
        {company && (
          <Link to="/app" title={mini ? 'Back to workspace' : undefined} className={cn('flex h-8 items-center gap-3 rounded-lg px-3 text-sm font-medium hover:bg-white/5 hover:text-white', mini && 'justify-center px-0')}>
            <ArrowLeft className="size-[18px]" /> {!mini && 'Back to workspace'}
          </Link>
        )}
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-canvas">
      <aside className={cn('fixed inset-y-0 left-0 z-30 hidden transition-[width] duration-200 lg:block', collapsed ? 'w-[72px]' : 'w-64')}>{sidebar(collapsed, toggleCollapsed)}</aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-navy-950/50" onClick={() => setOpen(false)} />
          <div className="relative h-full w-72 max-w-[85vw] animate-slide-in-right">
            {sidebar(false)}
            <button className="absolute top-4 -right-12 rounded-lg bg-surface p-2 text-ink" onClick={() => setOpen(false)} aria-label="Close menu">
              <X className="size-5" />
            </button>
          </div>
        </div>
      )}
      <div className={cn('transition-[padding] duration-200', collapsed ? 'lg:pl-[72px]' : 'lg:pl-64')}>
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur sm:px-6 lg:px-8">
          <IconButton label="Open menu" className="lg:hidden" onClick={() => setOpen(true)}>
            <Menu className="size-5" />
          </IconButton>
          <span className="inline-flex items-center gap-2 rounded-lg bg-navy-800 px-2.5 py-1.5 text-xs font-semibold text-white dark:bg-white/10">
            <Shield className="size-3.5" /> Platform administration
          </span>
          <div className="flex-1" />
          <IconButton label={resolved === 'dark' ? 'Light mode' : 'Dark mode'} onClick={toggle}>
            {resolved === 'dark' ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
          </IconButton>
          <Dropdown
            trigger={
              <button className="flex items-center gap-2 rounded-lg p-1 transition hover:bg-surface-2 xl:pr-2" aria-label="Account menu">
                <Avatar name={user?.name} src={user?.avatar_url} size="sm" />
                <span className="hidden max-w-32 truncate text-sm font-semibold text-ink xl:block">{user?.name}</span>
              </button>
            }
          >
            <div className="px-2.5 py-2">
              <p className="text-sm font-semibold text-ink">{user?.name}</p>
              <p className="truncate text-xs text-muted">{user?.email}</p>
            </div>
            <div className="my-1 border-t border-line" />
            {company && <DropdownItem icon={<ArrowLeft />} onClick={() => navigate('/app')}>Back to workspace</DropdownItem>}
            <DropdownItem
              icon={<LogOut />}
              danger
              onClick={async () => {
                await logout()
                navigate('/login')
              }}
            >
              Sign out
            </DropdownItem>
          </Dropdown>
        </header>
        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
          <div className="animate-fade-in">
            <Suspense fallback={<PageLoader />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  )
}
