import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, onApiFailure, storage } from '@/lib/api'
import { queryClient } from '@/lib/queryClient'
import type { CompanyContext, Session, User } from '@/types'

export interface TwoFactorChallenge {
  two_factor_required: true
  challenge: string
}

type Status = 'loading' | 'authenticated' | 'guest'

interface AuthState {
  status: Status
  session: Session | null
  user: User | null
  company: CompanyContext | null
  /** Resolves to a session, or to a challenge when the account has two-factor authentication on. */
  login: (email: string, password: string, remember?: boolean) => Promise<Session | TwoFactorChallenge>
  completeTwoFactor: (challenge: string, input: { code?: string; recovery_code?: string }) => Promise<Session>
  register: (values: Record<string, unknown>) => Promise<Session>
  acceptSession: (token: string, session: Session) => void
  logout: () => Promise<void>
  refresh: () => Promise<Session | null>
  switchCompany: (id: string) => Promise<void>
  setSession: (session: Session) => void
  can: (permission: string | string[]) => boolean
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>(storage.getToken() ? 'loading' : 'guest')
  const [session, setSessionState] = useState<Session | null>(null)

  const setSession = useCallback((s: Session) => {
    setSessionState(s)
    storage.setCompany(s.current_company?.id ?? null)
    setStatus('authenticated')
  }, [])

  const clear = useCallback(() => {
    storage.setToken(null)
    storage.setCompany(null)
    setSessionState(null)
    setStatus('guest')
    queryClient.clear()
  }, [])

  const refresh = useCallback(async () => {
    if (!storage.getToken()) {
      clear()
      return null
    }
    try {
      const s = await api.get<Session>('/auth/me')
      setSession(s)
      return s
    } catch {
      clear()
      return null
    }
  }, [clear, setSession])

  useEffect(() => {
    if (storage.getToken()) void refresh()
  }, [refresh])

  useEffect(
    () =>
      onApiFailure((statusCode, code) => {
        if (statusCode === 401 || code === 'account_disabled') clear()
        else if (code === 'company_forbidden' || code === 'company_required') {
          storage.setCompany(null)
          void refresh()
        }
      }),
    [clear, refresh],
  )

  const login = useCallback(
    async (email: string, password: string, remember = false) => {
      const { data } = await api.post<{ token?: string; session?: Session; two_factor_required?: boolean; challenge?: string }>('/auth/login', { email, password, remember })
      if (data.two_factor_required && data.challenge) return { two_factor_required: true as const, challenge: data.challenge }
      storage.setToken(data.token!)
      queryClient.clear()
      setSession(data.session!)
      return data.session!
    },
    [setSession],
  )

  const completeTwoFactor = useCallback(
    async (challenge: string, input: { code?: string; recovery_code?: string }) => {
      const { data } = await api.post<{ token: string; session: Session }>('/auth/two-factor-challenge', { challenge, ...input })
      storage.setToken(data.token)
      queryClient.clear()
      setSession(data.session)
      return data.session
    },
    [setSession],
  )

  const register = useCallback(
    async (values: Record<string, unknown>) => {
      const { data } = await api.post<{ token: string; session: Session }>('/auth/register', values)
      storage.setToken(data.token)
      setSession(data.session)
      return data.session
    },
    [setSession],
  )

  const acceptSession = useCallback(
    (token: string, s: Session) => {
      storage.setToken(token)
      queryClient.clear()
      setSession(s)
    },
    [setSession],
  )

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout')
    } catch {
      /* token may already be invalid */
    }
    clear()
  }, [clear])

  const switchCompany = useCallback(
    async (id: string) => {
      const { data } = await api.post<Session>(`/companies/${id}/switch`)
      queryClient.clear()
      setSession(data)
    },
    [setSession],
  )

  const company = session?.current_company ?? null

  const can = useCallback(
    (permission: string | string[]) => {
      const perms = company?.permissions ?? []
      const list = Array.isArray(permission) ? permission : [permission]
      return list.some((p) => perms.includes(p))
    },
    [company],
  )

  const value = useMemo<AuthState>(
    () => ({
      status,
      session,
      user: session?.user ?? null,
      company,
      login,
      completeTwoFactor,
      register,
      acceptSession,
      logout,
      refresh,
      switchCompany,
      setSession,
      can,
    }),
    [status, session, company, login, completeTwoFactor, register, acceptSession, logout, refresh, switchCompany, setSession, can],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
