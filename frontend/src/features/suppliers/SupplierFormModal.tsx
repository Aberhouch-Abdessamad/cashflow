import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Truck } from 'lucide-react'
import { Button, Input, Modal, Textarea } from '@/components/ui'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { useToast } from '@/context/ToastContext'
import type { Supplier } from '@/types'

const FIELDS = ['name', 'email', 'phone', 'contact_person', 'tax_number', 'address', 'city', 'country', 'bank_details', 'notes'] as const
type Values = Record<(typeof FIELDS)[number], string>

export function SupplierFormModal({ open, onClose, supplier, onSaved }: { open: boolean; onClose: () => void; supplier?: Supplier | null; onSaved?: (s: Supplier) => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const { register, handleSubmit, reset, setError, formState } = useForm<Values>()

  useEffect(() => {
    if (open) reset(Object.fromEntries(FIELDS.map((f) => [f, (supplier?.[f] as string | null) ?? ''])) as Values)
  }, [open, supplier, reset])

  const mutation = useMutation({
    mutationFn: (v: Values) => {
      const body = Object.fromEntries(Object.entries(v).map(([k, val]) => [k, val === '' ? null : val]))
      if (body.country) body.country = String(body.country).toUpperCase()
      return supplier ? api.put<Supplier>(`/suppliers/${supplier.id}`, body) : api.post<Supplier>('/suppliers', body)
    },
    onSuccess: (r) => {
      toast.success(r.message ?? 'Saved')
      void qc.invalidateQueries({ queryKey: ['suppliers'] })
      void qc.invalidateQueries({ queryKey: ['supplier'] })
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
      icon={<Truck className="size-5" />}
      title={supplier ? 'Edit supplier' : 'New supplier'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={mutation.isPending} onClick={handleSubmit((v) => mutation.mutate(v))}>{supplier ? 'Save changes' : 'Create supplier'}</Button>
        </>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit((v) => mutation.mutate(v))}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Name" required error={e.name?.message} {...register('name', { required: 'Enter a name' })} />
          <Input label="Contact person" {...register('contact_person')} />
          <Input label="Email" type="email" error={e.email?.message} {...register('email')} />
          <Input label="Phone" {...register('phone')} />
          <Input label="Tax ID" {...register('tax_number')} />
          <Input label="Bank details" placeholder="IBAN / account" {...register('bank_details')} />
        </div>
        <Input label="Address" {...register('address')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="City" {...register('city')} />
          <Input label="Country (ISO)" maxLength={2} error={e.country?.message} {...register('country')} />
        </div>
        <Textarea label="Notes" rows={2} {...register('notes')} />
      </form>
    </Modal>
  )
}
