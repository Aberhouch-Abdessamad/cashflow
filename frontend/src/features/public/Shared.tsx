import type { ReactNode } from 'react'
import { ArrowRight, Check } from 'lucide-react'
import { ButtonLink } from '@/components/ui'
import { cn } from '@/lib/utils'

/** Kept for compatibility with older imports; the light site uses LightBackdrop. */
export function NavyBackdrop({ className }: { className?: string }) {
  return <div className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)} aria-hidden><div className="fc-grid absolute inset-0" /></div>
}

/** Faint blueprint grid fading out downwards. */
export function LightBackdrop({ className }: { className?: string }) {
  return <div className={cn('fc-grid-light pointer-events-none absolute inset-0', className)} aria-hidden />
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-sm font-semibold text-[#2563EB]">{children}</p>
}

export function Section({
  id,
  kicker,
  title,
  description,
  children,
  className,
  center,
}: {
  id?: string
  kicker?: string
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  className?: string
  center?: boolean
}) {
  return (
    <section id={id} className={cn('mx-auto max-w-7xl scroll-mt-20 px-5 py-20 sm:px-8 lg:py-24', className)}>
      <div className={cn('max-w-2xl', center && 'mx-auto text-center')}>
        {kicker && <Eyebrow>{kicker}</Eyebrow>}
        <h2 className={cn('text-3xl leading-[1.15] font-bold tracking-[-0.025em] text-[#172C45] sm:text-4xl', kicker && 'mt-3')}>{title}</h2>
        {description && <p className={cn('mt-4 text-lg leading-relaxed text-[#64748B]', center && 'mx-auto')}>{description}</p>}
      </div>
      {children && <div className="mt-12">{children}</div>}
    </section>
  )
}

/** Light page hero for the inner pages. */
export function PageHero({ kicker, title, description, children }: { kicker?: string; title: ReactNode; description: ReactNode; children?: ReactNode }) {
  return (
    <div className="relative overflow-hidden border-b border-[#E5EAF0] bg-white">
      <LightBackdrop />
      <div className="relative mx-auto max-w-7xl px-5 pt-16 pb-16 sm:px-8 lg:pt-24 lg:pb-20">
        <div className="max-w-3xl">
          {kicker && <Eyebrow>{kicker}</Eyebrow>}
          <h1 className="mt-3 text-4xl leading-[1.08] font-bold tracking-[-0.03em] text-[#172C45] sm:text-[3.25rem]">{title}</h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[#64748B] sm:text-xl">{description}</p>
        </div>
        {children}
      </div>
    </div>
  )
}

export function CtaBand() {
  return (
    <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-8 lg:pb-24">
      <div className="relative overflow-hidden rounded-2xl border border-[#E5EAF0] bg-[#F5F7FA] px-6 py-14 sm:px-12 lg:flex lg:items-center lg:justify-between lg:gap-12 lg:py-16">
        <LightBackdrop />
        <div className="relative max-w-xl">
          <h2 className="text-3xl leading-[1.15] font-bold tracking-[-0.025em] text-[#172C45] sm:text-4xl">Ready to take control of your finances?</h2>
          <p className="mt-4 text-lg text-[#64748B]">Set up your company and send your first invoice today. Free for 14 days, no card required.</p>
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-[#64748B]">
            {['Every feature included', 'Cancel any time', 'Export your data'].map((t) => (
              <span key={t} className="inline-flex items-center gap-1.5"><Check className="size-4 text-[#16A36A]" />{t}</span>
            ))}
          </div>
        </div>
        <div className="relative mt-8 flex flex-col gap-3 sm:flex-row lg:mt-0 lg:shrink-0">
          <ButtonLink to="/register" size="lg" iconRight={<ArrowRight className="size-4" />}>Get started</ButtonLink>
          <ButtonLink to="/contact" size="lg" variant="secondary">Talk to us</ButtonLink>
        </div>
      </div>
    </section>
  )
}

export function FaqList({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="divide-y divide-[#E5EAF0] border-y border-[#E5EAF0]">
      {items.map((f) => (
        <details key={f.q} className="group py-5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-base font-semibold text-[#172C45] [&::-webkit-details-marker]:hidden">
            {f.q}
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-[#E5EAF0] text-[#64748B] transition-transform duration-200 group-open:rotate-45" aria-hidden>+</span>
          </summary>
          <p className="mt-3 max-w-3xl leading-relaxed text-[#64748B]">{f.a}</p>
        </details>
      ))}
    </div>
  )
}
