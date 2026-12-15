import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { ShieldOff } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { EmptyState, FullScreenLoader, ButtonLink } from '@/components/ui'

export function RequireAuth() {
  const { status } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <FullScreenLoader />
  if (status === 'guest') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return <Outlet />
}

export function RequireCompany() {
  const { company, user } = useAuth()
  if (!company) return <Navigate to={user?.is_super_admin ? '/admin' : '/onboarding/company'} replace />
  return <Outlet />
}

export function RequireSuperAdmin() {
  const { user } = useAuth()
  if (!user?.is_super_admin) return <Navigate to="/app" replace />
  return <Outlet />
}

export function GuestOnly() {
  const { status } = useAuth()
  if (status === 'loading') return <FullScreenLoader />
  if (status === 'authenticated') return <Navigate to="/app" replace />
  return <Outlet />
}

export function Can({ perm, children, fallback = null }: { perm: string | string[]; children: ReactNode; fallback?: ReactNode }) {
  const { can } = useAuth()
  return <>{can(perm) ? children : fallback}</>
}

export function RequirePermission({ perm, children }: { perm: string | string[]; children: ReactNode }) {
  const { can } = useAuth()
  if (!can(perm)) {
    return (
      <EmptyState
        icon={<ShieldOff className="size-6" />}
        title="You don't have access to this page"
        description="Ask a company owner or administrator to grant you the required role."
        action={<ButtonLink to="/app" variant="secondary">Back to dashboard</ButtonLink>}
      />
    )
  }
  return <>{children}</>
}
