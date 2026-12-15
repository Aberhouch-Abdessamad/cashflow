import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle } from 'lucide-react'
import { api, ApiError, toFormData } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { isoDate, MONEY_REGEX } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { useCategories, useDepartments, useSupplierOptions } from '@/hooks/useLookups'
import { Button, Card, CardHeader, ConfirmDialog, ErrorState, Input, MoneyInput, PageLoader, Select, Textarea } from '@/components/ui'
import { FileDropzone, PageHeader } from '@/components/shared'
import type { Expense } from '@/types'

const schema = z.object({
  title: z.string().trim().min(2, 'Describe the expense').max(150),
  amount: z.string().regex(MONEY_REGEX, 'Enter a valid amount').refine((v) => !/^0*(\.0*)?$/.test(v), 'Amount must be greater than zero'),
  tax_amount: z.string().regex(MONEY_REGEX, 'Invalid amount').or(z.literal('')),
  expense_date: z.string().min(1, 'Choose a date'),
  due_date: z.string().optional(),
  supplier_id: z.string().optional(),
  category_id: z.string().optional(),
  department_id: z.string().optional(),
  vendor_invoice_number: z.string().max(64).optional(),
  description: z.string().max(2000).optional(),
})
type Values = z.infer<typeof schema>

export default function ExpenseFormPage() {
  const { id } = useParams()
  const editing = !!id
  const { company } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [files, setFiles] = useState<File[]>([])
  const [duplicate, setDuplicate] = useState<{ message: string; values: Values } | null>(null)
  const { data: suppliers } = useSupplierOptions()
  const { data: categories } = useCategories('expense')
  const { data: departments } = useDepartments()
  const existing = useQuery({ queryKey: ['expense', id], queryFn: () => api.get<Expense>(`/expenses/${id}`), enabled: editing })

  const { register, handleSubmit, reset, setError, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { title: '', amount: '', tax_amount: '', expense_date: isoDate(), due_date: '', supplier_id: '', category_id: '', department_id: '', vendor_invoice_number: '', description: '' },
  })

  useEffect(() => {
    const x = existing.data
    if (!x) return
    reset({
      title: x.title,
      amount: x.amount,
      tax_amount: x.tax_amount === '0.00' ? '' : x.tax_amount,
      expense_date: x.expense_date,
      due_date: x.due_date ?? '',
      supplier_id: x.supplier ? String(x.supplier.id) : '',
      category_id: x.category ? String(x.category.id) : '',
      department_id: x.department ? String(x.department.id) : '',
      vendor_invoice_number: x.vendor_invoice_number ?? '',
      description: x.description ?? '',
    })
  }, [existing.data, reset])

  const save = useMutation({
    mutationFn: ({ v, confirm }: { v: Values; confirm?: boolean }) => {
      const payload = { ...v, receipts: files, confirm_duplicate: confirm || undefined }
      if (editing) {
        const fd = toFormData(payload)
        fd.append('_method', 'PUT')
        return api.post<Expense>(`/expenses/${id}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
      }
      return api.post<Expense>('/expenses', toFormData(payload), { headers: { 'Content-Type': 'multipart/form-data' } })
    },
    onSuccess: (r) => {
      toast.success(r.message ?? 'Expense saved')
      void qc.invalidateQueries({ queryKey: ['expenses'] })
      void qc.invalidateQueries({ queryKey: ['expense'] })
      void qc.invalidateQueries({ queryKey: ['dashboard'] })
      navigate(`/app/expenses/${r.data.id}`)
    },
    onError: (e, vars) => {
      if (e instanceof ApiError && e.status === 409 && e.errors.duplicate) {
        if (/Confirm/i.test(e.message)) setDuplicate({ message: e.message, values: vars.v })
        else setError('vendor_invoice_number', { message: e.message })
        return
      }
      if (!applyApiErrors(e, setError)) toast.error(e)
    },
  })

  if (editing && existing.isLoading) return <PageLoader />
  if (editing && (existing.error || (existing.data && !existing.data.can?.update))) {
    return <Card><ErrorState error={existing.error ?? new Error('Only your own pending expenses can be edited.')} /></Card>
  }

  const e = formState.errors
  const submit = handleSubmit((v) => save.mutate({ v }))

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Expenses', to: '/app/expenses' }, { label: editing ? existing.data?.reference ?? 'Edit' : 'New expense' }]}
        title={editing ? 'Edit expense request' : 'Submit an expense'}
        description="Your request goes to an approver. Once approved, finance pays it and it is recorded in the ledger."
      />
      <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card>
          <CardHeader title="Expense details" />
          <div className="space-y-4 p-5">
            <Input label="Title" required placeholder="e.g. Client lunch — Acme" error={e.title?.message} {...register('title')} />
            <div className="grid gap-4 sm:grid-cols-3">
              <MoneyInput label="Amount" required currency={company?.currency} error={e.amount?.message} {...register('amount')} />
              <MoneyInput label="Tax included" currency={company?.currency} error={e.tax_amount?.message} {...register('tax_amount')} />
              <Input label="Expense date" type="date" max={isoDate()} required error={e.expense_date?.message} {...register('expense_date')} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Supplier" placeholder="None" options={(suppliers ?? []).map((s) => ({ value: String(s.id), label: s.name }))} {...register('supplier_id')} />
              <Input label="Supplier invoice number" hint="Prevents the same bill being submitted twice" error={e.vendor_invoice_number?.message} {...register('vendor_invoice_number')} />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Select label="Category" placeholder="Uncategorized" options={(categories ?? []).map((c) => ({ value: String(c.id), label: c.name }))} {...register('category_id')} />
              <Select label="Department" placeholder="None" options={(departments ?? []).map((d) => ({ value: String(d.id), label: d.name }))} {...register('department_id')} />
              <Input label="Payment due" type="date" {...register('due_date')} />
            </div>
            <Textarea label="Description / justification" rows={3} {...register('description')} />
          </div>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Receipts" description="Attach proof of purchase" />
            <div className="p-5">
              <FileDropzone files={files} onChange={setFiles} label="Upload receipts" />
              {editing && !!existing.data?.attachments?.length && <p className="mt-3 text-xs text-muted">{existing.data.attachments.length} file(s) already attached.</p>}
            </div>
          </Card>
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => navigate(-1)}>Cancel</Button>
            <Button type="submit" className="flex-1" loading={save.isPending}>{editing ? 'Save changes' : 'Submit for approval'}</Button>
          </div>
        </div>
      </form>
      <ConfirmDialog
        open={!!duplicate}
        onClose={() => setDuplicate(null)}
        tone="primary"
        title="Possible duplicate"
        description={<span className="flex gap-3"><AlertTriangle className="size-5 shrink-0 text-warning-600" />{duplicate?.message}</span>}
        confirmLabel="Submit anyway"
        loading={save.isPending}
        onConfirm={() => {
          if (duplicate) save.mutate({ v: duplicate.values, confirm: true })
          setDuplicate(null)
        }}
      />
    </>
  )
}
