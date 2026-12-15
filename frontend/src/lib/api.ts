import axios, { AxiosError, type AxiosRequestConfig } from 'axios'
import type { ApiEnvelope, Paginated } from '@/types'

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api/v1'

const TOKEN_KEY = 'fc_token'
const COMPANY_KEY = 'fc_company'

export const storage = {
  getToken: () => safeGet(TOKEN_KEY),
  setToken: (t: string | null) => safeSet(TOKEN_KEY, t),
  getCompany: () => safeGet(COMPANY_KEY),
  setCompany: (id: string | null) => safeSet(COMPANY_KEY, id),
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function safeSet(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    /* storage unavailable */
  }
}

export class ApiError extends Error {
  status: number
  errors: Record<string, string[]>
  code?: string

  constructor(message: string, status: number, errors: Record<string, string[]> = {}, code?: string) {
    super(message)
    this.status = status
    this.errors = errors
    this.code = code
  }

  /** First validation message for a field, if any. */
  field(name: string): string | undefined {
    return this.errors[name]?.[0]
  }
}

export const http = axios.create({
  baseURL: API_URL,
  headers: { Accept: 'application/json' },
  timeout: 60_000,
})

http.interceptors.request.use((config) => {
  const token = storage.getToken()
  const company = storage.getCompany()
  if (token) config.headers.Authorization = `Bearer ${token}`
  if (company) config.headers['X-Company-Id'] = company
  return config
})

type Listener = (status: number, code?: string) => void
const listeners = new Set<Listener>()
/** Subscribe to global auth/tenant failures (401, company_required, company_forbidden). */
export function onApiFailure(fn: Listener) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

http.interceptors.response.use(
  (r) => r,
  async (error: AxiosError<{ message?: string; errors?: Record<string, string[]>; code?: string }>) => {
    if (!error.response) {
      return Promise.reject(new ApiError('Unable to reach the server. Check your connection and try again.', 0))
    }
    const { status } = error.response
    let data = error.response.data
    // Blob responses (downloads) carry JSON errors as Blob
    if (data instanceof Blob) {
      try {
        data = JSON.parse(await data.text())
      } catch {
        data = {}
      }
    }
    const message = data?.message || defaultMessage(status)
    const err = new ApiError(message, status, data?.errors ?? {}, data?.code)
    if (status === 401 || (status === 403 && data?.code === 'company_forbidden') || status === 409 && data?.code === 'company_required' || data?.code === 'account_disabled') {
      listeners.forEach((l) => l(status, data?.code))
    }
    return Promise.reject(err)
  },
)

function defaultMessage(status: number) {
  if (status === 403) return 'You do not have permission to do that.'
  if (status === 404) return 'The requested item was not found.'
  if (status === 419 || status === 401) return 'Your session has expired. Please sign in again.'
  if (status === 429) return 'Too many requests. Please wait a moment.'
  if (status >= 500) return 'Something went wrong on our side. Please try again.'
  return 'Request failed.'
}

type Params = Record<string, unknown> | undefined

function clean(params: Params) {
  if (!params) return undefined
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') out[k] = v
  }
  return out
}

export const api = {
  async get<T>(url: string, params?: Params): Promise<T> {
    const { data } = await http.get<ApiEnvelope<T>>(url, { params: clean(params) })
    return data.data
  },
  /** Returns { data, meta } for list endpoints. */
  async list<T, M = Record<string, unknown>>(url: string, params?: Params): Promise<Paginated<T, M>> {
    const { data } = await http.get<ApiEnvelope<T[]>>(url, { params: clean(params) })
    return { data: data.data, meta: (data.meta ?? {}) as Paginated<T, M>['meta'] }
  },
  async post<T = unknown>(url: string, body?: unknown, config?: AxiosRequestConfig): Promise<{ data: T; message?: string }> {
    const { data } = await http.post<ApiEnvelope<T>>(url, body, config)
    return { data: data.data, message: data.message }
  },
  async put<T = unknown>(url: string, body?: unknown): Promise<{ data: T; message?: string }> {
    const { data } = await http.put<ApiEnvelope<T>>(url, body)
    return { data: data.data, message: data.message }
  },
  async patch<T = unknown>(url: string, body?: unknown): Promise<{ data: T; message?: string }> {
    const { data } = await http.patch<ApiEnvelope<T>>(url, body)
    return { data: data.data, message: data.message }
  },
  async del(url: string): Promise<{ message?: string }> {
    const { data } = await http.delete<ApiEnvelope<unknown>>(url)
    return { message: data.message }
  },
  /** Downloads a file (PDF / XLSX) through the authenticated client. */
  async download(url: string, params?: Params, fallbackName = 'download') {
    const res = await http.get(url, { params: clean(params), responseType: 'blob' })
    const disposition = String(res.headers['content-disposition'] ?? '')
    const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)
    const name = match ? decodeURIComponent(match[1]) : fallbackName
    const href = URL.createObjectURL(res.data as Blob)
    const a = document.createElement('a')
    a.href = href
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(href), 1000)
  },
  /** Fetches an authenticated file as an object URL (for previews). */
  async blobUrl(url: string) {
    const res = await http.get(url, { responseType: 'blob' })
    return URL.createObjectURL(res.data as Blob)
  },
}

/** Builds multipart form data, skipping empty values. */
export function toFormData(values: Record<string, unknown>): FormData {
  const fd = new FormData()
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) {
      value.forEach((v) => fd.append(`${key}[]`, v instanceof Blob ? v : String(v)))
    } else if (value instanceof Blob) {
      fd.append(key, value)
    } else if (typeof value === 'boolean') {
      fd.append(key, value ? '1' : '0')
    } else {
      fd.append(key, String(value))
    }
  }
  return fd
}
