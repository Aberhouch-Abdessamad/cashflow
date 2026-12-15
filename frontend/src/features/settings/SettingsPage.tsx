import { Navigate, NavLink, useParams } from 'react-router-dom'
import { Bell, Building2, CreditCard, FolderTree, History, Layers, Lock, User, Users } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/shared'
import { NotificationSettings, ProfileSettings, SecuritySettings } from './ProfileSettings'
import { BillingSettings, CompanySettings } from './CompanySettings'
import { DepartmentSettings, TeamSettings } from './TeamSettings'
import { AuditSettings, CategorySettings } from './OtherSettings'

const TABS = [
  { key: 'profile', label: 'Profile', icon: User, group: 'Personal' },
  { key: 'security', label: 'Security', icon: Lock, group: 'Personal' },
  { key: 'notifications', label: 'Notifications', icon: Bell, group: 'Personal' },
  { key: 'company', label: 'Company', icon: Building2, group: 'Company', perm: 'company.manage' },
  { key: 'team', label: 'Team & roles', icon: Users, group: 'Company', perm: 'members.view' },
  { key: 'departments', label: 'Departments', icon: Layers, group: 'Company', perm: 'company.manage' },
  { key: 'categories', label: 'Categories', icon: FolderTree, group: 'Company', perm: 'categories.manage' },
  { key: 'billing', label: 'Plan & billing', icon: CreditCard, group: 'Company' },
  { key: 'audit', label: 'Audit log', icon: History, group: 'Company', perm: 'audit.view' },
]

export default function SettingsPage() {
  const { tab = 'profile' } = useParams()
  const { can } = useAuth()
  const visible = TABS.filter((t) => !t.perm || can(t.perm))
  if (!visible.some((t) => t.key === tab)) return <Navigate to="/app/settings/profile" replace />

  const content = {
    profile: <ProfileSettings />,
    security: <SecuritySettings />,
    notifications: <NotificationSettings />,
    company: <CompanySettings />,
    team: <TeamSettings />,
    departments: <DepartmentSettings />,
    categories: <CategorySettings />,
    billing: <BillingSettings />,
    audit: <AuditSettings />,
  }[tab]

  return (
    <>
      <PageHeader title="Settings" description="Manage your profile, company and team." />
      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <nav className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
          {['Personal', 'Company'].map((group) => (
            <div key={group} className="contents lg:block lg:space-y-0.5">
              <p className="hidden px-3 pt-3 pb-1.5 text-[11px] font-semibold tracking-wider text-muted uppercase first:pt-0 lg:block">{group}</p>
              {visible.filter((t) => t.group === group).map((t) => (
                <NavLink
                  key={t.key}
                  to={`/app/settings/${t.key}`}
                  className={({ isActive }) => cn('flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition', isActive ? 'bg-surface text-primary-700 shadow-card dark:text-primary-300' : 'text-ink-2 hover:bg-surface/70 hover:text-ink')}
                >
                  <t.icon className="size-4" />
                  {t.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="min-w-0">{content}</div>
      </div>
    </>
  )
}
