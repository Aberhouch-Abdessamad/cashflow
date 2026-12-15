import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeftRight, ArrowRight, BarChart3, Building2, Check, ClipboardCheck, Clock, Download, FileText, Landmark, LineChart, Lock, Receipt, Repeat, ScrollText, Scale,
  ShieldCheck, Target, TrendingUp, Users, Wallet,
} from 'lucide-react'
import { ButtonLink } from '@/components/ui'
import { cn } from '@/lib/utils'
import { faqs } from '@/content/site'
import { CtaBand, Eyebrow, FaqList, LightBackdrop, Section } from './Shared'
import { AppScreen, ApprovalMock, BudgetMock, ForecastMock, InvoiceMock } from './Mockups'
import { PricingCards } from './PricingPage'

const FACTS = [
  { icon: Scale, text: 'Exact to the cent' },
  { icon: ClipboardCheck, text: 'Approvals built in' },
  { icon: Building2, text: 'Several companies, one login' },
  { icon: Download, text: 'Every report in PDF and Excel' },
]

const OVERVIEW = [
  { icon: Landmark, title: 'Record every movement', text: 'Bank, cash, card and mobile-money accounts share one ledger. Balances update the moment money moves.' },
  { icon: ClipboardCheck, title: 'Approve before you pay', text: 'Spending goes through a request, an approval and a payment, so nothing leaves an account by accident.' },
  { icon: LineChart, title: 'Understand performance', text: 'Profit, cash flow and budgets come from the same entries, so every report agrees with the others.' },
]

const SHOWCASE = [
  {
    id: 'invoices',
    icon: FileText,
    title: 'Invoice management',
    text: 'Send professional invoices and always know who owes you what.',
    points: ['Taxes and discounts calculated for you', 'Full or partial payments recorded', 'Overdue invoices flagged automatically'],
    mock: <InvoiceMock />,
  },
  {
    id: 'expenses',
    icon: Receipt,
    title: 'Expense management',
    text: 'Every expense is requested, approved and paid by the right people.',
    points: ['Receipts attached from any device', 'Approve or reject with a reason', 'Paid from the right account, never twice'],
    mock: <ApprovalMock />,
  },
  {
    id: 'budgets',
    icon: Target,
    title: 'Budgets',
    text: 'Know about overspending this month, not next month.',
    points: ['By category or department', 'Alerts at the threshold you choose', 'Spending tracked as it happens'],
    mock: <BudgetMock />,
  },
  {
    id: 'cash-flow',
    icon: TrendingUp,
    title: 'Cash flow analytics',
    text: 'See money in and out by month, and what is coming next.',
    points: ['Actual and projected side by side', 'Open invoices and bills included', 'Spot a tight month before it arrives'],
    mock: <ForecastMock />,
  },
]

const FEATURES = [
  { icon: TrendingUp, title: 'Income & expenses', text: 'Categorised, searchable, with receipts.' },
  { icon: Wallet, title: 'Financial accounts', text: 'Live balances, transfers, reconciliation.' },
  { icon: ArrowLeftRight, title: 'Transactions', text: 'Immutable entries with reversals.' },
  { icon: FileText, title: 'Invoices & payments', text: 'PDF invoices and partial payments.' },
  { icon: Users, title: 'Customers & suppliers', text: 'Balances and history per contact.' },
  { icon: Receipt, title: 'Expense requests', text: 'Submit, approve, reject, pay.' },
  { icon: Target, title: 'Budgets', text: 'Limits with alerts.' },
  { icon: Repeat, title: 'Recurring', text: 'Rent and payroll on schedule.' },
  { icon: Clock, title: 'Cash flow', text: 'Actuals and forecast.' },
  { icon: BarChart3, title: 'Reports', text: 'P&L, receivables, payables.' },
]

const ROLES = [
  ['Owner', 'Everything, including billing'],
  ['Admin', 'Everything except ownership'],
  ['Accountant', 'Books, invoices, payments, reports'],
  ['Manager', 'Approves expenses, manages budgets'],
  ['Employee', 'Submits expenses'],
  ['Viewer', 'Read-only'],
]

export default function HomePage() {
  return (
    <>
      <Hero />

      {/* Facts strip */}
      <div className="border-y border-[#E5EAF0] bg-white">
        <ul className="mx-auto grid max-w-7xl grid-cols-2 gap-x-6 gap-y-4 px-5 py-6 sm:px-8 lg:grid-cols-4">
          {FACTS.map((f) => (
            <li key={f.text} className="flex items-center gap-3 text-sm font-medium text-[#172C45]">
              <f.icon className="size-5 text-[#2563EB]" />
              {f.text}
            </li>
          ))}
        </ul>
      </div>

      {/* Product overview */}
      <Section id="product" kicker="Product" title="One platform for your money, from first entry to final report" className="pb-16 lg:pb-20">
        <div className="grid gap-6 md:grid-cols-3">
          {OVERVIEW.map((o) => (
            <div key={o.title} className="rounded-xl border border-[#E5EAF0] bg-white p-7">
              <span className="flex size-10 items-center justify-center rounded-lg bg-[#2563EB]/10 text-[#2563EB]"><o.icon className="size-5" /></span>
              <h3 className="mt-5 text-lg font-semibold text-[#172C45]">{o.title}</h3>
              <p className="mt-2 leading-relaxed text-[#64748B]">{o.text}</p>
            </div>
          ))}
        </div>
      </Section>

      <Showcase />

      {/* All features */}
      <section className="border-y border-[#E5EAF0] bg-[#F5F7FA]">
        <Section kicker="Features" title="Everything a finance team needs" description="Ten modules that work together, so you don’t have to connect ten tools." className="py-20 lg:py-24">
          <div className="grid gap-px overflow-hidden rounded-xl border border-[#E5EAF0] bg-[#E5EAF0] sm:grid-cols-2 lg:grid-cols-5">
            {FEATURES.map((f) => (
              <div key={f.title} className="bg-white p-6">
                <f.icon className="size-5 text-[#2563EB]" />
                <h3 className="mt-4 text-sm font-semibold text-[#172C45]">{f.title}</h3>
                <p className="mt-1 text-sm text-[#64748B]">{f.text}</p>
              </div>
            ))}
          </div>
          <Link to="/features" className="mt-8 inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:underline">
            Explore all features <ArrowRight className="size-4" />
          </Link>
        </Section>
      </section>

      {/* Trust */}
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-20 sm:px-8 lg:grid-cols-2 lg:gap-20 lg:py-24">
        <div>
          <Eyebrow>Security and control</Eyebrow>
          <h2 className="mt-3 text-3xl leading-[1.15] font-bold tracking-[-0.025em] text-[#172C45] sm:text-4xl">Built for teams that handle real money</h2>
          <p className="mt-4 text-lg leading-relaxed text-[#64748B]">Everyone sees only what their role allows, in each company, and every change leaves a trace.</p>
          <ul className="mt-8 space-y-4">
            {[
              [ShieldCheck, 'Each company’s books are kept fully separate'],
              [Lock, 'Two-factor sign-in with an authenticator app'],
              [ScrollText, 'An audit log of every approval and financial change'],
              [Scale, 'Posted entries are never edited; corrections are reversals'],
            ].map(([I, t]) => {
              const Icon = I as typeof Lock
              return (
                <li key={t as string} className="flex gap-3 text-[#172C45]">
                  <Icon className="mt-0.5 size-5 shrink-0 text-[#16A36A]" />
                  {t as string}
                </li>
              )
            })}
          </ul>
        </div>
        <div className="overflow-hidden rounded-xl border border-[#E5EAF0] bg-white shadow-[0_24px_60px_-30px_rgba(23,44,69,0.25)]" aria-hidden>
          <div className="flex items-center justify-between border-b border-[#E5EAF0] px-5 py-3.5">
            <p className="text-sm font-semibold text-[#172C45]">Team roles</p>
            <span className="rounded-md bg-[#F5F7FA] px-2 py-1 text-xs font-medium text-[#64748B]">Atlas Digital Studio</span>
          </div>
          <ul className="divide-y divide-[#E5EAF0]">
            {ROLES.map(([r, d], i) => (
              <li key={r} className="flex items-center gap-3 px-5 py-3">
                <span className={cn('flex size-8 items-center justify-center rounded-full text-xs font-bold text-white', ['bg-[#172C45]', 'bg-[#2563EB]', 'bg-[#16A36A]', 'bg-[#5B7BA6]', 'bg-[#60A5FA]', 'bg-[#94A3B8]'][i])}>{r[0]}</span>
                <span className="w-24 text-sm font-semibold text-[#172C45]">{r}</span>
                <span className="text-sm text-[#64748B]">{d}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Pricing */}
      <section className="border-y border-[#E5EAF0] bg-[#F5F7FA]">
        <Section id="pricing" center kicker="Pricing" title="Simple pricing, every feature included" description="Choose by the size of your team. Start with 14 days free.">
          <PricingCards />
        </Section>
      </section>

      {/* FAQ */}
      <section className="mx-auto grid max-w-7xl gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[0.8fr_1.2fr] lg:py-24">
        <div>
          <Eyebrow>FAQ</Eyebrow>
          <h2 className="mt-3 text-3xl leading-[1.15] font-bold tracking-[-0.025em] text-[#172C45] sm:text-4xl">Questions, answered</h2>
          <p className="mt-4 text-[#64748B]">
            Can’t find what you need? <Link to="/contact" className="font-semibold text-[#2563EB] hover:underline">Contact us</Link>.
          </p>
        </div>
        <FaqList items={faqs.slice(0, 6)} />
      </section>

      <CtaBand />
    </>
  )
}

function Hero() {
  return (
    <section className="relative overflow-hidden bg-white">
      <LightBackdrop />
      {/* Slanted brand band behind the product, on large screens */}
      <div className="absolute inset-y-0 right-0 hidden w-[46%] bg-[#EEF4FF] [clip-path:polygon(22%_0,100%_0,100%_100%,0_100%)] lg:block" aria-hidden />
      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 pt-14 pb-16 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-10 lg:pt-20 lg:pb-24">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#E5EAF0] bg-white px-3 py-1 text-sm font-medium text-[#475569]">
            <span className="size-1.5 rounded-full bg-[#16A36A]" /> Smart financial management for modern businesses
          </span>
          <h1 className="mt-6 text-[2.75rem] leading-[1.05] font-bold tracking-[-0.035em] text-[#172C45] sm:text-6xl">Take control of your business finances.</h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#64748B] sm:text-xl">
            Manage your money, track expenses, automate invoices, and understand your business performance — all in one intelligent platform.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <ButtonLink to="/register" size="lg" iconRight={<ArrowRight className="size-4" />}>Get started</ButtonLink>
            <ButtonLink to="/features" size="lg" variant="secondary">Explore features</ButtonLink>
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-[#64748B]">
            {['14-day free trial', 'No card required', 'Set up in minutes'].map((t) => (
              <li key={t} className="inline-flex items-center gap-1.5"><Check className="size-4 text-[#16A36A]" />{t}</li>
            ))}
          </ul>
        </div>
        <div className="relative min-w-0 lg:-mr-24 xl:-mr-40">
          <AppScreen className="border-[#E5EAF0] shadow-[0_40px_80px_-30px_rgba(23,44,69,0.35)]" />
        </div>
      </div>
    </section>
  )
}

function Showcase() {
  const [active, setActive] = useState(0)
  const item = SHOWCASE[active]
  return (
    <section className="mx-auto max-w-7xl scroll-mt-20 px-5 pb-20 sm:px-8 lg:pb-24" id="modules">
      <div className="mb-10 max-w-2xl">
        <Eyebrow>How it works</Eyebrow>
        <h2 className="mt-3 text-3xl leading-[1.15] font-bold tracking-[-0.025em] text-[#172C45] sm:text-4xl">The work you do every week, done in one place</h2>
      </div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-12">
        <div className="space-y-2" role="tablist" aria-label="Modules">
          {SHOWCASE.map((s, i) => (
            <button
              key={s.id}
              role="tab"
              aria-selected={i === active}
              onClick={() => setActive(i)}
              className={cn(
                'w-full rounded-xl border p-5 text-left transition focus-visible:outline-2 focus-visible:outline-[#2563EB]',
                i === active ? 'border-[#2563EB]/40 bg-white shadow-[0_12px_30px_-18px_rgba(37,99,235,0.45)]' : 'border-transparent hover:bg-[#F5F7FA]',
              )}
            >
              <div className="flex items-center gap-3">
                <span className={cn('flex size-9 items-center justify-center rounded-lg', i === active ? 'bg-[#2563EB] text-white' : 'bg-[#F5F7FA] text-[#64748B]')}>
                  <s.icon className="size-[18px]" />
                </span>
                <span className="font-semibold text-[#172C45]">{s.title}</span>
              </div>
              <p className="mt-2 pl-12 text-sm text-[#64748B]">{s.text}</p>
              {i === active && (
                <ul className="mt-3 space-y-1.5 pl-12">
                  {s.points.map((p) => (
                    <li key={p} className="flex gap-2 text-sm text-[#172C45]"><Check className="mt-0.5 size-4 shrink-0 text-[#16A36A]" />{p}</li>
                  ))}
                </ul>
              )}
            </button>
          ))}
        </div>
        <Panel key={item.id}>{item.mock}</Panel>
      </div>
    </section>
  )
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex items-center justify-center overflow-hidden rounded-2xl border border-[#E5EAF0] bg-[#F5F7FA] p-6 sm:p-12" role="tabpanel">
      <LightBackdrop />
      <div className="fc-swap relative w-full max-w-md">{children}</div>
    </div>
  )
}
