import { ButtonLink } from '@/components/ui'
import { Logo } from '@/components/shared'

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-6 text-center">
      <Logo />
      <p className="mt-10 text-7xl font-extrabold tracking-tight text-primary-600">404</p>
      <h1 className="mt-4 text-2xl font-bold text-ink">Page not found</h1>
      <p className="mt-2 max-w-sm text-muted">The page you're looking for doesn't exist or was moved.</p>
      <div className="mt-8 flex gap-3">
        <ButtonLink to="/">Go home</ButtonLink>
        <ButtonLink to="/app" variant="secondary">Open dashboard</ButtonLink>
      </div>
    </div>
  )
}
