import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, Minus } from 'lucide-react'
import { api } from '@/lib/api'
import { formatMoney } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ButtonLink, Skeleton } from '@/components/ui'
import type { Plan } from '@/types'
import { CtaBand, FaqList, PageHero, Section } from './Shared'
import { faqs } from '@/content/site'

const limit = (v: number | null) => (v === null ? 'Unlimited' : v.toLocaleString())

function usePlans() {
  return useQuery({ queryKey: ['public', 'plans'], queryFn: () => api.get<Plan[]>('/plans'), staleTime: 5 * 60_000 })
}

function CycleToggle({ cycle, setCycle }: { cycle: 'monthly' | 'yearly'; setCycle: (c: 'monthly' | 'yearly') => void }) {
  return (
    <div className="mb-10 flex justify-center">
      <div className="relative inline-flex rounded-lg border border-[#E5EAF0] bg-white p-1">
        {(['monthly', 'yearly'] as const).map((c) => (
          <button
            key={c}
            onClick={() => setCycle(c)}
            className={cn('relative rounded-md px-4 py-1.5 text-sm font-semibold transition', cycle === c ? 'bg-[#172C45] text-white' : 'text-[#64748B] hover:text-[#172C45]')}
          >
            {c === 'monthly' ? 'Monthly' : 'Yearly'}
            {c === 'yearly' && <span className={cn('ml-2 rounded-full px-1.5 py-0.5 text-[11px]', cycle === c ? 'bg-[#16A36A] text-white' : 'bg-[#16A36A]/10 text-[#16A36A]')}>2 months free</span>}
          </button>
        ))}
      </div>
    </div>
  )
}

export function PricingCards() {
  const [cycle, setCycle] = useState<'monthly' | 'yearly'>('monthly')
  const { data: plans, isLoading, isError } = usePlans()

  return (
    <div>
      <CycleToggle cycle={cycle} setCycle={setCycle} />
      {isLoading && <div className="grid gap-6 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[480px] rounded-xl" />)}</div>}
      {(isError || (!isLoading && !plans?.length)) && (
        <p className="text-center text-[#64748B]">Pricing couldn’t be loaded right now. <a href="/contact" className="font-semibold text-[#2563EB] hover:underline">Contact us</a> for a quote.</p>
      )}
      {plans && plans.length > 0 && (
        <div className="mx-auto grid max-w-6xl items-stretch gap-6 lg:grid-cols-3">
          {plans.map((p) => {
            const featured = p.is_featured
            const price = cycle === 'yearly' ? p.price_yearly : p.price_monthly
            return (
              <div
                key={p.id}
                className={cn(
                  'relative flex h-full flex-col rounded-xl bg-white p-7 text-left lg:p-8',
                  featured ? 'border-2 border-[#2563EB] shadow-[0_24px_60px_-30px_rgba(37,99,235,0.5)]' : 'border border-[#E5EAF0]',
                )}
              >
                {featured && (
                  <span className="absolute -top-3 left-7 rounded-full bg-[#2563EB] px-3 py-0.5 text-xs font-semibold text-white">Most popular</span>
                )}
                <div className="relative flex flex-1 flex-col">
                  <h3 className="text-lg font-semibold text-[#172C45]">{p.name}</h3>
                  <p className="mt-2 min-h-12 text-sm leading-relaxed text-[#64748B]">{p.description}</p>
                  <p className="mt-8 flex items-baseline gap-1.5">
                    <span className="text-4xl font-bold tracking-[-0.03em] text-[#172C45] tabular">{formatMoney(price, p.currency).replace(/\.00$/, '')}</span>
                    <span className="text-sm text-[#64748B]">/{cycle === 'yearly' ? 'year' : 'month'}</span>
                  </p>
                  <ButtonLink
                    to={`/register?plan=${p.slug}`}
                    size="lg"
                    variant={featured ? 'primary' : 'secondary'}
                    className="mt-6 w-full"
                  >
                    Start free trial
                  </ButtonLink>
                  <div className="mt-6 grid grid-cols-3 gap-2 rounded-lg bg-[#F5F7FA] p-3 text-center">
                    {[['Users', p.max_users], ['Accounts', p.max_accounts], ['Invoices/mo', p.max_invoices_per_month]].map(([l, v]) => (
                      <div key={l as string}>
                        <p className="text-sm font-bold text-[#172C45] tabular">{v === null ? 'Unlimited' : String(v)}</p>
                        <p className="text-[11px] text-[#64748B]">{l as string}</p>
                      </div>
                    ))}
                  </div>
                  <ul className="mt-6 space-y-3 text-sm">
                    {p.features.map((f) => (
                      <li key={f} className="flex gap-2.5 text-[#172C45]">
                        <Check className="mt-0.5 size-4 shrink-0 text-[#16A36A]" />
                        {f}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function ComparisonTable() {
  const { data: plans } = usePlans()
  if (!plans?.length) return null
  const rows: [string, (p: Plan) => string | boolean][] = [
    ['Team members', (p) => limit(p.max_users)],
    ['Financial accounts', (p) => limit(p.max_accounts)],
    ['Invoices per month', (p) => limit(p.max_invoices_per_month)],
    ['Ledger, transfers & reconciliation', () => true],
    ['Invoices with partial payments', () => true],
    ['Expense approvals & receipts', () => true],
    ['Budgets, recurring & forecasting', () => true],
    ['PDF & Excel reports', () => true],
    ['Audit log', () => true],
  ]
  return (
    <div className="scrollbar-thin overflow-x-auto rounded-xl border border-[#E5EAF0] bg-white">
      <table className="w-full min-w-[680px] text-left text-sm">
        <thead>
          <tr className="border-b border-line">
            <th className="p-6 text-base font-bold text-[#172C45]">Compare plans</th>
            {plans.map((p) => (
              <th key={p.id} className={cn('p-6 text-center text-base font-bold', p.is_featured ? 'text-[#2563EB]' : 'text-[#172C45]')}>{p.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, fn]) => (
            <tr key={label} className="border-b border-line last:border-0">
              <th scope="row" className="px-6 py-4 font-medium text-[#475569]">{label}</th>
              {plans.map((p) => {
                const v = fn(p)
                return (
                  <td key={p.id} className={cn('px-6 py-4 text-center font-semibold text-[#172C45] tabular', p.is_featured && 'bg-[#2563EB]/[0.04]')}>
                    {v === true ? <Check className="mx-auto size-5 text-[#16A36A]" /> : v === false ? <Minus className="mx-auto size-5 text-[#64748B]" /> : v}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function PricingPage() {
  return (
    <>
      <PageHero kicker="14-day free trial on every plan" title="Pricing that grows with your team" description="Every plan includes the full ledger, invoicing, expense approvals, budgets and reports. Choose the size that fits today and change any time." />
      <section className="mx-auto max-w-7xl px-5 pt-14 sm:px-8">
        <PricingCards />
      </section>
      <Section title="Every feature, on every plan" description="Plans differ only in how many people, accounts and invoices you need.">
        <ComparisonTable />
      </Section>
      <section className="mx-auto grid max-w-7xl gap-12 px-5 pb-24 sm:px-8 lg:grid-cols-[1fr_1.7fr]">
        <h2 className="text-3xl leading-[1.15] font-bold tracking-[-0.025em] text-[#172C45] sm:text-4xl">Billing questions</h2>
        <FaqList
          items={faqs
            .filter((f) => /trial|export|currenc/i.test(f.q))
            .concat([{ q: 'How is billing handled?', a: 'When your trial ends, our team activates your plan by invoice or bank transfer. Your plan, limits and renewal date are always visible under Settings, then Plan & billing.' }])}
        />
      </section>
      <CtaBand />
    </>
  )
}
