import { useEffect, useState } from 'react'
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, BarChart3, Bell, Check, CheckCircle2, Clock, FileText, LayoutDashboard, Landmark, Receipt, Repeat, Search, Target, Users, Wallet,
} from 'lucide-react'
import { cn } from '@/lib/utils'

/* Illustrative product views for the marketing site. Static example data — not live figures. */

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const h = (e: MediaQueryListEvent) => setReduced(e.matches)
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  }, [])
  return reduced
}

/** Counts up once on mount (integer cents, display only). */
function useCountUp(targetCents: number, ms = 1600) {
  const reduced = useReducedMotion()
  const [v, setV] = useState(reduced ? targetCents : 0)
  useEffect(() => {
    if (reduced) {
      setV(targetCents)
      return
    }
    let raf = 0
    const start = performance.now()
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms)
      const eased = 1 - Math.pow(1 - p, 4)
      setV(Math.round(targetCents * eased))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [targetCents, ms, reduced])
  return v
}

const usd = (cents: number) => {
  const whole = Math.floor(Math.abs(cents) / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${cents < 0 ? '−' : ''}$${whole}.${String(Math.abs(cents) % 100).padStart(2, '0')}`
}

const REVENUE = [42, 48, 45, 56, 61, 58, 67, 72, 70, 81, 86, 94]
const COSTS = [30, 33, 31, 36, 38, 37, 41, 43, 42, 46, 48, 51]

function areaPath(values: number[], w: number, h: number, max = 100) {
  const step = w / (values.length - 1)
  const pts = values.map((v, i) => [i * step, h - (v / max) * h] as const)
  let d = `M ${pts[0][0]} ${pts[0][1]}`
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]
    const [x1, y1] = pts[i]
    const cx = (x0 + x1) / 2
    d += ` C ${cx} ${y0}, ${cx} ${y1}, ${x1} ${y1}`
  }
  return { line: d, area: `${d} L ${w} ${h} L 0 ${h} Z` }
}

/* ------------------------------------------------------------------ Full app screen (hero) */

export function AppScreen({ className }: { className?: string }) {
  const balance = useCountUp(24_893_055)
  const income = useCountUp(6_421_000, 1400)
  const expenses = useCountUp(3_847_520, 1400)
  const reduced = useReducedMotion()
  const rev = areaPath(REVENUE, 560, 150)
  const cost = areaPath(COSTS, 560, 150)

  const nav = [
    [LayoutDashboard, 'Dashboard', true],
    [Landmark, 'Accounts'],
    [ArrowLeftRight, 'Transactions'],
    [FileText, 'Invoices'],
    [Receipt, 'Expenses'],
    [Target, 'Budgets'],
    [Repeat, 'Recurring'],
    [BarChart3, 'Reports'],
  ] as const

  return (
    <div className={cn('overflow-hidden rounded-2xl border border-white/10 bg-[#F5F7FA] shadow-[0_50px_100px_-20px_rgba(0,0,0,0.55)]', className)} aria-hidden>
      {/* window bar */}
      <div className="flex items-center gap-2 border-b border-navy-100 bg-white px-4 py-2.5">
        <span className="size-2.5 rounded-full bg-[#DC4C4C]/70" />
        <span className="size-2.5 rounded-full bg-[#F5B83D]/80" />
        <span className="size-2.5 rounded-full bg-[#16A36A]/70" />
        <div className="mx-auto flex h-6 w-72 items-center justify-center rounded-md bg-[#F5F7FA] text-[11px] text-navy-400">app.flowcash.app/dashboard</div>
      </div>
      <div className="flex">
        {/* sidebar */}
        <div className="hidden w-48 shrink-0 bg-[#172C45] p-3 md:block">
          <div className="mb-4 flex items-center gap-2 px-2 pt-1">
            <span className="flex size-6 items-center justify-center rounded-md bg-[#2563EB]"><Wallet className="size-3.5 text-white" /></span>
            <span className="text-xs font-extrabold text-white">FLOWCASH</span>
          </div>
          <div className="mb-4 rounded-lg bg-white/5 px-2.5 py-2">
            <p className="text-[11px] font-semibold text-white">Atlas Digital Studio</p>
            <p className="text-[10px] text-navy-300">Owner</p>
          </div>
          {nav.map(([Icon, label, active]) => (
            <div key={label} className={cn('mb-0.5 flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[11px] font-medium', active ? 'bg-white/10 text-white' : 'text-navy-300')}>
              <Icon className="size-3.5" />
              {label}
            </div>
          ))}
        </div>
        {/* main */}
        <div className="min-w-0 flex-1 p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="text-[10px] text-navy-400">Monday, March 14</p>
              <p className="text-sm font-bold text-[#172C45]">Good morning, Sara</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="hidden h-7 w-40 items-center gap-1.5 rounded-md border border-navy-100 bg-white px-2 text-[10px] text-navy-300 sm:flex"><Search className="size-3" />Search</div>
              <span className="relative flex size-7 items-center justify-center rounded-md bg-white text-navy-400 ring-1 ring-navy-100"><Bell className="size-3.5" /><span className="absolute top-1 right-1 size-1.5 rounded-full bg-[#DC4C4C]" /></span>
              <span className="flex size-7 items-center justify-center rounded-full bg-[#2563EB] text-[10px] font-bold text-white">SB</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ['Total balance', usd(balance), 'text-[#2563EB] bg-[#2563EB]/10', Wallet, '+12.4%', true],
              ['Income this month', usd(income), 'text-[#16A36A] bg-[#16A36A]/10', ArrowDownLeft, '+8.1%', true],
              ['Expenses this month', usd(expenses), 'text-[#DC4C4C] bg-[#DC4C4C]/10', ArrowUpRight, '−3.2%', true],
              ['Outstanding', '$21,940.00', 'text-[#172C45] bg-navy-100', FileText, '4 overdue', false],
            ].map(([label, value, tone, IconC, delta, good]) => {
              const Icon = IconC as typeof Wallet
              return (
              <div key={label as string} className="rounded-xl bg-white p-3 ring-1 ring-navy-100">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-medium text-navy-400">{label as string}</span>
                  <span className={cn('flex size-6 items-center justify-center rounded-md', tone as string)}><Icon className="size-3.5" /></span>
                </div>
                <p className="mt-1.5 text-sm font-extrabold text-[#172C45] tabular sm:text-base">{value as string}</p>
                <p className={cn('mt-0.5 text-[10px] font-semibold', good ? 'text-[#16A36A]' : 'text-[#DC4C4C]')}>{delta as string}</p>
              </div>
              )
            })}
          </div>
          <div className="mt-3 grid gap-3 lg:grid-cols-[1.6fr_1fr]">
            <div className="rounded-xl bg-white p-4 ring-1 ring-navy-100">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-[#172C45]">Revenue vs expenses</p>
                <div className="flex gap-3 text-[10px] text-navy-400">
                  <span className="flex items-center gap-1"><span className="size-1.5 rounded-full bg-[#2563EB]" />Revenue</span>
                  <span className="flex items-center gap-1"><span className="size-1.5 rounded-full bg-navy-300" />Expenses</span>
                </div>
              </div>
              <svg viewBox="0 0 560 160" className="mt-3 w-full" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="hero-rev" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0" stopColor="#2563EB" stopOpacity="0.28" />
                    <stop offset="1" stopColor="#2563EB" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {[0, 40, 80, 120].map((y) => <line key={y} x1="0" x2="560" y1={y + 10} y2={y + 10} stroke="#EEF1F5" />)}
                <g transform="translate(0,10)">
                  <path d={rev.area} fill="url(#hero-rev)" />
                  <path d={cost.line} fill="none" stroke="#C6D1DE" strokeWidth="2.5" strokeDasharray="0" />
                  <path d={rev.line} fill="none" stroke="#2563EB" strokeWidth="3" strokeLinecap="round" pathLength={1} className={reduced ? '' : 'fc-draw'} />
                </g>
              </svg>
            </div>
            <div className="rounded-xl bg-white p-4 ring-1 ring-navy-100">
              <p className="text-xs font-bold text-[#172C45]">Needs your attention</p>
              {[
                ['EXP-00144', 'Conference tickets', '$1,250.00', 'Pending', 'bg-[#F5B83D]/15 text-[#946213]'],
                ['INV-00139', 'Kenza Hotels', '$4,500.00', 'Overdue', 'bg-[#DC4C4C]/10 text-[#DC4C4C]'],
                ['INV-00145', 'Orion Fintech', '$2,500.00', 'Paid', 'bg-[#16A36A]/10 text-[#16A36A]'],
              ].map(([ref, label, amt, status, tone]) => (
                <div key={ref} className="mt-2.5 flex items-center gap-2 border-t border-navy-50 pt-2.5 first-of-type:border-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-semibold text-[#172C45]">{label}</p>
                    <p className="text-[10px] text-navy-400">{ref}</p>
                  </div>
                  <p className="text-[11px] font-bold text-[#172C45] tabular">{amt}</p>
                  <span className={cn('rounded-full px-1.5 py-0.5 text-[9px] font-bold', tone)}>{status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ Feature vignettes */

export function InvoiceMock() {
  const lines = [
    ['Website redesign', '1', '$4,800.00'],
    ['Project management', '8 h', '$520.00'],
    ['Hosting, 12 months', '1', '$588.00'],
  ]
  return (
    <div className="rounded-2xl bg-white p-6 text-[#172C45] shadow-[0_30px_60px_-25px_rgba(23,44,69,0.35)] ring-1 ring-navy-100">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs text-navy-400">Invoice</p>
          <p className="text-lg font-extrabold">INV-00146</p>
        </div>
        <span className="rounded-full bg-[#F5B83D]/15 px-2.5 py-1 text-xs font-bold text-[#946213]">Partially paid</span>
      </div>
      <p className="mt-4 text-sm font-semibold">Nova Retail Group</p>
      <p className="text-xs text-navy-400">Due April 13</p>
      <div className="mt-5 space-y-2.5 text-sm">
        {lines.map(([d, q, a]) => (
          <div key={d} className="flex justify-between gap-4">
            <span className="text-navy-600">{d} <span className="text-navy-300">× {q}</span></span>
            <span className="font-semibold tabular">{a}</span>
          </div>
        ))}
      </div>
      <div className="mt-5 space-y-1.5 border-t border-dashed border-navy-200 pt-4 text-sm">
        <div className="flex justify-between text-navy-500"><span>Tax 20%</span><span className="tabular">$1,181.60</span></div>
        <div className="flex justify-between font-bold"><span>Total</span><span className="tabular">$7,089.60</span></div>
        <div className="flex justify-between text-[#16A36A]"><span>Paid</span><span className="tabular">−$3,000.00</span></div>
      </div>
      <div className="mt-4 flex items-center justify-between rounded-xl bg-[#2563EB] px-4 py-3 text-white">
        <span className="text-sm font-medium">Balance due</span>
        <span className="text-xl font-extrabold tabular">$4,089.60</span>
      </div>
    </div>
  )
}

export function ApprovalMock() {
  const steps = [
    ['Omar T.', 'Submitted with receipt', 'Mar 12, 09:14', 'bg-[#2563EB]'],
    ['Lina H.', 'Approved', 'Mar 12, 11:02', 'bg-[#16A36A]'],
    ['Youssef A.', 'Paid from Atlas Bank', 'Mar 13, 16:40', 'bg-[#172C45]'],
  ]
  return (
    <div className="rounded-2xl bg-white p-6 text-[#172C45] shadow-[0_30px_60px_-25px_rgba(23,44,69,0.35)] ring-1 ring-navy-100">
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-[#2563EB]/10 text-[#2563EB]"><Receipt className="size-5" /></span>
        <div className="flex-1">
          <p className="font-bold">Client dinner, Acme</p>
          <p className="text-xs text-navy-400">EXP-00142 · Marketing</p>
        </div>
        <p className="text-lg font-extrabold tabular">$184.50</p>
      </div>
      <ol className="relative mt-6 space-y-5 pl-1">
        <span className="absolute top-2 bottom-2 left-[15px] w-px bg-navy-100" aria-hidden />
        {steps.map(([who, what, when, tone]) => (
          <li key={who} className="relative flex items-center gap-3">
            <span className={cn('relative z-10 flex size-7 items-center justify-center rounded-full text-white ring-4 ring-white', tone)}><Check className="size-3.5" /></span>
            <div className="flex-1">
              <p className="text-sm font-semibold">{what}</p>
              <p className="text-xs text-navy-400">{who}, {when}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-6 flex items-center gap-2 rounded-xl bg-[#16A36A]/10 px-3 py-2.5 text-sm font-semibold text-[#16A36A]">
        <CheckCircle2 className="size-4" /> Posted to the ledger. Budget updated.
      </div>
    </div>
  )
}

export function BudgetMock() {
  const rows = [
    ['Marketing', 72, '$1,440 of $2,000', '#2563EB'],
    ['Software & hosting', 94, '$564 of $600', '#D99A32'],
    ['Travel', 108, '$1,080 of $1,000', '#DC4C4C'],
    ['Office & utilities', 41, '$205 of $500', '#16A36A'],
  ] as const
  return (
    <div className="rounded-2xl bg-white p-6 text-[#172C45] shadow-[0_30px_60px_-25px_rgba(23,44,69,0.35)] ring-1 ring-navy-100">
      <div className="flex items-center justify-between">
        <p className="font-bold">March budgets</p>
        <span className="text-xs text-navy-400">Day 14 of 31</span>
      </div>
      <div className="mt-5 space-y-4">
        {rows.map(([name, pct, text, color]) => (
          <div key={name}>
            <div className="flex justify-between text-sm">
              <span className="font-medium">{name}</span>
              <span className={cn('font-bold tabular', pct >= 100 && 'text-[#DC4C4C]')}>{pct}%</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#F5F7FA]">
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, backgroundColor: color }} />
            </div>
            <p className="mt-1 text-xs text-navy-400">{text}</p>
          </div>
        ))}
      </div>
      <div className="mt-5 flex items-start gap-2 rounded-xl bg-[#DC4C4C]/10 px-3 py-2.5 text-sm text-[#DC4C4C]">
        <Bell className="mt-0.5 size-4 shrink-0" />
        <span><span className="font-semibold">Travel exceeded.</span> Lina and Youssef were notified.</span>
      </div>
    </div>
  )
}

export function ForecastMock() {
  const actual = [62, 58, 64, 70]
  const fc = [70, 66, 52, 60, 72]
  const w = 460
  const h = 150
  const all = [...actual, ...fc.slice(1)]
  const step = w / (all.length - 1)
  const y = (v: number) => h - (v / 90) * h
  const actualPath = actual.map((v, i) => `${i ? 'L' : 'M'} ${i * step} ${y(v)}`).join(' ')
  const fcPath = fc.map((v, i) => `${i ? 'L' : 'M'} ${(actual.length - 1 + i) * step} ${y(v)}`).join(' ')
  return (
    <div className="rounded-2xl bg-white p-6 text-[#172C45] shadow-[0_30px_60px_-25px_rgba(23,44,69,0.35)] ring-1 ring-navy-100">
      <div className="flex items-start justify-between">
        <div>
          <p className="font-bold">Cash position</p>
          <p className="text-xs text-navy-400">Actual, then 5-month forecast</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-navy-400">Lowest projected</p>
          <p className="font-extrabold text-[#D99A32] tabular">$41,200 in June</p>
        </div>
      </div>
      <svg viewBox={`0 -10 ${w} ${h + 30}`} className="mt-4 w-full">
        <rect x={(actual.length - 1) * step} y="-10" width={w - (actual.length - 1) * step} height={h + 20} fill="#2563EB" opacity="0.04" />
        <path d={actualPath} fill="none" stroke="#172C45" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path d={fcPath} fill="none" stroke="#2563EB" strokeWidth="3" strokeDasharray="7 6" strokeLinecap="round" strokeLinejoin="round" />
        {all.map((v, i) => <circle key={i} cx={i * step} cy={y(v)} r={i === actual.length - 1 ? 5 : 3} fill={i < actual.length ? '#172C45' : '#2563EB'} />)}
        {['Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul'].map((m, i) => (
          <text key={m} x={i * step} y={h + 16} textAnchor={i === 0 ? 'start' : i === 7 ? 'end' : 'middle'} fontSize="11" fill="#94A6BC">{m}</text>
        ))}
      </svg>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
        {[['Receivables', '+$38.4k', 'text-[#16A36A]'], ['Bills due', '−$12.9k', 'text-[#DC4C4C]'], ['Recurring', '−$21.6k', 'text-[#172C45]']].map(([l, v, c]) => (
          <div key={l} className="rounded-lg bg-[#F5F7FA] py-2">
            <p className="text-navy-400">{l}</p>
            <p className={cn('mt-0.5 font-bold tabular', c)}>{v}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ Floating cards */

const cardShadow = 'shadow-[0_40px_80px_-30px_rgba(0,0,0,0.6)]'

export function BalanceCard({ className }: { className?: string }) {
  return (
    <div className={cn('rounded-2xl bg-white p-5', cardShadow, className)}>
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-navy-400">Total balance</p>
        <span className="rounded-full bg-[#16A36A]/10 px-2 py-0.5 text-[10px] font-bold text-[#16A36A]">+12.4%</span>
      </div>
      <p className="mt-1 text-2xl font-extrabold tracking-tight text-[#172C45] tabular">$248,930.55</p>
      <svg viewBox="0 0 300 60" className="mt-3 w-full">
        <defs>
          <linearGradient id="float-g" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#2563EB" stopOpacity="0.25" />
            <stop offset="1" stopColor="#2563EB" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M0 48 C40 44 60 28 100 32 S160 46 200 22 S260 12 300 6 L300 60 L0 60Z" fill="url(#float-g)" />
        <path d="M0 48 C40 44 60 28 100 32 S160 46 200 22 S260 12 300 6" stroke="#2563EB" strokeWidth="2.5" fill="none" />
      </svg>
    </div>
  )
}

export function PaymentCard({ className }: { className?: string }) {
  return (
    <div className={cn('rounded-2xl bg-white p-4', cardShadow, className)}>
      <div className="flex items-center gap-3">
        <span className="flex size-9 items-center justify-center rounded-xl bg-[#16A36A]/10 text-[#16A36A]"><CheckCircle2 className="size-5" /></span>
        <div className="min-w-0">
          <p className="text-sm font-bold text-[#172C45]">Payment received</p>
          <p className="truncate text-xs text-navy-400">Nova Retail paid INV-00142</p>
        </div>
      </div>
      <p className="mt-3 text-xl font-extrabold text-[#16A36A] tabular">+$12,840.00</p>
    </div>
  )
}

export function ApprovalCard({ className }: { className?: string }) {
  return (
    <div className={cn('rounded-2xl bg-white p-4', cardShadow, className)}>
      <div className="flex items-center gap-3">
        <span className="flex size-9 items-center justify-center rounded-xl bg-[#D99A32]/15 text-[#946213]"><Clock className="size-5" /></span>
        <div className="flex-1">
          <p className="text-sm font-bold text-[#172C45]">Awaiting your approval</p>
          <p className="text-xs text-navy-400">3 expenses, $1,642.30</p>
        </div>
      </div>
      <div className="mt-3 flex -space-x-2">
        {['OT', 'LH', 'YA'].map((i, k) => (
          <span key={i} className={cn('flex size-7 items-center justify-center rounded-full text-[10px] font-bold text-white ring-2 ring-white', ['bg-[#2563EB]', 'bg-[#16A36A]', 'bg-[#172C45]'][k])}>{i}</span>
        ))}
        <Users className="ml-3 size-4 self-center text-navy-300" />
      </div>
    </div>
  )
}
