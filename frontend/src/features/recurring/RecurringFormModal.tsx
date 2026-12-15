import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Repeat } from 'lucide-react'
import { Button, Input, Modal, MoneyInput, Select } from '@/components/ui'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { isoDate, MONEY_REGEX } from '@/lib/utils'
import { useToast } from '@/context/ToastContext'
import { useAccounts, useCategories, useCustomerOptions, useDepartments, useSupplierOptions } from '@/hooks/useLookups'
import type { RecurringTransaction } from '@/types'

type Values = {
  name: string
  type: 'income' | 'expense'
  financial_account_id: string
  amount: string
  frequency: string
  start_date: string
  end_date: string
  max_occurrences: string
  category_id: string
  customer_id: string
  supplier_id: string
  department_id: string
  description: string
}

export const FREQUENCIES = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'yearly', label: 'Yearly' },
]

export function RecurringFormModal({ open, onClose, item }: { open: boolean; onClose: () => void; item?: RecurringTransaction | null }) {
  const toast = useToast()
  const qc = useQueryClient()
  const { data: accounts } = useAccounts(open)
  const { data: allCategories } = useCategories()
  const { data: customers } = useCustomerOptions()
  const { data: suppliers } = useSupplierOptions()
  const { data: departments } = useDepartments()
  const { register, handleSubmit, reset, watch, setError, formState } = useForm<Values>()

  useEffect(() => {
    if (!open) return
    reset({
      name: item?.name ?? '',
      type: item?.type ?? 'expense',
      financial_account_id: item ? String(item.financial_account_id) : '',
      amount: item?.amount ?? '',
      frequency: item?.frequency ?? 'monthly',
      start_date: item?.start_date ?? isoDate(),
      end_date: item?.end_date ?? '',
      max_occurrences: item?.max_occurrences ? String(item.max_occurrences) : '',
      category_id: item?.category_id ? String(item.category_id) : '',
      customer_id: item?.customer_id ? String(item.customer_id) : '',
      supplier_id: item?.supplier_id ? String(item.supplier_id) : '',
      department_id: item?.department_id ? String(item.department_id) : '',
      description: item?.description ?? '',
    })
  }, [open, item, reset])

  const type = watch('type')
  const account = accounts?.find((a) => String(a.id) === watch('financial_account_id'))

  const mutation = useMutation({
    mutationFn: (v: Values) => {
      const body = Object.fromEntries(Object.entries(v).map(([k, val]) => [k, val === '' ? null : val]))
      if (type === 'income') body.supplier_id = null
      else body.customer_id = null
      return item ? api.put(`/recurring/${item.id}`, body) : api.post('/recurring', body)
    },
    onSuccess: (r) => {
      toast.success(r.message ?? 'Saved')
      void qc.invalidateQueries({ queryKey: ['recurring'] })
      onClose()
    },
    onError: (e) => {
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
      size="lg"
      icon={<Repeat className="size-5" />}
      title={item ? 'Edit recurring transaction' : 'New recurring transaction'}
      description="Posted automatically on schedule. Each date can only ever post once."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={mutation.isPending} onClick={submit}>{item ? 'Save' : 'Schedule'}</Button></>}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Name" required placeholder="e.g. Office rent" error={e.name?.message} {...register('name', { required: 'Enter a name' })} />
          <Select label="Type" disabled={!!item} options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]} {...register('type')} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Account" required placeholder="Select account" options={(accounts ?? []).filter((a) => a.is_active).map((a) => ({ value: String(a.id), label: a.name }))} error={e.financial_account_id?.message} {...register('financial_account_id', { required: 'Choose an account' })} />
          <MoneyInput label="Amount" required currency={account?.currency} error={e.amount?.message} {...register('amount')} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Select label="Frequency" options={FREQUENCIES} {...register('frequency')} />
          <Input label="Start date" type="date" required error={e.start_date?.message} {...register('start_date')} />
          <Input label="End date" type="date" error={e.end_date?.message} {...register('end_date')} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Select label="Category" placeholder="None" options={(allCategories ?? []).filter((c) => c.type === type && c.is_active).map((c) => ({ value: String(c.id), label: c.name }))} {...register('category_id')} />
          {type === 'income' ? (
            <Select label="Customer" placeholder="None" options={(customers ?? []).map((c) => ({ value: String(c.id), label: c.name }))} {...register('customer_id')} />
          ) : (
            <Select label="Supplier" placeholder="None" options={(suppliers ?? []).map((s) => ({ value: String(s.id), label: s.name }))} {...register('supplier_id')} />
          )}
          <Select label="Department" placeholder="None" options={(departments ?? []).map((d) => ({ value: String(d.id), label: d.name }))} {...register('department_id')} />
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
          <Input label="Description" placeholder="Shown on each transaction" {...register('description')} />
          <Input label="Max occurrences" type="number" min={1} placeholder="Unlimited" {...register('max_occurrences')} />
        </div>
      </form>
    </Modal>
  )
}
