import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import { Button, Input, Modal, MoneyInput, Select } from '@/components/ui'
import { FileDropzone } from '@/components/shared'
import { api, toFormData } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { formatMoney } from '@/lib/format'
import { isoDate, MONEY_REGEX, PAYMENT_METHODS } from '@/lib/utils'
import { useAccounts, useCategories, useCustomerOptions, useDepartments, useSupplierOptions } from '@/hooks/useLookups'
import { useToast } from '@/context/ToastContext'

const schema = z.object({
  type: z.enum(['income', 'expense']),
  financial_account_id: z.string().min(1, 'Choose an account'),
  amount: z.string().regex(MONEY_REGEX, 'Enter a valid amount').refine((v) => !/^0*(\.0*)?$/.test(v), 'Amount must be greater than zero'),
  tax_amount: z.string().regex(MONEY_REGEX, 'Invalid amount').or(z.literal('')).optional(),
  date: z.string().min(1, 'Choose a date'),
  category_id: z.string().optional(),
  department_id: z.string().optional(),
  customer_id: z.string().optional(),
  supplier_id: z.string().optional(),
  payment_method: z.string().optional(),
  description: z.string().max(250).optional(),
})
type Values = z.infer<typeof schema>

export function TransactionFormModal({ open, onClose, defaultType = 'expense' }: { open: boolean; onClose: () => void; defaultType?: 'income' | 'expense' }) {
  const toast = useToast()
  const qc = useQueryClient()
  const [files, setFiles] = useState<File[]>([])
  const { data: accounts } = useAccounts(open)
  const { data: allCategories } = useCategories()
  const { data: departments } = useDepartments()
  const { data: customers } = useCustomerOptions()
  const { data: suppliers } = useSupplierOptions()

  const { register, handleSubmit, reset, watch, setValue, setError, formState } = useForm<Values>({ resolver: zodResolver(schema) })

  useEffect(() => {
    if (open) {
      setFiles([])
      reset({ type: defaultType, financial_account_id: '', amount: '', tax_amount: '', date: isoDate(), category_id: '', department_id: '', customer_id: '', supplier_id: '', payment_method: 'bank_transfer', description: '' })
    }
  }, [open, defaultType, reset])

  const type = watch('type')
  const account = accounts?.find((a) => String(a.id) === watch('financial_account_id'))
  const categories = (allCategories ?? []).filter((c) => c.type === type && c.is_active)

  const mutation = useMutation({
    mutationFn: (v: Values) => api.post('/transactions', toFormData({ ...v, attachments: files }), { headers: { 'Content-Type': 'multipart/form-data' } }),
    onSuccess: (r) => {
      toast.success(r.message ?? 'Transaction recorded')
      ;['transactions', 'accounts', 'account', 'dashboard', 'budgets'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }))
      onClose()
    },
    onError: (e) => {
      if (!applyApiErrors(e, setError)) toast.error(e)
    },
  })
  const e = formState.errors

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Record transaction"
      description="Posts immediately to the ledger and updates the account balance."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant={type === 'income' ? 'success' : 'primary'} loading={mutation.isPending} onClick={handleSubmit((v) => mutation.mutate(v))}>
            Record {type}
          </Button>
        </>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit((v) => mutation.mutate(v))}>
        <div className="grid grid-cols-2 gap-3">
          {(['income', 'expense'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setValue('type', t)
                setValue('category_id', '')
              }}
              className={`flex items-center gap-3 rounded-xl border-2 p-3 text-left transition ${type === t ? (t === 'income' ? 'border-success-500 bg-success-50/60 dark:bg-success-700/10' : 'border-danger-500 bg-danger-50/60 dark:bg-danger-700/10') : 'border-line hover:border-navy-200'}`}
            >
              <span className={`flex size-9 items-center justify-center rounded-lg ${t === 'income' ? 'bg-success-100 text-success-700' : 'bg-danger-100 text-danger-700'}`}>
                {t === 'income' ? <ArrowDownLeft className="size-5" /> : <ArrowUpRight className="size-5" />}
              </span>
              <span>
                <span className="block text-sm font-semibold capitalize text-ink">{t}</span>
                <span className="block text-xs text-muted">{t === 'income' ? 'Money coming in' : 'Money going out'}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Account"
            required
            placeholder="Select account"
            options={(accounts ?? []).filter((a) => a.is_active).map((a) => ({ value: String(a.id), label: `${a.name} · ${formatMoney(a.current_balance, a.currency)}` }))}
            error={e.financial_account_id?.message}
            {...register('financial_account_id')}
          />
          <Input label="Date" type="date" required max={isoDate(new Date(Date.now() + 86400000))} error={e.date?.message} {...register('date')} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyInput label="Amount" required currency={account?.currency} error={e.amount?.message} {...register('amount')} />
          <MoneyInput label="Tax included" currency={account?.currency} hint="Optional — used in the tax summary" error={e.tax_amount?.message} {...register('tax_amount')} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Category" placeholder="Uncategorized" options={categories.map((c) => ({ value: String(c.id), label: c.name }))} {...register('category_id')} />
          {type === 'income' ? (
            <Select label="Customer" placeholder="None" options={(customers ?? []).map((c) => ({ value: String(c.id), label: c.name }))} {...register('customer_id')} />
          ) : (
            <Select label="Supplier" placeholder="None" options={(suppliers ?? []).map((s) => ({ value: String(s.id), label: s.name }))} {...register('supplier_id')} />
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Payment method" options={PAYMENT_METHODS} {...register('payment_method')} />
          <Select label="Department" placeholder="None" options={(departments ?? []).map((d) => ({ value: String(d.id), label: d.name }))} {...register('department_id')} />
        </div>
        <Input label="Description" placeholder="What was this for?" {...register('description')} />
        <FileDropzone files={files} onChange={setFiles} accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.csv,.xlsx,.docx" />
      </form>
    </Modal>
  )
}

