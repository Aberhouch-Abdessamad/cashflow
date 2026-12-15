import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Users } from 'lucide-react'
import { Button, Input, Modal, Select, Textarea } from '@/components/ui'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { CURRENCIES } from '@/lib/utils'
import { useToast } from '@/context/ToastContext'
import type { Customer } from '@/types'

type Values = {
  name: string
  email: string
  phone: string
  company_name: string
  tax_number: string
  address: string
  city: string
  country: string
  currency: string
  payment_terms: string
  notes: string
}

export function CustomerFormModal({ open, onClose, customer, onSaved }: { open: boolean; onClose: () => void; customer?: Customer | null; onSaved?: (c: Customer) => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const { register, handleSubmit, reset, setError, formState } = useForm<Values>()

  useEffect(() => {
    if (open)
      reset({
        name: customer?.name ?? '',
        email: customer?.email ?? '',
        phone: customer?.phone ?? '',
        company_name: customer?.company_name ?? '',
        tax_number: customer?.tax_number ?? '',
        address: customer?.address ?? '',
        city: customer?.city ?? '',
        country: customer?.country ?? '',
        currency: customer?.currency ?? '',
        payment_terms: customer?.payment_terms != null ? String(customer.payment_terms) : '',
        notes: customer?.notes ?? '',
      })
  }, [open, customer, reset])

  const mutation = useMutation({
    mutationFn: (v: Values) => {
      const body = Object.fromEntries(Object.entries(v).map(([k, val]) => [k, val === '' ? null : val]))
      if (body.country) body.country = String(body.country).toUpperCase()
      return customer ? api.put<Customer>(`/customers/${customer.id}`, body) : api.post<Customer>('/customers', body)
    },
    onSuccess: (r) => {
      toast.success(r.message ?? 'Saved')
      void qc.invalidateQueries({ queryKey: ['customers'] })
      void qc.invalidateQueries({ queryKey: ['customer'] })
      onSaved?.(r.data)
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
      icon={<Users className="size-5" />}
      title={customer ? 'Edit customer' : 'New customer'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={mutation.isPending} onClick={handleSubmit((v) => mutation.mutate(v))}>{customer ? 'Save changes' : 'Create customer'}</Button>
        </>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit((v) => mutation.mutate(v))}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Name" required error={e.name?.message} {...register('name', { required: 'Enter a name' })} />
          <Input label="Company" {...register('company_name')} />
          <Input label="Email" type="email" error={e.email?.message} hint="Used to send invoices" {...register('email')} />
          <Input label="Phone" {...register('phone')} />
          <Input label="Tax ID" {...register('tax_number')} />
          <Input label="Payment terms (days)" type="number" min={0} max={365} error={e.payment_terms?.message} {...register('payment_terms')} />
        </div>
        <Input label="Address" {...register('address')} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label="City" {...register('city')} />
          <Input label="Country (ISO)" maxLength={2} placeholder="US" error={e.country?.message} {...register('country')} />
          <Select label="Invoice currency" placeholder="Company default" options={CURRENCIES.map((c) => ({ value: c, label: c }))} {...register('currency')} />
        </div>
        <Textarea label="Notes" rows={2} {...register('notes')} />
      </form>
    </Modal>
  )
}
