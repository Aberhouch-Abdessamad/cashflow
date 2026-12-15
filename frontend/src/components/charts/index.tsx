import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useTheme } from '@/context/ThemeContext'
import { formatMoney } from '@/lib/format'

/** Brand-derived categorical palette: blue first, then calm neighbours. Red/green stay for meaning. */
export const PALETTE = ['#2563EB', '#60A5FA', '#16A36A', '#D99A32', '#5B7BA6', '#93C5FD', '#0F8256', '#B9C6D6', '#DC4C4C']

function useChartTheme() {
  const { resolved } = useTheme()
  const dark = resolved === 'dark'
  return {
    grid: dark ? '#23354e' : '#EEF2F6',
    axis: dark ? '#8a9bb3' : '#64748B',
    tooltipBg: dark ? '#172840' : '#ffffff',
    tooltipBorder: dark ? '#23354e' : '#E5EAF0',
    text: dark ? '#eaf0f7' : '#172C45',
  }
}

const compactNum = (v: number) => {
  const abs = Math.abs(v)
  if (abs >= 1e9) return `${(v / 1e9).toFixed(1)}B`
  if (abs >= 1e6) return `${(v / 1e6).toFixed(1)}M`
  if (abs >= 1e3) return `${(v / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}K`
  return String(Math.round(v))
}

interface TooltipEntry {
  name?: string | number
  value?: number | string
  color?: string
  dataKey?: string | number
}

function ChartTooltip({ active, payload, label, currency }: { active?: boolean; payload?: TooltipEntry[]; label?: string | number; currency?: string }) {
  const t = useChartTheme()
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border px-3 py-2 text-xs shadow-pop" style={{ background: t.tooltipBg, borderColor: t.tooltipBorder }}>
      {label !== undefined && <p className="mb-1 font-semibold" style={{ color: t.text }}>{label}</p>}
      {payload.map((p, i) => (
        <p key={i} className="flex items-center gap-2" style={{ color: t.text }}>
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          <span className="text-muted">{p.name}</span>
          <span className="ml-auto pl-3 font-semibold tabular">{formatMoney(String(p.value ?? 0), currency)}</span>
        </p>
      ))}
    </div>
  )
}

export interface SeriesDef {
  key: string
  name: string
  color: string
  dashed?: boolean
}

export function TrendAreaChart({ data, series, xKey = 'label', height = 280, currency }: { data: Record<string, unknown>[]; series: SeriesDef[]; xKey?: string; height?: number; currency?: string }) {
  const t = useChartTheme()
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={0.22} />
              <stop offset="100%" stopColor={s.color} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid vertical={false} stroke={t.grid} />
        <XAxis dataKey={xKey} tickLine={false} axisLine={false} tick={{ fill: t.axis, fontSize: 12 }} dy={6} />
        <YAxis tickLine={false} axisLine={false} tick={{ fill: t.axis, fontSize: 12 }} tickFormatter={compactNum} width={52} />
        <Tooltip content={<ChartTooltip currency={currency} />} cursor={{ stroke: t.axis, strokeDasharray: '3 3' }} />
        {series.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />}
        {series.map((s) => (
          <Area
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.name}
            stroke={s.color}
            strokeWidth={2.25}
            strokeDasharray={s.dashed ? '5 4' : undefined}
            fill={`url(#grad-${s.key})`}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 0 }}
          />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  )
}

export function GroupedBarChart({ data, series, xKey = 'label', height = 280, currency, stacked }: { data: Record<string, unknown>[]; series: SeriesDef[]; xKey?: string; height?: number; currency?: string; stacked?: boolean }) {
  const t = useChartTheme()
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} barGap={4}>
        <CartesianGrid vertical={false} stroke={t.grid} />
        <XAxis dataKey={xKey} tickLine={false} axisLine={false} tick={{ fill: t.axis, fontSize: 12 }} dy={6} />
        <YAxis tickLine={false} axisLine={false} tick={{ fill: t.axis, fontSize: 12 }} tickFormatter={compactNum} width={52} />
        <Tooltip content={<ChartTooltip currency={currency} />} cursor={{ fill: t.grid, opacity: 0.5 }} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
        {series.map((s) => (
          <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} radius={stacked ? 0 : [4, 4, 0, 0]} maxBarSize={28} stackId={stacked ? 'a' : undefined} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  )
}

export function SimpleLineChart({ data, series, xKey = 'label', height = 260, currency }: { data: Record<string, unknown>[]; series: SeriesDef[]; xKey?: string; height?: number; currency?: string }) {
  const t = useChartTheme()
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={t.grid} />
        <XAxis dataKey={xKey} tickLine={false} axisLine={false} tick={{ fill: t.axis, fontSize: 12 }} dy={6} />
        <YAxis tickLine={false} axisLine={false} tick={{ fill: t.axis, fontSize: 12 }} tickFormatter={compactNum} width={52} />
        <Tooltip content={<ChartTooltip currency={currency} />} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
        {series.map((s) => (
          <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2.25} dot={false} strokeDasharray={s.dashed ? '5 4' : undefined} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  )
}

export function DonutChart({ data, height = 220, currency, centerLabel, centerValue }: { data: { name: string; value: number; color?: string | null }[]; height?: number; currency?: string; centerLabel?: string; centerValue?: string }) {
  const t = useChartTheme()
  return (
    <div className="relative" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="64%" outerRadius="92%" paddingAngle={2} stroke="none">
            {data.map((d, i) => (
              <Cell key={i} fill={d.color || PALETTE[i % PALETTE.length]} />
            ))}
          </Pie>
          <Tooltip content={<ChartTooltip currency={currency} />} />
        </PieChart>
      </ResponsiveContainer>
      {centerValue && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xs text-muted">{centerLabel}</span>
          <span className="text-lg font-bold tabular" style={{ color: t.text }}>{centerValue}</span>
        </div>
      )}
    </div>
  )
}
