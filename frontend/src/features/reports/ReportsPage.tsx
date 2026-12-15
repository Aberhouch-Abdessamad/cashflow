import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { BarChart3, Download, FileSpreadsheet, FileText, PieChart, Receipt, Scale, Target, TrendingUp, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { chartValue, formatDate, formatMoney } from '@/lib/format'
import { cn, isoDate, startOfYear } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { Button, Card, CardHeader, ErrorState, PageLoader, Select } from '@/components/ui'
import { DateRangeFilter, PageHeader } from '@/components/shared'
import { DonutChart, GroupedBarChart } from '@/components/charts'
import type { Report } from '@/types'

const REPORTS = [
  { key: 'profit-loss', title: 'Profit & Loss', icon: Scale, text: 'Income, expenses and net profit by category' },
  { key: 'income', title: 'Income', icon: TrendingUp, text: 'Revenue by category and customer' },
  { key: 'expenses', title: 'Expenses', icon: Receipt, text: 'Spending by category, supplier and department' },
  { key: 'cash-flow', title: 'Cash Flow', icon: Wallet, text: 'Opening, inflows, outflows and closing balance' },
  { key: 'receivables', title: 'Accounts Receivable', icon: FileText, text: 'Open invoices with aging buckets' },
  { key: 'payables', title: 'Accounts Payable', icon: PieChart, text: 'Approved unpaid expenses by supplier' },
  { key: 'budget-performance', title: 'Budget Performance', icon: Target, text: 'Budget vs actual for the period' },
  { key: 'tax-summary', title: 'Tax Summary', icon: BarChart3, text: 'Tax invoiced, collected and paid' },
]

const PRESETS = [
  { value: 'month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'quarter', label: 'This quarter' },
  { value: 'ytd', label: 'Year to date' },
  { value: 'last_year', label: 'Last year' },
  { value: 'custom', label: 'Custom' },
]

function presetRange(p: string): [string, string] {
  const n = new Date()
  const y = n.getFullYear()
  const m = n.getMonth()
  switch (p) {
    case 'month': return [isoDate(new Date(y, m, 1)), isoDate(n)]
    case 'last_month': return [isoDate(new Date(y, m - 1, 1)), isoDate(new Date(y, m, 0))]
    case 'quarter': return [isoDate(new Date(y, Math.floor(m / 3) * 3, 1)), isoDate(n)]
    case 'last_year': return [isoDate(new Date(y - 1, 0, 1)), isoDate(new Date(y - 1, 11, 31))]
    default: return [isoDate(startOfYear()), isoDate(n)]
  }
}

export default function ReportsPage() {
  const { type } = useParams()
  const navigate = useNavigate()
  const { company, can } = useAuth()
  const toast = useToast()
  const [preset, setPreset] = useState('ytd')
  const [[from, to], setRange] = useState<[string, string]>(presetRange('ytd'))
  const [exporting, setExporting] = useState<string | null>(null)
  const active = REPORTS.find((r) => r.key === type)

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['report', company?.id, type, from, to],
    queryFn: () => api.get<Report>(`/reports/${type}`, { from, to }),
    enabled: !!active,
  })

  const doExport = async (format: 'pdf' | 'xlsx') => {
    setExporting(format)
    try {
      await api.download(`/reports/${type}/export`, { format, from, to }, `${type}.${format}`)
    } catch (e) {
      toast.error(e)
    } finally {
      setExporting(null)
    }
  }

  if (!active) {
    return (
      <>
        <PageHeader title="Reports" description="Financial statements and analysis — export any report to PDF or Excel." />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {REPORTS.map((r) => (
            <button key={r.key} onClick={() => navigate(`/app/reports/${r.key}`)} className="group rounded-xl border border-line bg-surface p-5 text-left shadow-card transition hover:-translate-y-0.5 hover:border-primary-200 hover:shadow-pop">
              <div className="flex size-10 items-center justify-center rounded-lg bg-primary-50 text-primary-600 transition group-hover:bg-primary-600 group-hover:text-white dark:bg-primary-900/30">
                <r.icon className="size-5" />
              </div>
              <p className="mt-4 font-semibold text-ink">{r.title}</p>
              <p className="mt-1 text-sm text-muted">{r.text}</p>
            </button>
          ))}
        </div>
      </>
    )
  }

  const isPointInTime = type === 'receivables' || type === 'payables'

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Reports', to: '/app/reports' }, { label: active.title }]}
        title={active.title}
        description={active.text}
        actions={
          can('reports.export') && (
            <>
              <Button variant="secondary" icon={<FileText className="size-4" />} loading={exporting === 'pdf'} onClick={() => void doExport('pdf')}>PDF</Button>
              <Button variant="secondary" icon={<FileSpreadsheet className="size-4" />} loading={exporting === 'xlsx'} onClick={() => void doExport('xlsx')}>Excel</Button>
            </>
          )
        }
      />
      <Card className="mb-6 flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
        <Select containerClassName="lg:w-56" value={type} onChange={(e) => navigate(`/app/reports/${e.target.value}`)} options={REPORTS.map((r) => ({ value: r.key, label: r.title }))} />
        <Select containerClassName="lg:w-44" value={preset} onChange={(e) => { setPreset(e.target.value); if (e.target.value !== 'custom') setRange(presetRange(e.target.value)) }} options={PRESETS} />
        <DateRangeFilter from={from} to={to} onChange={(a, b) => { setPreset('custom'); setRange([a, b]) }} />
        {isPointInTime && <p className="text-xs text-muted lg:ml-auto">Aging is computed as of the end date.</p>}
      </Card>

      {error ? (
        <Card><ErrorState error={error} onRetry={() => void refetch()} /></Card>
      ) : isLoading || !data ? (
        <PageLoader />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Object.entries(data.summary).map(([label, value]) => (
              <Card key={label} className="p-4">
                <p className="text-xs font-medium text-muted">{label}</p>
                <p className={cn('mt-1 text-xl font-bold tabular', /net|profit/i.test(label) && String(value).startsWith('-') ? 'text-danger-600' : 'text-ink')}>
                  {/%/.test(label) ? `${value}%` : /^-?\d+\.\d{2}$/.test(String(value)) ? formatMoney(value, data.currency) : value}
                </p>
              </Card>
            ))}
          </div>

          {data.comparison && (
            <Card className="p-4 text-sm text-muted">
              Previous period ({formatDate(data.comparison.previous_from)} – {formatDate(data.comparison.previous_to)}): income {formatMoney(data.comparison.income, data.currency)}, expenses {formatMoney(data.comparison.expenses, data.currency)}, net <span className="font-semibold text-ink">{formatMoney(data.comparison.net, data.currency)}</span>
            </Card>
          )}

          {data.monthly && data.monthly.length > 1 && (
            <Card>
              <CardHeader title="Monthly trend" />
              <div className="p-4">
                <GroupedBarChart currency={data.currency} data={data.monthly.map((m) => ({ label: m.label, income: chartValue(m.income), expenses: chartValue(m.expenses) }))} series={[{ key: 'income', name: 'Income', color: '#2563EB' }, { key: 'expenses', name: 'Expenses', color: '#94A3B8' }]} />
              </div>
            </Card>
          )}
          {data.series && (
            <Card>
              <CardHeader title="Inflows vs outflows" />
              <div className="p-4">
                <GroupedBarChart currency={data.currency} data={data.series.map((s) => ({ label: s.label, inflow: chartValue(s.inflow), outflow: chartValue(s.outflow) }))} series={[{ key: 'inflow', name: 'Inflow', color: '#16A36A' }, { key: 'outflow', name: 'Outflow', color: '#DC4C4C' }]} />
              </div>
            </Card>
          )}
          {data.aging && (
            <Card>
              <CardHeader title="Aging" />
              <div className="grid gap-px bg-line sm:grid-cols-5">
                {Object.entries(data.aging).map(([bucket, value]) => (
                  <div key={bucket} className="bg-surface p-4">
                    <p className="text-xs font-medium text-muted">{bucket === 'current' ? 'Current' : `${bucket} days`}</p>
                    <p className={cn('mt-1 text-lg font-bold tabular', bucket !== 'current' && value !== '0.00' ? 'text-danger-600' : 'text-ink')}>{formatMoney(value, data.currency)}</p>
                  </div>
                ))}
              </div>
            </Card>
          )}
          {data.charts && Object.entries(data.charts).some(([, v]) => v.length) && (
            <div className="grid gap-6 lg:grid-cols-2">
              {Object.entries(data.charts).filter(([, v]) => v.length).map(([key, rows]) => (
                <Card key={key}>
                  <CardHeader title={key === 'income' ? 'Income mix' : key === 'expenses' ? 'Expense mix' : 'By category'} />
                  <div className="p-4"><DonutChart currency={data.currency} data={rows.map((r) => ({ name: r.name, value: chartValue(r.total), color: r.color }))} /></div>
                </Card>
              ))}
            </div>
          )}

          {data.tables.map((t) => (
            <Card key={t.title}>
              <CardHeader title={t.title} />
              <div className="scrollbar-thin overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line bg-surface-2/70">
                      {t.columns.map((c, i) => <th key={i} className={cn('px-5 py-2.5 text-xs font-semibold whitespace-nowrap text-muted uppercase', i > 0 ? 'text-right' : 'text-left')}>{c}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {t.rows.length ? t.rows.map((row, ri) => (
                      <tr key={ri}>
                        {row.map((cell, ci) => (
                          <td key={ci} className={cn('px-5 py-2.5 whitespace-nowrap', ci > 0 ? 'text-right tabular text-ink-2' : 'font-medium text-ink')}>
                            {typeof cell === 'string' && /^-?\d+\.\d{2}$/.test(cell) && !/%|rate|utilization/i.test(t.columns[ci] ?? '') ? formatMoney(cell) : String(cell)}
                          </td>
                        ))}
                      </tr>
                    )) : <tr><td colSpan={t.columns.length} className="px-5 py-8 text-center text-muted">No data for this period.</td></tr>}
                  </tbody>
                  {t.footer && t.rows.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 border-navy-800 dark:border-navy-300">
                        {t.footer.map((cell, ci) => <td key={ci} className={cn('px-5 py-3 font-bold text-ink', ci > 0 && 'text-right tabular')}>{typeof cell === 'string' && /^-?\d+\.\d{2}$/.test(cell) && !/%/.test(t.columns[ci] ?? '') ? formatMoney(cell) : String(cell)}</td>)}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </Card>
          ))}
          {data.note && <p className="text-xs text-muted">{data.note}</p>}
          <p className="flex items-center gap-1.5 text-xs text-muted"><Download className="size-3.5" /> Generated {new Date(data.generated_at).toLocaleString()}</p>
        </div>
      )}
    </>
  )
}
