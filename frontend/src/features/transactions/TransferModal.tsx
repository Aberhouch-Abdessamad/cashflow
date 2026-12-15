import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowLeftRight } from 'lucide-react'
import { Button, Input, Modal, MoneyInput, Select } from '@/components/ui'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { formatMoney } from '@/lib/format'
import { isoDate, MONEY_REGEX } from '@/lib/utils'
import { useAccounts } from '@/hooks/useLookups'
import { useToast } from '@/context/ToastContext'

const schema = z
  .object({
    from_account_id: z.string().min(1, 'Choose the source account'),
    to_account_id: z.string().min(1, 'Choose the destination account'),
    amount: z.string().regex(MONEY_REGEX, 'Enter a valid amount').refine((v) => !/^0*(\.0*)?$/.test(v), 'Amount must be greater than zero'),
    date: z.string().min(1),
    description: z.string().max(250).optional(),
  })
  .refine((d) => d.from_account_id !== d.to_account_id, { path: ['to_account_id'], message: 'Choose a different account' })
type Values = z.infer<typeof schema>

export function TransferModal({ open, onClose, fromAccountId }: { open: boolean; onClose: () => void; fromAccountId?: number }) {
  const toast = useToast()
  const qc = useQueryClient()
  const { data: accounts } = useAccounts(open)
  const active = (accounts ?? []).filter((a) => a.is_active)
  const { register, handleSubmit, reset, watch, setError, formState } = useForm<Values>({ resolver: zodResolver(schema) })

  useEffect(() => {
    if (open) reset({ from_account_id: fromAccountId ? String(fromAccountId) : '', to_account_id: '', amount: '', date: isoDate(), description: '' })
  }, [open, fromAccountId, reset])

  const from = active.find((a) => String(a.id) === watch('from_account_id'))

  const mutation = useMutation({
    mutationFn: (v: Values) => api.post('/transfers', v),
    onSuccess: (r) => {
      toast.success(r.message ?? 'Transfer completed')
      ;['accounts', 'account', 'transactions', 'transfers', 'dashboard'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }))
      onClose()
    },
    onError: (e) => {
      if (!applyApiErrors(e, setError)) toast.error(e)
    },
  })

  const options = active.map((a) => ({ value: String(a.id), label: `${a.name} · ${formatMoney(a.current_balance, a.currency)}` }))
  const e = formState.errors

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={<ArrowLeftRight className="size-5" />}
      title="Transfer between accounts"
      description="Both sides post atomically — it either fully succeeds or nothing changes."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={mutation.isPending} onClick={handleSubmit((v) => mutation.mutate(v))}>Transfer</Button>
        </>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit((v) => mutation.mutate(v))}>
        <Select label="From" required placeholder="Select account" options={options} error={e.from_account_id?.message} {...register('from_account_id')} />
        <Select
          label="To"
          required
          placeholder="Select account"
          options={options.filter((o) => o.value !== watch('from_account_id')).map((o) => ({ ...o, disabled: from ? active.find((a) => String(a.id) === o.value)?.currency !== from.currency : false }))}
          error={e.to_account_id?.message}
          hint={from ? `Only ${from.currency} accounts are eligible` : undefined}
          {...register('to_account_id')}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyInput label="Amount" required currency={from?.currency} error={e.amount?.message} {...register('amount')} />
          <Input label="Date" type="date" max={isoDate()} required {...register('date')} />
        </div>
        <Input label="Description" placeholder="Optional" {...register('description')} />
      </form>
    </Modal>
  )
}
