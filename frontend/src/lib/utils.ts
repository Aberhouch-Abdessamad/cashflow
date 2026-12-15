import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Local date as YYYY-MM-DD (no timezone shift). */
export function isoDate(d: Date = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function addDays(d: Date, days: number) {
  const copy = new Date(d)
  copy.setDate(copy.getDate() + days)
  return copy
}

export function startOfMonth(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), 1)
}

export function startOfYear(d = new Date()) {
  return new Date(d.getFullYear(), 0, 1)
}

export function currentPeriod(type: 'monthly' | 'yearly', d = new Date()) {
  return type === 'yearly' ? String(d.getFullYear()) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Strict decimal-string check for money inputs (max 2 decimals). */
export const MONEY_REGEX = /^\d{1,13}(\.\d{1,2})?$/
export const SIGNED_MONEY_REGEX = /^-?\d{1,13}(\.\d{1,2})?$/

export const PAYMENT_METHODS = [
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'mobile_money', label: 'Mobile money' },
  { value: 'other', label: 'Other' },
]

export const ACCOUNT_TYPES = [
  { value: 'bank', label: 'Bank account' },
  { value: 'cash', label: 'Cash' },
  { value: 'mobile_money', label: 'Mobile money' },
  { value: 'credit_card', label: 'Credit card' },
  { value: 'other', label: 'Other' },
]

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'MAD', 'CAD', 'AUD', 'CHF', 'JPY', 'AED', 'SAR', 'XOF', 'NGN', 'ZAR', 'KES', 'EGP', 'INR']

export const ROLE_LABELS: Record<string, string> = {
  owner: 'Owner',
  admin: 'Administrator',
  accountant: 'Accountant',
  manager: 'Manager',
  employee: 'Employee',
  viewer: 'Viewer',
}

export function debounce<T extends (...args: never[]) => void>(fn: T, ms = 300) {
  let t: ReturnType<typeof setTimeout>
  return (...args: Parameters<T>) => {
    clearTimeout(t)
    t = setTimeout(() => fn(...args), ms)
  }
}
