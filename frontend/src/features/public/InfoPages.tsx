import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  ArrowRight, BarChart3, Bell, BookOpenCheck, Briefcase, Building2, Check, CheckCircle2, Clock, Download, FileText, Gauge, Landmark, Layers, Lock, Mail, MessageSquare, Receipt,
  Repeat, Scale, ShieldCheck, Store, Target, Users, Wallet,
} from 'lucide-react'
import { Button, ButtonLink, Input, Textarea } from '@/components/ui'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { cn } from '@/lib/utils'
import { useToast } from '@/context/ToastContext'
import { faqs } from '@/content/site'
import { CtaBand, Eyebrow, FaqList, LightBackdrop, PageHero, Section } from './Shared'
import { ApprovalMock, BudgetMock, ForecastMock, InvoiceMock } from './Mockups'
import { AccountsVisual, LedgerVisual, RecurringVisual, ReportsVisual, SecurityVisual, TransactionsVisual } from './FeatureVisuals'

const MODULES = [
  { id: 'accounts', group: 'Money', icon: Landmark, title: 'Accounts', lead: 'Every account in one view', text: 'Cash, bank, card and mobile-money accounts with live balances. Transfers move money between them in one step, and statements reconcile line by line.', points: ['Live balances per account', 'Transfers in one step', 'CSV statement import', 'Reconciliation with matching'], visual: <AccountsVisual /> },
  { id: 'transactions', group: 'Money', icon: Wallet, title: 'Transactions', lead: 'A clean record of every movement', text: 'Income and expenses with categories, departments, customers, suppliers and receipts. Nothing is edited after posting; mistakes are reversed with a reason.', points: ['Search and filters', 'Receipts attached', 'Reversals with reasons', 'Income and expense tabs'], visual: <TransactionsVisual /> },
  { id: 'invoices', group: 'Sales', icon: FileText, title: 'Invoicing', lead: 'Get paid without chasing', text: 'Professional invoices with taxes and discounts calculated for you, sent as PDF. Record full or partial payments and see what is overdue.', points: ['Sequential numbering', 'Partial payments', 'Overpayments blocked', 'Overdue tracking'], visual: <InvoiceMock /> },
  { id: 'expenses', group: 'Spending', icon: Receipt, title: 'Expense approvals', lead: 'Every expense approved before it is paid', text: 'Staff submit with a receipt, a manager approves or rejects with a reason, and finance pays from the right account. Every decision is recorded.', points: ['Receipt uploads', 'Rejection reasons', 'Separation of duties', 'Never paid twice'], visual: <ApprovalMock /> },
  { id: 'budgets', group: 'Spending', icon: Target, title: 'Budgets', lead: 'Know before you overspend', text: 'Monthly or yearly budgets by category or department, tracked against real spending with alerts at the threshold you choose.', points: ['Threshold alerts', 'By category or department', 'Spending projections', 'Budget vs actual report'], visual: <BudgetMock /> },
  { id: 'recurring', group: 'Spending', icon: Repeat, title: 'Recurring', lead: 'Rent and payroll on autopilot', text: 'Daily to yearly schedules that post on their own, with a full history of each run and the option to pause at any time.', points: ['Pause and resume', 'Run history', 'Automatic retries', 'Posts once per date'], visual: <RecurringVisual /> },
  { id: 'cashflow', group: 'Insight', icon: Gauge, title: 'Cash flow', lead: 'See next quarter’s cash today', text: 'Inflows and outflows by day, week or month, plus a forecast built from open invoices, approved bills and recurring payments.', points: ['Actual and projected', 'Forecast from commitments', 'Low-balance warning', 'Monthly trends'], visual: <ForecastMock /> },
  { id: 'reports', group: 'Insight', icon: BarChart3, title: 'Reports', lead: 'Answers your accountant will accept', text: 'Profit and loss, income, expenses, cash flow, receivables, payables, budgets and tax, for any period, exported to PDF or Excel.', points: ['PDF and Excel', 'Period comparison', 'Aging buckets', 'Category breakdowns'], visual: <ReportsVisual /> },
  { id: 'accounting', group: 'Insight', icon: BookOpenCheck, title: 'Accounting', lead: 'Double-entry books, kept for you', text: 'Turn on accounting and every transaction becomes a balanced journal entry. Close months, post manual entries, and get a trial balance, balance sheet and P&L.', points: ['Chart of accounts', 'Manual journal entries', 'Period closing', 'Trial balance and balance sheet'], visual: <LedgerVisual /> },
  { id: 'security', group: 'Control', icon: ShieldCheck, title: 'Security and roles', lead: 'The right access for every person', text: 'Six roles per company, two-factor sign-in, and an audit log of every approval, sign-in and financial change.', points: ['Six roles', 'Two-factor sign-in', 'Audit log', 'Separate books per company'], visual: <SecurityVisual /> },
]

export function FeaturesPage() {
  return (
    <>
      <div className="relative overflow-hidden border-b border-[#E5EAF0] bg-white">
        <LightBackdrop />
        <div className="relative mx-auto max-w-7xl px-5 pt-16 pb-14 text-center sm:px-8 lg:pt-24">
          <Eyebrow>Features</Eyebrow>
          <h1 className="mx-auto mt-3 max-w-3xl text-4xl leading-[1.08] font-bold tracking-[-0.03em] text-[#172C45] sm:text-[3.25rem]">Everything your finance team does, in one place</h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-[#64748B]">Ten modules that share the same records, so the numbers agree on every screen and in every report.</p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <ButtonLink to="/register" size="lg" iconRight={<ArrowRight className="size-4" />}>Get started</ButtonLink>
            <ButtonLink to="/pricing" size="lg" variant="secondary">See pricing</ButtonLink>
          </div>
        </div>
      </div>

      {/* Sticky module navigation */}
      <nav className="sticky top-16 z-30 border-b border-[#E5EAF0] bg-white/90 backdrop-blur" aria-label="Modules">
        <div className="scrollbar-thin mx-auto flex max-w-7xl gap-1 overflow-x-auto px-5 py-2 sm:px-8">
          {MODULES.map((m) => (
            <a key={m.id} href={`#${m.id}`} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap text-[#475569] transition hover:bg-[#F5F7FA] hover:text-[#172C45]">
              <m.icon className="size-4 text-[#2563EB]" />
              {m.title}
            </a>
          ))}
        </div>
      </nav>

      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        {MODULES.map((m, i) => (
          <section key={m.id} id={m.id} className="grid scroll-mt-32 items-center gap-10 border-b border-[#E5EAF0] py-16 last:border-0 lg:grid-cols-2 lg:gap-20 lg:py-20">
            <div className={i % 2 ? 'lg:order-2' : undefined}>
              <p className="inline-flex items-center gap-2 text-sm font-semibold text-[#2563EB]">
                <m.icon className="size-4" /> {m.title}
              </p>
              <h2 className="mt-3 text-3xl leading-[1.15] font-bold tracking-[-0.025em] text-[#172C45] sm:text-[2.25rem]">{m.lead}</h2>
              <p className="mt-4 text-lg leading-relaxed text-[#64748B]">{m.text}</p>
              <ul className="mt-7 grid gap-3 sm:grid-cols-2">
                {m.points.map((p) => (
                  <li key={p} className="flex items-center gap-2.5 text-[#172C45]">
                    <Check className="size-4 shrink-0 text-[#16A36A]" />
                    {p}
                  </li>
                ))}
              </ul>
            </div>
            <div className="relative overflow-hidden rounded-2xl border border-[#E5EAF0] bg-[#F5F7FA] p-6 sm:p-12">
              <LightBackdrop />
              <div className="relative mx-auto max-w-md">{m.visual}</div>
            </div>
          </section>
        ))}
      </div>

      <section className="border-y border-[#E5EAF0] bg-[#F5F7FA]">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
          <div className="max-w-2xl">
            <Eyebrow>On every plan</Eyebrow>
            <h2 className="mt-3 text-3xl leading-[1.15] font-bold tracking-[-0.025em] text-[#172C45] sm:text-4xl">Built in, not bolted on</h2>
          </div>
          <div className="mt-10 grid gap-px overflow-hidden rounded-xl border border-[#E5EAF0] bg-[#E5EAF0] sm:grid-cols-2 lg:grid-cols-4">
            {[
              [Building2, 'Several companies', 'One sign-in, separate books for each business.'],
              [Users, 'Six roles', 'Owner, admin, accountant, manager, employee, viewer.'],
              [Bell, 'Notifications', 'In-app and email; each person chooses.'],
              [Lock, 'Audit log', 'Every sign-in, approval and financial change.'],
              [ShieldCheck, 'Private files', 'Receipts open only for authorised people.'],
              [Download, 'Exports', 'Every report as PDF or Excel.'],
              [Layers, 'Departments', 'Spending and budgets team by team.'],
              [Scale, 'Exact figures', 'Decimals from entry to report, never rounded away.'],
            ].map(([Icon, t, d]) => {
              const I = Icon as typeof Lock
              return (
                <div key={t as string} className="bg-white p-6">
                  <I className="size-5 text-[#2563EB]" />
                  <p className="mt-4 font-semibold text-[#172C45]">{t as string}</p>
                  <p className="mt-1 text-sm text-[#64748B]">{d as string}</p>
                </div>
              )
            })}
          </div>
        </div>
      </section>
      <div className="pt-20" />
      <CtaBand />
    </>
  )
}

export function AboutPage() {
  return (
    <>
      <div className="relative overflow-hidden border-b border-[#E5EAF0] bg-white">
        <LightBackdrop />
        <div className="relative mx-auto max-w-7xl px-5 pt-16 pb-16 sm:px-8 lg:pt-24 lg:pb-20">
          <Eyebrow>About FLOWCASH</Eyebrow>
          <h1 className="mt-3 max-w-4xl text-4xl leading-[1.08] font-bold tracking-[-0.03em] text-[#172C45] sm:text-[3.5rem]">We help growing businesses keep books they can trust.</h1>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-[#64748B] sm:text-xl">Large companies have controllers, approval chains and audit trails. FLOWCASH gives smaller teams the same control, without the overhead.</p>
        </div>
      </div>

      {/* The problem, in one picture */}
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-20 sm:px-8 lg:grid-cols-2 lg:gap-20 lg:py-24">
        <div>
          <Eyebrow>Why we built it</Eyebrow>
          <h2 className="mt-3 text-3xl leading-[1.15] font-bold tracking-[-0.025em] text-[#172C45] sm:text-4xl">One ledger instead of five tools</h2>
          <div className="mt-6 space-y-4 text-lg leading-relaxed text-[#64748B]">
            <p>Most businesses run their finances across a bank portal, an invoicing tool, a folder of receipts and a spreadsheet only one person understands. Every month someone spends days making them agree.</p>
            <p>FLOWCASH starts from the other end. A payment lands in an account, an approved expense becomes an entry, and budgets, forecasts and reports read from the same records.</p>
          </div>
        </div>
        <div className="grid items-center gap-4 sm:grid-cols-[1fr_auto_1fr]" aria-hidden>
          <ul className="space-y-2">
            {['Bank portal', 'Invoicing tool', 'Receipts folder', 'Approval emails', 'Spreadsheet'].map((t) => (
              <li key={t} className="rounded-lg border border-dashed border-[#CBD5E1] bg-white px-4 py-2.5 text-sm text-[#64748B] line-through decoration-[#DC4C4C]/60">{t}</li>
            ))}
          </ul>
          <ArrowRight className="mx-auto size-6 rotate-90 text-[#2563EB] sm:rotate-0" />
          <div className="rounded-xl border-2 border-[#2563EB] bg-white p-5 shadow-[0_24px_50px_-28px_rgba(37,99,235,0.6)]">
            <span className="flex size-9 items-center justify-center rounded-lg bg-[#2563EB] text-white"><Wallet className="size-5" /></span>
            <p className="mt-3 font-semibold text-[#172C45]">FLOWCASH</p>
            <p className="mt-1 text-sm text-[#64748B]">Accounts, invoices, expenses, budgets and reports on one ledger.</p>
          </div>
        </div>
      </section>

      {/* Principles */}
      <section className="border-y border-[#E5EAF0] bg-[#F5F7FA]">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
          <div className="max-w-2xl">
            <Eyebrow>Our principles</Eyebrow>
            <h2 className="mt-3 text-3xl leading-[1.15] font-bold tracking-[-0.025em] text-[#172C45] sm:text-4xl">Three rules we never bend</h2>
          </div>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              [Scale, 'Amounts are exact', 'Money is never a floating-point number. Every balance can be rebuilt from its entries and is checked against the ledger every day.'],
              [Clock, 'Records stay put', 'Posted entries are never edited or deleted. Corrections are reversals, with a reason and a name attached.'],
              [ShieldCheck, 'Access is earned', 'People see what their role allows in each company, and nothing from any other company.'],
            ].map(([Icon, t, d]) => {
              const I = Icon as typeof Lock
              return (
                <div key={t as string} className="rounded-xl border border-[#E5EAF0] bg-white p-7">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-[#16A36A]/10 text-[#16A36A]"><I className="size-5" /></span>
                  <p className="mt-5 text-lg font-semibold text-[#172C45]">{t as string}</p>
                  <p className="mt-2 leading-relaxed text-[#64748B]">{d as string}</p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Who it's for */}
      <Section kicker="Who it’s for" title="Made for growing businesses">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            [Briefcase, 'Agencies and studios', 'Invoice clients, track project costs and see profit by month.'],
            [Store, 'Retail and hospitality', 'Several accounts and locations, daily cash and supplier bills.'],
            [Building2, 'Groups of companies', 'Separate books for each business under one sign-in.'],
            [Users, 'Growing finance teams', 'Approvals, budgets and a clean audit trail as the team grows.'],
          ].map(([Icon, t, d]) => {
            const I = Icon as typeof Lock
            return (
              <div key={t as string}>
                <I className="size-6 text-[#2563EB]" />
                <p className="mt-4 font-semibold text-[#172C45]">{t as string}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-[#64748B]">{d as string}</p>
              </div>
            )
          })}
        </div>
      </Section>

      <CtaBand />
    </>
  )
}

export function FaqPage() {
  return (
    <>
      <PageHero kicker="FAQ" title="Frequently asked questions" description="How FLOWCASH works, how billing works and how your data is protected." />
      <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8">
        <FaqList items={faqs} />
        <div className="mt-12 flex flex-col items-center gap-3 rounded-xl border border-[#E5EAF0] bg-[#F5F7FA] p-8 text-center">
          <MessageSquare className="size-7 text-[#2563EB]" />
          <p className="text-lg font-semibold text-[#172C45]">Still have a question?</p>
          <p className="text-[#64748B]">Our team replies within one business day.</p>
          <Link to="/contact" className="font-semibold text-[#2563EB] hover:underline">Contact us</Link>
        </div>
      </div>
      <CtaBand />
    </>
  )
}

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name'),
  email: z.string().trim().email('Enter a valid email'),
  company: z.string().optional(),
  subject: z.string().optional(),
  message: z.string().trim().min(10, 'Please write at least 10 characters').max(5000),
  website: z.string().max(0).optional(), // honeypot
})

const TOPICS = ['Sales', 'Support', 'Billing', 'Security', 'Partnership'] as const

export function ContactPage() {
  const toast = useToast()
  const [sent, setSent] = useState<string | null>(null)
  const [topic, setTopic] = useState<(typeof TOPICS)[number]>('Sales')
  const { register, handleSubmit, setError, reset, formState } = useForm<z.infer<typeof contactSchema>>({ resolver: zodResolver(contactSchema) })

  const onSubmit = handleSubmit(async (v) => {
    try {
      const r = await api.post('/contact', { ...v, subject: v.subject ? `${topic}: ${v.subject}` : topic })
      setSent(r.message ?? 'Thanks. We’ll reply within one business day.')
      reset()
    } catch (e) {
      if (!applyApiErrors(e, setError)) toast.error(e)
    }
  })

  return (
    <div className="relative overflow-hidden bg-white">
      <LightBackdrop />
      <section className="relative mx-auto grid max-w-7xl gap-12 px-5 pt-16 pb-20 sm:px-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-20 lg:pt-24">
        <div>
          <Eyebrow>Contact</Eyebrow>
          <h1 className="mt-3 text-4xl leading-[1.08] font-bold tracking-[-0.03em] text-[#172C45] sm:text-5xl">Talk to the FLOWCASH team</h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-[#64748B]">Questions about plans, moving your books over, or security? Send a message and we’ll reply within one business day.</p>

          <ul className="mt-10 space-y-6">
            {[
              [Mail, 'Sales and general questions', 'hello@flowcash.app', 'mailto:hello@flowcash.app'],
              [ShieldCheck, 'Security and privacy', 'security@flowcash.app', 'mailto:security@flowcash.app'],
              [MessageSquare, 'Already a customer?', 'Sign in and open a request from Help & support for the fastest answer.', '/login'],
            ].map(([Icon, t, d, href]) => {
              const I = Icon as typeof Lock
              return (
                <li key={t as string} className="flex gap-4">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-[#E5EAF0] bg-white text-[#2563EB]"><I className="size-5" /></span>
                  <div>
                    <p className="font-semibold text-[#172C45]">{t as string}</p>
                    {(href as string).startsWith('mailto:') ? (
                      <a href={href as string} className="text-sm font-medium text-[#2563EB] hover:underline">{d as string}</a>
                    ) : (
                      <p className="text-sm text-[#64748B]">{d as string} <Link to={href as string} className="font-medium text-[#2563EB] hover:underline">Sign in</Link></p>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>

          <div className="mt-10 rounded-xl border border-[#E5EAF0] bg-[#F5F7FA] p-5">
            <p className="text-sm font-semibold text-[#172C45]">Looking for a quick answer?</p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {faqs.slice(0, 3).map((f) => (
                <li key={f.q}><Link to="/faq" className="text-[#2563EB] hover:underline">{f.q}</Link></li>
              ))}
            </ul>
          </div>
        </div>

        <div className="rounded-xl border border-[#E5EAF0] bg-white p-6 shadow-[0_24px_60px_-30px_rgba(23,44,69,0.3)] sm:p-8 lg:self-start">
          {sent ? (
            <div className="flex flex-col items-center py-14 text-center">
              <span className="flex size-14 items-center justify-center rounded-full bg-[#16A36A]/10"><CheckCircle2 className="size-7 text-[#16A36A]" /></span>
              <p className="mt-5 text-2xl font-bold text-[#172C45]">Message sent</p>
              <p className="mt-2 max-w-sm text-[#64748B]">{sent}</p>
              <Button variant="secondary" className="mt-8" onClick={() => setSent(null)}>Send another message</Button>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-5" noValidate>
              <div>
                <p className="text-sm font-medium text-[#344765]">What can we help with?</p>
                <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Topic">
                  {TOPICS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={topic === t}
                      onClick={() => setTopic(t)}
                      className={cn('rounded-lg border px-3 py-1.5 text-sm font-medium transition', topic === t ? 'border-[#2563EB] bg-[#2563EB]/10 text-[#2563EB]' : 'border-[#E5EAF0] text-[#475569] hover:border-[#CBD5E1]')}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <Input label="Name" required autoComplete="name" error={formState.errors.name?.message} {...register('name')} />
                <Input label="Work email" type="email" required autoComplete="email" error={formState.errors.email?.message} {...register('email')} />
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <Input label="Company" autoComplete="organization" {...register('company')} />
                <Input label="Subject" {...register('subject')} />
              </div>
              <Textarea label="Message" rows={6} required error={formState.errors.message?.message} {...register('message')} />
              <input type="text" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden {...register('website')} />
              <Button type="submit" size="lg" className="w-full" loading={formState.isSubmitting}>Send message</Button>
            </form>
          )}
        </div>
      </section>
    </div>
  )
}
