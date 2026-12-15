import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { BookOpenCheck, CheckCircle2 } from 'lucide-react'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Button, Card, EmptyState } from '@/components/ui'
import { PageHeader } from '@/components/shared'
import type { LedgerAccountType } from '@/types'

export const TYPE_LABELS: Record<LedgerAccountType, string> = {
  asset: 'Assets',
  liability: 'Liabilities',
  equity: 'Equity',
  revenue: 'Revenue',
  expense: 'Expenses',
}

export const TYPE_ORDER: LedgerAccountType[] = ['asset', 'liability', 'equity', 'revenue', 'expense']

/** Exact decimal helpers for 2-dp money strings (no floating point). */
export function toCents(v: string | null | undefined): bigint {
  const s = (v ?? '').trim()
  if (!s) return 0n
  const neg = s.startsWith('-')
  const [i, f = ''] = s.replace('-', '').split('.')
  const cents = BigInt(i || '0') * 100n + BigInt((f + '00').slice(0, 2))
  return neg ? -cents : cents
}

export function fromCents(c: bigint): string {
  const neg = c < 0n
  const a = neg ? -c : c
  return `${neg ? '-' : ''}${a / 100n}.${String(a % 100n).padStart(2, '0')}`
}

const TABS = [
  { to: '/app/accounting', label: 'Overview', end: true },
  { to: '/app/accounting/accounts', label: 'Chart of accounts' },
  { to: '/app/accounting/journals', label: 'Journal entries' },
  { to: '/app/accounting/statements', label: 'Statements' },
  { to: '/app/accounting/periods', label: 'Periods' },
]

/** Page frame for every accounting screen: header, section tabs, and the setup gate. */
export function AccountingFrame({ title, description, actions, children }: { title: string; description?: string; actions?: ReactNode; children: ReactNode }) {
  const { company } = useAuth()
  return (
    <>
      <PageHeader title={title} description={description} actions={company?.accounting_enabled ? actions : undefined} />
      {company?.accounting_enabled ? (
        <>
          <nav className="scrollbar-thin -mt-2 mb-6 flex gap-1 overflow-x-auto border-b border-line" aria-label="Accounting sections">
            {TABS.map((t) => (
              <NavLink
                key={t.to}
                to={t.to}
                end={t.end}
                className={({ isActive }) =>
                  cn('-mb-px border-b-2 px-3 py-2.5 text-sm font-semibold whitespace-nowrap transition', isActive ? 'border-primary-600 text-primary-600' : 'border-transparent text-muted hover:text-ink')
                }
              >
                {t.label}
              </NavLink>
            ))}
          </nav>
          {children}
        </>
      ) : (
        <SetupCard />
      )}
    </>
  )
}

function SetupCard() {
  const { can, refresh, company } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const enable = useMutation({
    mutationFn: () => api.post<{ accounts: number; journals: number }>('/accounting/enable'),
    onSuccess: async (r) => {
      toast.success(r.message ?? 'Accounting is on.')
      await refresh()
      void qc.invalidateQueries({ queryKey: ['accounting'] })
    },
    onError: (e) => toast.error(e),
  })

  return (
    <Card>
      <EmptyState
        icon={<BookOpenCheck className="size-6" />}
        title="Double-entry accounting is off"
        description="Turn it on to get a chart of accounts, journal entries, period closing, a trial balance, balance sheet and profit and loss. Your existing records are copied into the journal; nothing you already have changes."
        action={
          can('accounting.setup') ? (
            <div className="flex flex-col items-center gap-4">
              <ul className="space-y-1.5 text-left text-sm text-ink-2">
                {[
                  `A chart of accounts is created from your accounts and categories`,
                  `Opening balances and every existing transaction become journal entries`,
                  `Monthly periods follow your fiscal year (starts in month ${company?.fiscal_year_start ?? 1})`,
                  `Entries are recorded on a cash basis, in ${company?.currency ?? 'your base currency'}`,
                ].map((t) => (
                  <li key={t} className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success-600" />{t}</li>
                ))}
              </ul>
              <Button loading={enable.isPending} onClick={() => enable.mutate()}>Turn on accounting</Button>
            </div>
          ) : (
            <p className="text-sm text-muted">Ask an owner or admin to turn it on.</p>
          )
        }
      />
    </Card>
  )
}
