import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Target } from 'lucide-react'
import { Button, Checkbox, Input, Modal, MoneyInput, Select, Textarea } from '@/components/ui'
import { api, ApiError } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { currentPeriod, MONEY_REGEX } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { useCategories, useDepartments } from '@/hooks/useLookups'
import type { Budget } from '@/types'

type Values = {
  name: string
  period_type: 'monthly' | 'yearly'
  month: string
  year: string
  category_id: string
  department_id: string
  amount: string
  alert_threshold: string
  hard_limit: boolean
  repeat_months: string
  notes: string
}

export function BudgetFormModal({ open, onClose, budget }: { open: boolean; onClose: () => void; budget?: Budget | null }) {
  const { company } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const { data: categories } = useCategories('expense')
  const { data: departments } = useDepartments()
  const { register, handleSubmit, reset, watch, setError, formState } = useForm<Values>()

  useEffect(() => {
    if (!open) return
    reset({
      name: budget?.name ?? '',
      period_type: budget?.period_type ?? 'monthly',
      month: budget?.period_type === 'monthly' ? budget.period : currentPeriod('monthly'),
      year: budget?.period_type === 'yearly' ? budget.period : currentPeriod('yearly'),
      category_id: budget?.category ? String(budget.category.id) : '',
      department_id: budget?.department ? String(budget.department.id) : '',
      amount: budget?.amount ?? '',
      alert_threshold: String(budget?.alert_threshold ?? 80),
      hard_limit: budget?.hard_limit ?? false,
      repeat_months: '1',
      notes: budget?.notes ?? '',
    })
  }, [open, budget, reset])

  const type = watch('period_type')
  const mutation = useMutation({
    mutationFn: (v: Values) => {
      const body = {
        name: v.name,
        period_type: v.period_type,
        period: v.period_type === 'yearly' ? v.year : v.month,
        category_id: v.category_id || null,
        department_id: v.department_id || null,
        amount: v.amount,
        alert_threshold: Number(v.alert_threshold) || 80,
        hard_limit: v.hard_limit,
        notes: v.notes || null,
        repeat_months: !budget && v.period_type === 'monthly' ? Number(v.repeat_months) || 1 : undefined,
      }
      return budget ? api.put(`/budgets/${budget.id}`, body) : api.post('/budgets', body)
    },
    onSuccess: (r) => {
      toast.success(r.message ?? 'Saved')
      void qc.invalidateQueries({ queryKey: ['budgets'] })
      void qc.invalidateQueries({ queryKey: ['budget'] })
      void qc.invalidateQueries({ queryKey: ['dashboard'] })
      onClose()
    },
    onError: (e) => {
      if (e instanceof ApiError && e.errors.period) setError('month', { message: e.errors.period[0] })
      if (!applyApiErrors(e, setError)) toast.error(e)
    },
  })

  const submit = handleSubmit((v) => {
    if (!MONEY_REGEX.test(v.amount) || /^0*(\.0*)?$/.test(v.amount)) {
      setError('amount', { message: 'Enter a valid amount' })
      return
    }
    mutation.mutate(v)
  })
  const e = formState.errors

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={<Target className="size-5" />}
      title={budget ? 'Edit budget' : 'New budget'}
      description="Utilization is computed from actual posted expenses in the period."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={mutation.isPending} onClick={submit}>{budget ? 'Save' : 'Create budget'}</Button></>}
    >
      <form onSubmit={submit} className="space-y-4">
        <Input label="Name" required placeholder="e.g. Marketing — Q2" error={e.name?.message} {...register('name', { required: 'Enter a name' })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Period" options={[{ value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} {...register('period_type')} />
          {type === 'monthly' ? <Input label="Month" type="month" required error={e.month?.message} {...register('month')} /> : <Input label="Year" type="number" min={2000} max={2100} required {...register('year')} />}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Category" placeholder="All expense categories" options={(categories ?? []).map((c) => ({ value: String(c.id), label: c.name }))} {...register('category_id')} />
          <Select label="Department" placeholder="All departments" options={(departments ?? []).map((d) => ({ value: String(d.id), label: d.name }))} {...register('department_id')} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyInput label="Budget amount" required currency={company?.currency} error={e.amount?.message} {...register('amount')} />
          <Input label="Alert at (% used)" type="number" min={1} max={100} trailing="%" {...register('alert_threshold')} />
        </div>
        {!budget && type === 'monthly' && <Input label="Repeat for months" type="number" min={1} max={12} hint="Creates one budget per month starting from the selected month" {...register('repeat_months')} />}
        <Checkbox label="Hard spending limit" description="Block expense payments that would exceed this budget." {...register('hard_limit')} />
        <Textarea label="Notes" rows={2} {...register('notes')} />
      </form>
    </Modal>
  )
}
