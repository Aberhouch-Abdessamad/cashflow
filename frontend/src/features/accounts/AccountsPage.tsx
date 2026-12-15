import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeftRight, Banknote, CreditCard, Landmark, Plus, Smartphone, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDate, formatMoney } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { Badge, Button, Card, EmptyState, ErrorState, SegmentedControl, Skeleton } from '@/components/ui'
import { Amount, PageHeader } from '@/components/shared'
import type { FinancialAccount } from '@/types'
import { AccountFormModal } from './AccountFormModal'
import { TransferModal } from '@/features/transactions/TransferModal'

export const ACCOUNT_ICONS = { cash: Banknote, bank: Landmark, mobile_money: Smartphone, credit_card: CreditCard, other: Wallet }

export default function AccountsPage() {
  const { company, can } = useAuth()
  const [filter, setFilter] = useState<'active' | 'all'>('active')
  const [creating, setCreating] = useState(false)
  const [transfer, setTransfer] = useState(false)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['accounts', company?.id, 'page'],
    queryFn: () => api.list<FinancialAccount, { totals_by_currency: Record<string, string> }>('/accounts'),
  })

  const accounts = (data?.data ?? []).filter((a) => filter === 'all' || a.is_active)
  const totals = data?.meta.totals_by_currency ?? {}

  return (
    <>
      <PageHeader
        title="Accounts"
        description="Cash, bank, card and mobile-money balances in real time."
        actions={
          <>
            {can('transfers.create') && (
              <Button variant="secondary" icon={<ArrowLeftRight className="size-4" />} onClick={() => setTransfer(true)}>
                Transfer
              </Button>
            )}
            {can('accounts.manage') && (
              <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>
                New account
              </Button>
            )}
          </>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Object.entries(totals).map(([cur, total]) => (
          <Card key={cur} className="bg-gradient-to-br from-navy-800 to-navy-900 p-5 text-white dark:from-navy-900 dark:to-navy-950">
            <p className="text-sm text-navy-300">Total balance · {cur}</p>
            <p className="mt-1 text-3xl font-bold tracking-tight tabular">{formatMoney(total, cur)}</p>
            <p className="mt-2 text-xs text-navy-300">{data?.data.filter((a) => a.is_active && a.currency === cur).length} active accounts</p>
          </Card>
        ))}
      </div>

      <div className="mb-4 flex items-center justify-between">
        <SegmentedControl value={filter} onChange={setFilter} options={[{ value: 'active', label: 'Active' }, { value: 'all', label: 'All accounts' }]} />
      </div>

      {error ? (
        <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>
      ) : isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-44 rounded-xl" />)}</div>
      ) : accounts.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Landmark className="size-6" />}
            title="No accounts yet"
            description="Add your bank accounts, cash boxes and cards to start tracking balances."
            action={can('accounts.manage') ? <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>Add account</Button> : undefined}
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {accounts.map((a) => {
            const Icon = ACCOUNT_ICONS[a.type] ?? Wallet
            return (
              <Link key={a.id} to={`/app/accounts/${a.id}`} className={cn('group relative overflow-hidden rounded-xl border border-line bg-surface p-5 shadow-card transition hover:-translate-y-0.5 hover:shadow-pop', !a.is_active && 'opacity-60')}>
                <span className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: a.color ?? '#2563EB' }} />
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex size-10 items-center justify-center rounded-lg" style={{ backgroundColor: `${a.color ?? '#2563EB'}1A`, color: a.color ?? '#2563EB' }}>
                      <Icon className="size-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{a.name}</p>
                      <p className="text-xs text-muted">{a.bank_name ?? a.type.replace('_', ' ')} {a.account_number_masked && `· ${a.account_number_masked}`}</p>
                    </div>
                  </div>
                  {!a.is_active ? <Badge>Inactive</Badge> : <Badge tone="neutral">{a.currency}</Badge>}
                </div>
                <p className="mt-6 text-xs font-medium text-muted">Current balance</p>
                <p className="text-2xl font-bold tracking-tight text-ink"><Amount value={a.current_balance} currency={a.currency} colored={a.current_balance.startsWith('-')} /></p>
                <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-xs text-muted">
                  <span>{a.transactions_count ?? 0} transactions</span>
                  <span>{a.last_reconciled_at ? `Reconciled ${formatDate(a.last_reconciled_at)}` : 'Not reconciled'}</span>
                </div>
              </Link>
            )
          })}
        </div>
      )}

      <AccountFormModal open={creating} onClose={() => setCreating(false)} />
      <TransferModal open={transfer} onClose={() => setTransfer(false)} />
    </>
  )
}
