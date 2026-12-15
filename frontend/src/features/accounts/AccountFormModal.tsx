import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Landmark } from 'lucide-react'
import { Button, Input, Modal, MoneyInput, Select, Textarea } from '@/components/ui'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { ACCOUNT_TYPES, CURRENCIES, isoDate, SIGNED_MONEY_REGEX } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import type { FinancialAccount } from '@/types'

const schema = z.object({
  name: z.string().trim().min(2, 'Enter a name').max(120),
  type: z.enum(['cash', 'bank', 'mobile_money', 'credit_card', 'other']),
  currency: z.string().length(3),
  bank_name: z.string().max(120).optional(),
  account_number: z.string().max(64).optional(),
  color: z.string().optional(),
  opening_balance: z.string().regex(SIGNED_MONEY_REGEX, 'Enter a valid amount').or(z.literal('')),
  opening_date: z.string().min(1, 'Choose a date'),
  description: z.string().max(255).optional(),
})
type Values = z.infer<typeof schema>

const COLORS = ['#2563EB', '#60A5FA', '#16A36A', '#D99A32', '#DC4C4C', '#5B7BA6', '#94A3B8', '#172C45']

export function AccountFormModal({ open, onClose, account }: { open: boolean; onClose: () => void; account?: FinancialAccount | null }) {
  const { company } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const editing = !!account

  const { register, handleSubmit, reset, setError, watch, setValue, formState } = useForm<Values>({ resolver: zodResolver(schema) })

  useEffect(() => {
    if (!open) return
    reset({
      name: account?.name ?? '',
      type: account?.type ?? 'bank',
      currency: account?.currency ?? company?.currency ?? 'USD',
      bank_name: account?.bank_name ?? '',
      account_number: '',
      color: account?.color ?? COLORS[0],
      opening_balance: account?.opening_balance ?? '',
      opening_date: account?.opening_date ?? isoDate(),
      description: account?.description ?? '',
    })
  }, [open, account, company, reset])

  const mutation = useMutation({
    mutationFn: (v: Values) => {
      if (editing) {
        const body: Record<string, unknown> = { name: v.name, bank_name: v.bank_name || null, color: v.color, description: v.description || null }
        if (v.account_number) body.account_number = v.account_number
        return api.put(`/accounts/${account!.id}`, body)
      }
      return api.post('/accounts', { ...v, opening_balance: v.opening_balance || '0' })
    },
    onSuccess: (r) => {
      toast.success(r.message ?? 'Saved')
      void qc.invalidateQueries({ queryKey: ['accounts'] })
      void qc.invalidateQueries({ queryKey: ['account'] })
      void qc.invalidateQueries({ queryKey: ['dashboard'] })
      onClose()
    },
    onError: (e) => {
      if (!applyApiErrors(e, setError)) toast.error(e)
    },
  })

  const type = watch('type')
  const color = watch('color')
  const e = formState.errors

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={<Landmark className="size-5" />}
      title={editing ? 'Edit account' : 'New financial account'}
      description={editing ? 'Type, currency and opening balance cannot be changed once created.' : 'Track a cash box, bank account, card or wallet.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={mutation.isPending} onClick={handleSubmit((v) => mutation.mutate(v))}>
            {editing ? 'Save changes' : 'Create account'}
          </Button>
        </>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit((v) => mutation.mutate(v))} noValidate>
        <Input label="Account name" required placeholder="e.g. Main business account" error={e.name?.message} {...register('name')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Type" required disabled={editing} options={ACCOUNT_TYPES} {...register('type')} />
          <Select label="Currency" required disabled={editing} options={CURRENCIES.map((c) => ({ value: c, label: c }))} {...register('currency')} />
        </div>
        {(type === 'bank' || type === 'credit_card' || type === 'mobile_money') && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label={type === 'mobile_money' ? 'Provider' : 'Bank / issuer'} {...register('bank_name')} />
            <Input label="Account number" placeholder={account?.account_number_masked ?? 'Stored encrypted'} hint="Only the last 4 digits are displayed" {...register('account_number')} />
          </div>
        )}
        {!editing && (
          <div className="grid gap-4 sm:grid-cols-2">
            <MoneyInput label="Opening balance" allowNegative currency={watch('currency')} error={e.opening_balance?.message} hint="Balance on the opening date" {...register('opening_balance')} />
            <Input label="Opening date" type="date" required max={isoDate()} error={e.opening_date?.message} {...register('opening_date')} />
          </div>
        )}
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink-2">Color</p>
          <div className="flex gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setValue('color', c)}
                className={`size-7 rounded-full ring-offset-2 ring-offset-surface transition ${color === c ? 'ring-2 ring-primary-500' : ''}`}
                style={{ backgroundColor: c }}
                aria-label={`Color ${c}`}
              />
            ))}
          </div>
        </div>
        <Textarea label="Description" rows={2} {...register('description')} />
      </form>
    </Modal>
  )
}
