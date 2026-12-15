import { ArrowDownLeft, ArrowUpRight, CheckCircle2, FileSpreadsheet, FileText, Landmark, Lock, Pause, Repeat, ShieldCheck, Smartphone, Wallet } from 'lucide-react'
import { cn } from '@/lib/utils'

/* Small, static product visuals for the public Features page. Illustrative data only. */

const card = 'rounded-2xl bg-white p-5 text-[#172C45] shadow-[0_24px_50px_-28px_rgba(23,44,69,0.35)] ring-1 ring-[#E5EAF0]'

export function AccountsVisual() {
  const rows = [
    { icon: Landmark, name: 'Operating account', sub: 'Bank · •••• 4021', bal: '$184,220.35', tone: 'bg-[#2563EB]/10 text-[#2563EB]' },
    { icon: Landmark, name: 'Savings reserve', sub: 'Bank · •••• 8830', bal: '$60,000.00', tone: 'bg-[#16A36A]/10 text-[#16A36A]' },
    { icon: Smartphone, name: 'Mobile money', sub: 'Wallet', bal: '$7,951.00', tone: 'bg-[#D99A32]/15 text-[#946213]' },
    { icon: Wallet, name: 'Company card', sub: 'Credit card · •••• 1177', bal: '−$3,240.80', tone: 'bg-[#F5F7FA] text-[#64748B]' },
  ]
  return (
    <div className={card} aria-hidden>
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-semibold">Accounts</p>
        <p className="text-xs text-[#64748B]">Total <span className="font-bold text-[#172C45] tabular">$248,930.55</span></p>
      </div>
      <ul className="mt-4 divide-y divide-[#E5EAF0]">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center gap-3 py-2.5">
            <span className={cn('flex size-8 items-center justify-center rounded-lg', r.tone)}><r.icon className="size-4" /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{r.name}</p>
              <p className="text-xs text-[#64748B]">{r.sub}</p>
            </div>
            <span className={cn('text-sm font-bold tabular', r.bal.startsWith('−') && 'text-[#DC4C4C]')}>{r.bal}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-center gap-2 rounded-lg bg-[#16A36A]/10 px-3 py-2 text-xs font-medium text-[#0F8256]">
        <CheckCircle2 className="size-4" /> Reconciled to Nov 30 · difference $0.00
      </div>
    </div>
  )
}

export function TransactionsVisual() {
  const rows = [
    ['Dec 14', 'Payment from Nova Retail', 'Sales', '+$12,840.00', true],
    ['Dec 13', 'AWS hosting', 'Software', '−$1,240.00', false],
    ['Dec 12', 'Office rent', 'Rent', '−$4,200.00', false],
    ['Dec 11', 'Payment from Medina Foods', 'Sales', '+$860.00', true],
  ] as const
  return (
    <div className={cn(card, 'p-0')} aria-hidden>
      <div className="flex items-center justify-between border-b border-[#E5EAF0] px-5 py-3.5">
        <p className="text-sm font-semibold">Transactions</p>
        <div className="flex gap-1 text-[11px] font-semibold">
          <span className="rounded-md bg-[#172C45] px-2 py-1 text-white">All</span>
          <span className="rounded-md px-2 py-1 text-[#64748B]">Income</span>
          <span className="rounded-md px-2 py-1 text-[#64748B]">Expenses</span>
        </div>
      </div>
      <ul className="divide-y divide-[#E5EAF0]">
        {rows.map(([d, desc, cat, amt, inflow]) => (
          <li key={desc} className="flex items-center gap-3 px-5 py-3">
            <span className={cn('flex size-8 items-center justify-center rounded-lg', inflow ? 'bg-[#16A36A]/10 text-[#16A36A]' : 'bg-[#F5F7FA] text-[#64748B]')}>
              {inflow ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{desc}</p>
              <p className="text-xs text-[#64748B]">{d} · {cat}</p>
            </div>
            <span className={cn('text-sm font-bold tabular', inflow ? 'text-[#16A36A]' : 'text-[#172C45]')}>{amt}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function RecurringVisual() {
  const rows = [
    ['Office rent', 'Monthly · next Dec 16', '$4,200.00', true],
    ['Payroll', 'Monthly · next Dec 28', '$38,500.00', true],
    ['Insurance', 'Yearly · next Jan 2', '$3,600.00', true],
    ['Google Workspace', 'Paused', '$216.00', false],
  ] as const
  return (
    <div className={card} aria-hidden>
      <p className="text-sm font-semibold">Scheduled</p>
      <ul className="mt-3 space-y-2">
        {rows.map(([n, s, a, on]) => (
          <li key={n} className="flex items-center gap-3 rounded-lg border border-[#E5EAF0] px-3 py-2.5">
            <span className={cn('flex size-8 items-center justify-center rounded-lg', on ? 'bg-[#2563EB]/10 text-[#2563EB]' : 'bg-[#D99A32]/15 text-[#946213]')}>
              {on ? <Repeat className="size-4" /> : <Pause className="size-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{n}</p>
              <p className="text-xs text-[#64748B]">{s}</p>
            </div>
            <span className="text-sm font-bold tabular">{a}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ReportsVisual() {
  const rows = [
    ['Revenue', '$530,000.00', ''],
    ['Expenses', '$302,400.00', ''],
    ['Net income', '$227,600.00', 'text-[#16A36A]'],
  ]
  return (
    <div className={card} aria-hidden>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs text-[#64748B]">Atlas Digital Studio</p>
          <p className="text-sm font-semibold">Profit and loss · Jan – Dec</p>
        </div>
        <div className="flex gap-1.5">
          <span className="flex items-center gap-1 rounded-md border border-[#E5EAF0] px-2 py-1 text-[11px] font-semibold"><FileText className="size-3" />PDF</span>
          <span className="flex items-center gap-1 rounded-md border border-[#E5EAF0] px-2 py-1 text-[11px] font-semibold"><FileSpreadsheet className="size-3" />Excel</span>
        </div>
      </div>
      <div className="mt-5 flex h-28 items-end gap-2">
        {[42, 48, 55, 52, 60, 58, 66, 63, 70, 74, 72, 80].map((h, i) => (
          <span key={i} className="flex-1 rounded-t bg-[#2563EB]" style={{ height: `${h}%`, opacity: 0.35 + i * 0.055 }} />
        ))}
      </div>
      <dl className="mt-4 divide-y divide-[#E5EAF0] text-sm">
        {rows.map(([k, v, c]) => (
          <div key={k} className="flex justify-between py-2">
            <dt className="text-[#64748B]">{k}</dt>
            <dd className={cn('font-bold tabular', c)}>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function LedgerVisual() {
  const lines = [
    ['1010', 'Operating account', '12,840.00', ''],
    ['4010', 'Consulting revenue', '', '12,840.00'],
  ]
  return (
    <div className={card} aria-hidden>
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Journal entry JE-001283</p>
        <span className="rounded-full bg-[#16A36A]/10 px-2 py-0.5 text-[11px] font-semibold text-[#0F8256]">Posted</span>
      </div>
      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="border-b border-[#E5EAF0] text-xs text-[#64748B]">
            <th className="py-2 text-left font-medium">Account</th>
            <th className="py-2 text-right font-medium">Debit</th>
            <th className="py-2 text-right font-medium">Credit</th>
          </tr>
        </thead>
        <tbody>
          {lines.map(([c, n, d, cr]) => (
            <tr key={c} className="border-b border-[#E5EAF0]">
              <td className={cn('py-2.5', cr && 'pl-5')}><span className="mr-2 text-[#64748B] tabular">{c}</span>{n}</td>
              <td className="py-2.5 text-right font-semibold tabular">{d}</td>
              <td className="py-2.5 text-right font-semibold tabular">{cr}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 flex items-center gap-2 text-xs font-medium text-[#0F8256]">
        <CheckCircle2 className="size-4" /> Debits equal credits · Trial balance balanced
      </div>
    </div>
  )
}

export function SecurityVisual() {
  return (
    <div className={card} aria-hidden>
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-[#2563EB]/10 text-[#2563EB]"><ShieldCheck className="size-5" /></span>
        <div>
          <p className="text-sm font-semibold">Two-step verification</p>
          <p className="text-xs text-[#64748B]">Enter the code from your authenticator app</p>
        </div>
      </div>
      <div className="mt-5 flex justify-between gap-2">
        {['4', '8', '2', '9', '1', '6'].map((d, i) => (
          <span key={i} className="flex h-12 flex-1 items-center justify-center rounded-lg border border-[#E5EAF0] bg-[#F5F7FA] text-lg font-bold tabular">{d}</span>
        ))}
      </div>
      <ul className="mt-5 space-y-2 text-xs text-[#64748B]">
        {['Sara Benali approved EXP-0087 · 11:02', 'Omar Tazi signed in · 2FA · 09:14', 'Role changed: Lina → Accountant · Dec 12'].map((t) => (
          <li key={t} className="flex items-center gap-2"><Lock className="size-3.5 text-[#94A3B8]" />{t}</li>
        ))}
      </ul>
    </div>
  )
}
