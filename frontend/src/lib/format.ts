import type { Money } from '@/types'

/**
 * Money formatting works on the decimal STRING returned by the API.
 * Digits are grouped by string manipulation — values are never converted to floats.
 */
const symbolCache = new Map<string, { symbol: string; before: boolean }>()

function currencyAffix(currency: string) {
  const cached = symbolCache.get(currency)
  if (cached) return cached
  let result = { symbol: currency + ' ', before: true }
  try {
    const parts = new Intl.NumberFormat('en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).formatToParts(1)
    const idx = parts.findIndex((p) => p.type === 'currency')
    const intIdx = parts.findIndex((p) => p.type === 'integer')
    const sym = parts[idx]?.value ?? currency
    const isCode = /^[A-Z]{3}$/.test(sym)
    result = { symbol: isCode ? sym + ' ' : sym, before: idx < intIdx }
  } catch {
    /* unknown currency */
  }
  symbolCache.set(currency, result)
  return result
}

export function normalizeDecimal(value: Money | number | null | undefined, scale = 2): string {
  if (value === null || value === undefined || value === '') return (0).toFixed(scale)
  let s = String(value).trim()
  if (!/^-?\d*(\.\d*)?$/.test(s)) return (0).toFixed(scale)
  const negative = s.startsWith('-')
  if (negative) s = s.slice(1)
  let [int, dec = ''] = s.split('.')
  int = int.replace(/^0+(?=\d)/, '') || '0'
  if (dec.length > scale) {
    // round half-up on the string
    const digits = (int + dec.slice(0, scale)).split('').map(Number)
    if (Number(dec[scale]) >= 5) {
      let i = digits.length - 1
      while (i >= 0) {
        if (digits[i] === 9) {
          digits[i] = 0
          i--
        } else {
          digits[i]++
          break
        }
      }
      if (i < 0) digits.unshift(1)
    }
    const joined = digits.join('')
    int = joined.slice(0, joined.length - scale) || '0'
    dec = joined.slice(joined.length - scale)
  }
  dec = dec.padEnd(scale, '0')
  const isZero = /^0*$/.test(int + dec)
  return `${negative && !isZero ? '-' : ''}${int}${scale > 0 ? '.' + dec : ''}`
}

export function groupDigits(int: string) {
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

export function formatMoney(value: Money | number | null | undefined, currency?: string, opts: { sign?: boolean; compact?: boolean } = {}) {
  const n = normalizeDecimal(value)
  const negative = n.startsWith('-')
  const [int, dec] = n.replace('-', '').split('.')
  let body = `${groupDigits(int)}.${dec}`
  if (opts.compact) body = compactDigits(int, dec)
  const prefix = negative ? '−' : opts.sign && n !== '0.00' ? '+' : ''
  if (!currency) return prefix + body
  const { symbol, before } = currencyAffix(currency)
  return before ? `${prefix}${symbol}${body}` : `${prefix}${body} ${symbol.trim()}`
}

function compactDigits(int: string, dec: string) {
  const len = int.length
  if (len <= 3) return `${int}.${dec}`
  const units = [
    { size: 9, suffix: 'B' },
    { size: 6, suffix: 'M' },
    { size: 3, suffix: 'K' },
  ]
  for (const u of units) {
    if (len > u.size) {
      const head = int.slice(0, len - u.size)
      const tail = int.slice(len - u.size, len - u.size + 1)
      return `${groupDigits(head)}${tail !== '0' && head.length < 3 ? '.' + tail : ''}${u.suffix}`
    }
  }
  return `${int}.${dec}`
}

/** Sign of a decimal string: -1, 0, 1. */
export function sign(value: Money | null | undefined): -1 | 0 | 1 {
  const n = normalizeDecimal(value)
  if (/^-?0\.00$/.test(n)) return 0
  return n.startsWith('-') ? -1 : 1
}

/** Display-only numeric value for charts. Never used for money arithmetic. */
export function chartValue(value: Money | null | undefined): number {
  const n = Number(value ?? 0)
  return Number.isFinite(n) ? n : 0
}

export function formatPercent(value: string | number | null | undefined, digits = 1) {
  if (value === null || value === undefined) return '—'
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return `${n.toFixed(digits)}%`
}

const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const dateTimeFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })

export function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  const d = value.length === 10 ? new Date(value + 'T00:00:00') : new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : dateFmt.format(d)
}

export function formatDateTime(value: string | null | undefined) {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : dateTimeFmt.format(d)
}

export function timeAgo(value: string | null | undefined) {
  if (!value) return '—'
  const diff = (Date.now() - new Date(value).getTime()) / 1000
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`
  return formatDate(value)
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function titleCase(s: string | null | undefined) {
  if (!s) return ''
  return s.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

export function initials(name: string | null | undefined) {
  if (!name) return '?'
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')
}
