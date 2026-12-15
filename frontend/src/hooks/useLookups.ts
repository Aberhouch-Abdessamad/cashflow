import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import type { Category, Department, FinancialAccount } from '@/types'

/** Shared reference data used by forms (cached per company). */
export function useAccounts(enabled = true) {
  const { company, can } = useAuth()
  return useQuery({
    queryKey: ['accounts', company?.id],
    queryFn: () => api.get<FinancialAccount[]>('/accounts'),
    enabled: enabled && !!company && can('accounts.view'),
    staleTime: 60_000,
  })
}

export function useCategories(type?: 'income' | 'expense') {
  const { company } = useAuth()
  return useQuery({
    queryKey: ['categories', company?.id],
    queryFn: () => api.get<Category[]>('/categories'),
    enabled: !!company,
    staleTime: 5 * 60_000,
    select: (list) => (type ? list.filter((c) => c.type === type && c.is_active) : list),
  })
}

export function useDepartments() {
  const { company } = useAuth()
  return useQuery({
    queryKey: ['departments', company?.id],
    queryFn: () => api.get<Department[]>('/departments'),
    enabled: !!company,
    staleTime: 5 * 60_000,
  })
}

export function useCustomerOptions() {
  const { company, can } = useAuth()
  return useQuery({
    queryKey: ['customers', 'options', company?.id],
    queryFn: () => api.get<{ id: number; name: string; email: string | null; currency: string | null; payment_terms: number | null }[]>('/customers/options'),
    enabled: !!company && can('customers.view'),
    staleTime: 60_000,
  })
}

export function useSupplierOptions() {
  const { company } = useAuth()
  return useQuery({
    queryKey: ['suppliers', 'options', company?.id],
    queryFn: () => api.get<{ id: number; name: string }[]>('/suppliers/options'),
    enabled: !!company,
    staleTime: 60_000,
  })
}
