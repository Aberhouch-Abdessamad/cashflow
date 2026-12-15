import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeftRight, BarChart3, Bell, BookOpenCheck, Building2, Check, ChevronsUpDown, ClipboardCheck, CornerDownLeft, CreditCard, FileText, HelpCircle, Landmark,
  LayoutDashboard, LifeBuoy, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Plus, Receipt, Repeat, Search, Settings, Shield, Sun, Target,
  TrendingUp, Truck, UserCog, Users, Wallet, X,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useTheme } from '@/context/ThemeContext'
import { useToast } from '@/context/ToastContext'
import { api } from '@/lib/api'
import { cn, ROLE_LABELS } from '@/lib/utils'
import { formatDate, timeAgo } from '@/lib/format'
import type { AppNotification } from '@/types'
import { PageLoader, Avatar, Button, Dropdown, DropdownItem, IconButton } from '@/components/ui'
import { Logo } from '@/components/shared'

interface NavItem {
  to: string
  label: string
  icon: ReactNode
  perm?: string | string[]
  end?: boolean
  /** Query string that must match for the item to be active (e.g. a filtered list). */
  query?: string
}

const NAV: { section?: string; items: NavItem[] }[] = [
  {
    items: [
      { to: '/app', label: 'Overview', icon: <LayoutDashboard />, end: true },
      { to: '/app/transactions', label: 'Transactions', icon: <ArrowLeftRight />, perm: 'transactions.view' },
      { to: '/app/accounts', label: 'Accounts', icon: <Landmark />, perm: 'accounts.view' },
    ],
  },
  {
    section: 'Sales & purchases',
    items: [
      { to: '/app/invoices', label: 'Invoices', icon: <FileText />, perm: 'invoices.view' },
      { to: '/app/customers', label: 'Customers', icon: <Users />, perm: 'customers.view' },
      { to: '/app/suppliers', label: 'Suppliers', icon: <Truck />, perm: 'suppliers.view' },
      { to: '/app/payments', label: 'Payments', icon: <CreditCard />, perm: ['transactions.view', 'expenses.process', 'expenses.view_all', 'expenses.approve'] },
    ],
  },
  {
    section: 'Spending',
    items: [
      { to: '/app/expenses', label: 'Expenses', icon: <Receipt />, perm: ['expenses.submit', 'expenses.view_all', 'expenses.approve', 'expenses.process'] },
      { to: '/app/expenses', query: 'status=pending', label: 'Expense requests', icon: <ClipboardCheck />, perm: ['expenses.approve', 'expenses.view_all'] },
      { to: '/app/budgets', label: 'Budgets', icon: <Target />, perm: 'budgets.view' },
      { to: '/app/recurring', label: 'Recurring', icon: <Repeat />, perm: ['recurring.manage', 'transactions.view'] },
    ],
  },
  {
    section: 'Insights',
    items: [
      { to: '/app/cash-flow', label: 'Cash flow', icon: <Wallet />, perm: 'reports.view' },
      { to: '/app/reports', label: 'Reports', icon: <BarChart3 />, perm: 'reports.view' },
      { to: '/app/analytics', label: 'Analytics', icon: <TrendingUp />, perm: 'reports.view' },
      { to: '/app/accounting', label: 'Accounting', icon: <BookOpenCheck />, perm: ['accounting.view', 'accounting.setup'] },
    ],
  },
  {
    section: 'Workspace',
    items: [
      { to: '/app/settings/team', label: 'Team', icon: <UserCog />, perm: 'members.view' },
      { to: '/app/settings/profile', label: 'Settings', icon: <Settings /> },
    ],
  },
]

const SIDEBAR_KEY = 'fc.sidebar.collapsed'

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_KEY) === '1'
    } catch {
      return false
    }
  })
  const { company } = useAuth()
  const location = useLocation()

  useEffect(() => setMobileOpen(false), [location.pathname, location.search])

  const toggleCollapsed = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(SIDEBAR_KEY, c ? '0' : '1')
      } catch {
        /* storage unavailable */
      }
      return !c
    })

  return (
    <div className="min-h-screen bg-canvas">
      {/* Desktop sidebar */}
      <aside className={cn('fixed inset-y-0 left-0 z-30 hidden transition-[width] duration-200 lg:block', collapsed ? 'w-[72px]' : 'w-64')}>
        <Sidebar collapsed={collapsed} onToggle={toggleCollapsed} />
      </aside>

      {/* Mobile and tablet sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-navy-950/50" onClick={() => setMobileOpen(false)} />
          <div className="relative h-full w-72 max-w-[85vw] animate-slide-in-right">
            <Sidebar onNavigate={() => setMobileOpen(false)} />
            <button className="absolute top-4 -right-12 rounded-lg bg-surface p-2 text-ink" onClick={() => setMobileOpen(false)} aria-label="Close menu">
              <X className="size-5" />
            </button>
          </div>
        </div>
      )}

      <div className={cn('transition-[padding] duration-200', collapsed ? 'lg:pl-[72px]' : 'lg:pl-64')}>
        <Topbar onMenu={() => setMobileOpen(true)} />
        <Banners />
        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8" key={`${company?.id}-${location.pathname.split('/')[2] ?? ''}`}>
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

function Sidebar({ onNavigate, collapsed = false, onToggle }: { onNavigate?: () => void; collapsed?: boolean; onToggle?: () => void }) {
  const { can, user, company } = useAuth()
  const location = useLocation()

  const isActive = (i: NavItem) => {
    const path = location.pathname
    const pathMatch = i.end ? path === i.to : path === i.to || path.startsWith(i.to + '/')
    if (!pathMatch) return false
    const params = new URLSearchParams(location.search)
    if (i.query) return [...new URLSearchParams(i.query)].every(([k, v]) => params.get(k) === v)
    // a plain item loses to a sibling that matches its query exactly
    return !NAV.some((g) => g.items.some((o) => o !== i && o.to === i.to && o.query && [...new URLSearchParams(o.query)].every(([k, v]) => params.get(k) === v)))
  }

  const itemCls = (active: boolean) =>
    cn(
      'group relative flex h-8 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors [&>svg]:size-[18px] [&>svg]:shrink-0',
      collapsed && 'justify-center px-0',
      active ? 'bg-white/10 text-white' : 'text-navy-200 hover:bg-white/5 hover:text-white',
    )

  return (
    <div className="flex h-full flex-col border-r border-white/5 bg-navy-800 dark:bg-[#0a1322]">
      <div className={cn('flex h-16 shrink-0 items-center', collapsed ? 'justify-center' : 'justify-between px-5')}>
        <Link to="/app" onClick={onNavigate} aria-label="FLOWCASH overview">
          <Logo light compact={collapsed} />
        </Link>
        {onToggle && !collapsed && (
          <button onClick={onToggle} className="rounded-md p-1.5 text-navy-300 transition hover:bg-white/5 hover:text-white" aria-label="Collapse sidebar">
            <PanelLeftClose className="size-4" />
          </button>
        )}
      </div>
      <nav className="scrollbar-thin flex-1 space-y-4 overflow-y-auto px-3 py-1" aria-label="Main">
        {NAV.map((group, gi) => {
          const items = group.items.filter((i) => !i.perm || can(i.perm))
          if (!items.length) return null
          return (
            <div key={gi}>
              {group.section && !collapsed && <p className="mb-1 px-3 text-xs font-medium text-navy-400">{group.section}</p>}
              {group.section && collapsed && <div className="mx-auto mb-2 h-px w-6 bg-white/10" />}
              <div className="space-y-0.5">
                {items.map((i) => {
                  const active = isActive(i)
                  return (
                    <Link
                      key={i.label}
                      to={i.query ? `${i.to}?${i.query}` : i.to}
                      className={itemCls(active)}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      title={collapsed ? i.label : undefined}
                    >
                      {active && <span className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-primary-500" aria-hidden />}
                      {i.icon}
                      {!collapsed && i.label}
                    </Link>
                  )
                })}
              </div>
            </div>
          )
        })}
      </nav>
      <div className="space-y-0.5 border-t border-white/10 p-3">
        {user?.is_super_admin && (
          <Link to="/admin" className={itemCls(false)} onClick={onNavigate} title={collapsed ? 'Platform admin' : undefined}>
            <Shield />
            {!collapsed && 'Platform admin'}
          </Link>
        )}
        {onToggle && collapsed && (
          <button onClick={onToggle} className={cn(itemCls(false), 'w-full')} aria-label="Expand sidebar" title="Expand sidebar">
            <PanelLeftOpen />
          </button>
        )}
        {!collapsed && company?.subscription && (
          <Link to="/app/settings/billing" onClick={onNavigate} className="mt-2 block rounded-lg bg-white/5 p-3 text-xs text-navy-200 transition hover:bg-white/10">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-white">{company.subscription.plan?.name ?? 'Plan'}</span>
              <span className="capitalize">{company.subscription.status.replace('_', ' ')}</span>
            </div>
            {company.subscription.status === 'trialing' && company.subscription.trial_ends_at && (
              <p className="mt-1">Trial ends {formatDate(company.subscription.trial_ends_at)}</p>
            )}
          </Link>
        )}
      </div>
    </div>
  )
}

function WorkspaceSwitcher() {
  const { session, company, switchCompany } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  if (!company) return null
  return (
    <Dropdown
      align="left"
      className="w-64"
      trigger={
        <button className="flex h-10 max-w-56 min-w-0 items-center gap-2.5 rounded-lg border border-line bg-surface px-2 text-left transition hover:bg-surface-2" aria-label="Switch workspace">
          {company.logo_url ? (
            <img src={company.logo_url} alt="" className="size-6 rounded-md bg-white object-contain p-0.5" />
          ) : (
            <span className="flex size-6 items-center justify-center rounded-md bg-navy-800 text-xs font-bold text-white dark:bg-primary-600">{company.name[0]}</span>
          )}
          <span className="hidden min-w-0 flex-1 sm:block">
            <span className="block truncate text-sm leading-tight font-semibold text-ink">{company.name}</span>
            <span className="block truncate text-[11px] leading-tight text-muted">{ROLE_LABELS[company.role ?? ''] ?? '—'}</span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted" />
        </button>
      }
    >
      <p className="px-2.5 pt-1 pb-2 text-xs font-medium text-muted">Workspaces</p>
      {session?.companies.map((c) => (
        <DropdownItem
          key={c.id}
          icon={<Building2 />}
          onClick={async () => {
            if (c.id === company.id) return
            try {
              await switchCompany(c.id)
              navigate('/app')
              toast.success(`Switched to ${c.name}`)
            } catch (e) {
              toast.error(e)
            }
          }}
        >
          <span className="flex-1 truncate">{c.name}</span>
          {c.id === company.id && <Check className="size-4 text-primary-600" />}
        </DropdownItem>
      ))}
      <div className="my-1 border-t border-line" />
      <DropdownItem icon={<Plus />} onClick={() => navigate('/onboarding/company')}>
        Create workspace
      </DropdownItem>
    </Dropdown>
  )
}

/** Searches the existing list endpoints by sending the query to the chosen module's search filter. */
function GlobalSearch() {
  const { can } = useAuth()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)

  const targets = [
    can('transactions.view') && { label: 'Transactions', to: '/app/transactions', icon: <ArrowLeftRight /> },
    can('invoices.view') && { label: 'Invoices', to: '/app/invoices', icon: <FileText /> },
    can('customers.view') && { label: 'Customers', to: '/app/customers', icon: <Users /> },
    can('suppliers.view') && { label: 'Suppliers', to: '/app/suppliers', icon: <Truck /> },
    can(['expenses.submit', 'expenses.view_all', 'expenses.approve', 'expenses.process']) && { label: 'Expenses', to: '/app/expenses', icon: <Receipt /> },
  ].filter(Boolean) as { label: string; to: string; icon: ReactNode }[]

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        input.current?.focus()
      }
    }
    const m = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false)
    window.addEventListener('keydown', k)
    document.addEventListener('mousedown', m)
    return () => {
      window.removeEventListener('keydown', k)
      document.removeEventListener('mousedown', m)
    }
  }, [])

  const go = (t: { to: string }) => {
    navigate(`${t.to}?search=${encodeURIComponent(q.trim())}`)
    setOpen(false)
    setQ('')
    input.current?.blur()
  }

  if (!targets.length) return null
  const show = open && q.trim().length > 0

  return (
    <div ref={box} className="relative hidden w-full max-w-sm md:block">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
      <input
        ref={input}
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
          setIndex(0)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (!show) return
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setIndex((i) => (i + 1) % targets.length)
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setIndex((i) => (i - 1 + targets.length) % targets.length)
          } else if (e.key === 'Enter') {
            e.preventDefault()
            go(targets[index])
          } else if (e.key === 'Escape') setOpen(false)
        }}
        placeholder="Search invoices, customers, transactions…"
        aria-label="Search"
        className="h-10 w-full rounded-lg border border-line bg-surface-2 pr-14 pl-9 text-sm text-ink placeholder:text-muted focus:border-primary-500 focus:bg-surface focus:ring-4 focus:ring-primary-500/10 focus:outline-none"
      />
      <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-line bg-surface px-1.5 py-0.5 text-[10px] font-semibold text-muted lg:block">Ctrl K</kbd>
      {show && (
        <div className="absolute inset-x-0 top-full z-40 mt-2 animate-slide-up rounded-xl border border-line bg-surface p-1.5 shadow-pop" role="listbox">
          <p className="px-2.5 pt-1 pb-1.5 text-xs font-medium text-muted">Search “{q.trim()}” in</p>
          {targets.map((t, i) => (
            <button
              key={t.to}
              role="option"
              aria-selected={i === index}
              onMouseEnter={() => setIndex(i)}
              onClick={() => go(t)}
              className={cn('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium [&>svg]:size-4', i === index ? 'bg-surface-2 text-ink' : 'text-ink-2')}
            >
              {t.icon}
              <span className="flex-1">{t.label}</span>
              {i === index && <CornerDownLeft className="size-3.5 text-muted" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const { user, logout } = useAuth()
  const { resolved, toggle } = useTheme()
  const navigate = useNavigate()

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b sm:gap-3 border-line bg-surface/90 px-4 backdrop-blur sm:px-6 lg:px-8">
      <IconButton label="Open menu" className="lg:hidden" onClick={onMenu}>
        <Menu className="size-5" />
      </IconButton>
      <WorkspaceSwitcher />
      <div className="flex flex-1 justify-center px-2">
        <GlobalSearch />
      </div>
      <QuickCreate />
      <div className="flex items-center gap-0.5">
        <IconButton label={resolved === 'dark' ? 'Light mode' : 'Dark mode'} onClick={toggle}>
          {resolved === 'dark' ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
        </IconButton>
        <IconButton label="Help and support" className="hidden sm:inline-flex" onClick={() => navigate('/app/support')}>
          <HelpCircle className="size-[18px]" />
        </IconButton>
        <NotificationBell />
      </div>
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
        <DropdownItem icon={<Settings />} onClick={() => navigate('/app/settings')}>Profile & settings</DropdownItem>
        <DropdownItem icon={<CreditCard />} onClick={() => navigate('/app/settings/billing')}>Plan & billing</DropdownItem>
        <DropdownItem icon={<LifeBuoy />} onClick={() => navigate('/app/support')}>Help & support</DropdownItem>
        {user?.is_super_admin && <DropdownItem icon={<Shield />} onClick={() => navigate('/admin')}>Platform admin</DropdownItem>}
        <div className="my-1 border-t border-line" />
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
  )
}

function QuickCreate() {
  const { can } = useAuth()
  const navigate = useNavigate()
  const items = [
    can('invoices.manage') && { label: 'New invoice', icon: <FileText />, to: '/app/invoices/new' },
    can('transactions.create') && { label: 'Record transaction', icon: <ArrowLeftRight />, to: '/app/transactions?new=1' },
    can('expenses.submit') && { label: 'Submit expense', icon: <Receipt />, to: '/app/expenses/new' },
    can('transfers.create') && { label: 'Transfer money', icon: <Wallet />, to: '/app/transactions?transfer=1' },
    can('customers.manage') && { label: 'Add customer', icon: <Users />, to: '/app/customers?new=1' },
  ].filter(Boolean) as { label: string; icon: ReactNode; to: string }[]
  if (!items.length) return null
  return (
    <Dropdown trigger={<Button icon={<Plus className="size-4" />} className="hidden sm:inline-flex">New</Button>}>
      {items.map((i) => (
        <DropdownItem key={i.to} icon={i.icon} onClick={() => navigate(i.to)}>
          {i.label}
        </DropdownItem>
      ))}
    </Dropdown>
  )
}

function NotificationBell() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { company } = useAuth()
  const { data: count } = useQuery({
    queryKey: ['notifications', 'count', company?.id],
    queryFn: () => api.get<{ count: number }>('/notifications/unread-count'),
    refetchInterval: 60_000,
    enabled: !!company,
  })
  const { data: latest, refetch } = useQuery({
    queryKey: ['notifications', 'latest', company?.id],
    queryFn: () => api.list<AppNotification>('/notifications', { per_page: 6 }),
    enabled: false,
  })

  const levelDot = { info: 'bg-primary-500', success: 'bg-success-500', warning: 'bg-warning-500', danger: 'bg-danger-500' }

  return (
    <Dropdown
      className="w-80 p-0"
      trigger={
        <span onClick={() => void refetch()}>
          <IconButton label="Notifications" className="relative">
            <Bell className="size-5" />
            {!!count?.count && (
              <span className="absolute top-1.5 right-1.5 flex min-w-4 items-center justify-center rounded-full bg-danger-600 px-1 text-[10px] leading-4 font-bold text-white">
                {count.count > 9 ? '9+' : count.count}
              </span>
            )}
          </IconButton>
        </span>
      }
    >
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <p className="text-sm font-semibold text-ink">Notifications</p>
        {!!count?.count && (
          <button
            className="text-xs font-semibold text-primary-600 hover:underline"
            onClick={async (e) => {
              e.stopPropagation()
              await api.post('/notifications/read-all')
              await qc.invalidateQueries({ queryKey: ['notifications'] })
            }}
          >
            Mark all read
          </button>
        )}
      </div>
      <div className="max-h-96 overflow-y-auto">
        {!latest?.data.length && <p className="px-4 py-8 text-center text-sm text-muted">You're all caught up.</p>}
        {latest?.data.map((n) => (
          <button
            key={n.id}
            onClick={async () => {
              if (!n.read_at) await api.post(`/notifications/${n.id}/read`).catch(() => undefined)
              void qc.invalidateQueries({ queryKey: ['notifications'] })
              if (n.url) navigate(n.url)
            }}
            className={cn('flex w-full gap-3 border-b border-line px-4 py-3 text-left transition last:border-0 hover:bg-surface-2', !n.read_at && 'bg-primary-50/40 dark:bg-primary-900/10')}
          >
            <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', levelDot[n.level])} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink">{n.title}</span>
              <span className="line-clamp-2 block text-xs text-muted">{n.body}</span>
              <span className="mt-1 block text-[11px] text-muted">{timeAgo(n.created_at)}</span>
            </span>
          </button>
        ))}
      </div>
      <Link to="/app/notifications" className="block border-t border-line px-4 py-2.5 text-center text-xs font-semibold text-primary-600 hover:bg-surface-2">
        View all notifications
      </Link>
    </Dropdown>
  )
}

function Banners() {
  const { user, company, session } = useAuth()
  const toast = useToast()
  const [sending, setSending] = useState(false)
  const sub = company?.subscription
  return (
    <>
      {session?.platform.maintenance_banner && (
        <div className="bg-navy-800 px-4 py-2 text-center text-sm font-medium text-white">{session.platform.maintenance_banner}</div>
      )}
      {company?.status === 'suspended' && (
        <div className="bg-danger-600 px-4 py-2 text-center text-sm font-medium text-white">
          This company is suspended. You can view data but not make changes. <Link to="/app/support" className="underline">Contact support</Link>
        </div>
      )}
      {sub && !sub.grants_access && (
        <div className="bg-warning-500 px-4 py-2 text-center text-sm font-medium text-navy-900">
          Your subscription has ended — the workspace is read-only. <Link to="/app/settings/billing" className="underline">Review your plan</Link>
        </div>
      )}
      {user && !user.email_verified && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-warning-100 bg-warning-50 px-4 py-2 text-sm text-warning-700 dark:border-warning-700/30 dark:bg-warning-700/10 dark:text-warning-500">
          <span>Please verify your email address ({user.email}).</span>
          <button
            disabled={sending}
            className="font-semibold underline disabled:opacity-50"
            onClick={async () => {
              setSending(true)
              try {
                const r = await api.post('/auth/email/resend')
                toast.success(r.message ?? 'Verification email sent')
              } catch (e) {
                toast.error(e)
              } finally {
                setSending(false)
              }
            }}
          >
            Resend link
          </button>
        </div>
      )}
    </>
  )
}

