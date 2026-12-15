import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, Trash2, UserPlus } from 'lucide-react'
import { api } from '@/lib/api'
import { applyApiErrors } from '@/lib/forms'
import { formatMoney } from '@/lib/format'
import { addDays, isoDate } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { useCustomerOptions } from '@/hooks/useLookups'
import { Button, Card, CardHeader, ErrorState, Input, PageLoader, Select, Textarea } from '@/components/ui'
import { PageHeader } from '@/components/shared'
import { CustomerFormModal } from '@/features/customers/CustomerFormModal'
import type { Invoice } from '@/types'

const decimal = (max: number) => z.string().trim().regex(new RegExp(`^\\d{1,13}(\\.\\d{1,${max}})?$`), 'Invalid number')
const rate = z.string().trim().regex(/^\d{1,3}(\.\d{1,2})?$/, 'Invalid rate').refine((v) => Number(v) <= 100, 'Max 100').or(z.literal(''))

const schema = z
  .object({
    customer_id: z.string().min(1, 'Choose a customer'),
    issue_date: z.string().min(1),
    due_date: z.string().min(1),
    reference: z.string().max(100).optional(),
    discount_type: z.enum(['', 'percent', 'fixed']),
    discount_value: z.string().regex(/^\d{0,13}(\.\d{1,2})?$/, 'Invalid amount').optional(),
    notes: z.string().max(2000).optional(),
    terms: z.string().max(4000).optional(),
    items: z
      .array(
        z.object({
          description: z.string().trim().min(1, 'Required').max(255),
          quantity: decimal(3).refine((v) => !/^0*(\.0*)?$/.test(v), '> 0'),
          unit_price: decimal(2),
          discount_rate: rate,
          tax_rate: rate,
        }),
      )
      .min(1, 'Add at least one line'),
  })
  .refine((d) => d.due_date >= d.issue_date, { path: ['due_date'], message: 'Due date must be on or after the issue date' })
type Values = z.infer<typeof schema>

interface Preview {
  items: { line_total: string; line_tax: string }[]
  subtotal: string
  discount_total: string
  tax_total: string
  total: string
}

const emptyItem = (tax = '0') => ({ description: '', quantity: '1', unit_price: '', discount_rate: '', tax_rate: tax })

export default function InvoiceEditorPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const editing = !!id
  const { company } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [newCustomer, setNewCustomer] = useState(false)
  const { data: customers } = useCustomerOptions()
  const existing = useQuery({ queryKey: ['invoice', id], queryFn: () => api.get<Invoice>(`/invoices/${id}`), enabled: editing })

  const defaultTax = company?.default_tax_rate && company.default_tax_rate !== '0.00' ? company.default_tax_rate : ''
  const { register, control, handleSubmit, reset, setValue, setError, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      customer_id: params.get('customer') ?? '',
      issue_date: isoDate(),
      due_date: isoDate(addDays(new Date(), company?.default_payment_terms ?? 30)),
      reference: '',
      discount_type: '',
      discount_value: '',
      notes: company?.invoice_notes ?? '',
      terms: company?.invoice_terms ?? '',
      items: [emptyItem(defaultTax)],
    },
  })
  const { fields, append, remove } = useFieldArray({ control, name: 'items' })

  useEffect(() => {
    const inv = existing.data
    if (!inv) return
    if (!inv.is_editable) {
      toast.info('Only draft invoices can be edited')
      navigate(`/app/invoices/${inv.id}`, { replace: true })
      return
    }
    reset({
      customer_id: String(inv.customer?.id ?? ''),
      issue_date: inv.issue_date,
      due_date: inv.due_date,
      reference: inv.reference ?? '',
      discount_type: inv.discount_type ?? '',
      discount_value: inv.discount_type ? inv.discount_value : '',
      notes: inv.notes ?? '',
      terms: inv.terms ?? '',
      items: (inv.items ?? []).map((i) => ({
        description: i.description,
        quantity: i.quantity.replace(/\.?0+$/, ''),
        unit_price: i.unit_price,
        discount_rate: i.discount_rate === '0.00' ? '' : i.discount_rate,
        tax_rate: i.tax_rate === '0.00' ? '' : i.tax_rate,
      })),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing.data])

  // Live totals computed by the server (no client-side money arithmetic).
  const watched = useWatch({ control })
  const previewInput = useMemo(() => {
    // Every line is sent (invalid values as 0) so preview indices match the form rows.
    const num = (v: string | undefined, re: RegExp) => (v && re.test(v) ? v : '0')
    const items = (watched.items ?? []).map((i) => ({
      quantity: num(i?.quantity, /^\d{1,9}(\.\d{1,3})?$/),
      unit_price: num(i?.unit_price, /^\d{1,13}(\.\d{1,2})?$/),
      discount_rate: num(i?.discount_rate, /^\d{1,3}(\.\d{1,2})?$/),
      tax_rate: num(i?.tax_rate, /^\d{1,3}(\.\d{1,2})?$/),
    }))
    return JSON.stringify({ items, discount_type: watched.discount_type || null, discount_value: watched.discount_value || '0' })
  }, [watched])
  const [debounced, setDebounced] = useState(previewInput)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(previewInput), 350)
    return () => clearTimeout(t)
  }, [previewInput])
  const preview = useQuery({
    queryKey: ['invoice-preview', debounced],
    queryFn: () => api.post<Preview>('/invoices/preview', JSON.parse(debounced)).then((r) => r.data),
    enabled: JSON.parse(debounced).items.length > 0,
    placeholderData: (p) => p,
    staleTime: Infinity,
  })

  const customer = customers?.find((c) => String(c.id) === watched.customer_id)
  const currency = customer?.currency || company?.currency

  const save = useMutation({
    mutationFn: (v: Values) => {
      const body = {
        ...v,
        discount_type: v.discount_type || null,
        discount_value: v.discount_type ? v.discount_value || '0' : '0',
        items: v.items.map((i) => ({ ...i, discount_rate: i.discount_rate || '0', tax_rate: i.tax_rate || '0' })),
      }
      return editing ? api.put<Invoice>(`/invoices/${id}`, body) : api.post<Invoice>('/invoices', body)
    },
    onSuccess: (r) => {
      toast.success(r.message ?? 'Invoice saved')
      void qc.invalidateQueries({ queryKey: ['invoices'] })
      void qc.invalidateQueries({ queryKey: ['invoice'] })
      navigate(`/app/invoices/${r.data.id}`)
    },
    onError: (e) => {
      if (!applyApiErrors(e, setError)) toast.error(e)
    },
  })

  if (editing && existing.isLoading) return <PageLoader />
  if (editing && existing.error) return <Card><ErrorState error={existing.error} /></Card>

  const e = formState.errors
  const p = preview.data
  const numCls = 'h-9 w-full rounded-md border border-line bg-surface px-2 text-right text-sm tabular text-ink focus:border-primary-500 focus:ring-2 focus:ring-primary-500/10 focus:outline-none'

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Invoices', to: '/app/invoices' }, { label: editing ? existing.data?.number ?? 'Edit' : 'New invoice' }]}
        title={editing ? `Edit ${existing.data?.number ?? 'invoice'}` : 'New invoice'}
        description="Totals are calculated by FLOWCASH — taxes and discounts are applied server-side."
        actions={
          <>
            <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
            <Button loading={save.isPending} onClick={handleSubmit((v) => save.mutate(v))}>{editing ? 'Save draft' : 'Create draft'}</Button>
          </>
        }
      />
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Customer & dates" />
            <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <Select
                  label="Customer"
                  required
                  placeholder="Select customer"
                  options={(customers ?? []).map((c) => ({ value: String(c.id), label: c.name }))}
                  error={e.customer_id?.message}
                  {...register('customer_id', {
                    onChange: (ev) => {
                      const c = customers?.find((x) => String(x.id) === ev.target.value)
                      if (c?.payment_terms != null) {
                        const issue = (document.querySelector('input[name="issue_date"]') as HTMLInputElement | null)?.value || isoDate()
                        setValue('due_date', isoDate(addDays(new Date(issue + 'T00:00:00'), c.payment_terms)))
                      }
                    },
                  })}
                />
                <button type="button" onClick={() => setNewCustomer(true)} className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:underline">
                  <UserPlus className="size-3.5" /> New customer
                </button>
              </div>
              <Input label="Issue date" type="date" required {...register('issue_date')} />
              <Input label="Due date" type="date" required error={e.due_date?.message} {...register('due_date')} />
              <Input label="Reference / PO" containerClassName="sm:col-span-2" {...register('reference')} />
            </div>
          </Card>

          <Card>
            <CardHeader title="Line items" description={currency ? `Amounts in ${currency}` : undefined} />
            <div className="scrollbar-thin overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b border-line bg-surface-2/70 text-xs font-semibold text-muted uppercase">
                    <th className="px-4 py-2.5 text-left">Description</th>
                    <th className="w-24 px-2 py-2.5 text-right">Qty</th>
                    <th className="w-32 px-2 py-2.5 text-right">Unit price</th>
                    <th className="w-20 px-2 py-2.5 text-right">Disc %</th>
                    <th className="w-20 px-2 py-2.5 text-right">Tax %</th>
                    <th className="w-32 px-4 py-2.5 text-right">Amount</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {fields.map((field, idx) => {
                    const ie = e.items?.[idx]
                    return (
                      <tr key={field.id} className="align-top">
                        <td className="px-4 py-2.5">
                          <input {...register(`items.${idx}.description`)} placeholder="Item or service" className={`${numCls} text-left ${ie?.description ? 'border-danger-500' : ''}`} />
                        </td>
                        <td className="px-2 py-2.5"><input inputMode="decimal" {...register(`items.${idx}.quantity`)} className={`${numCls} ${ie?.quantity ? 'border-danger-500' : ''}`} /></td>
                        <td className="px-2 py-2.5"><input inputMode="decimal" placeholder="0.00" {...register(`items.${idx}.unit_price`)} className={`${numCls} ${ie?.unit_price ? 'border-danger-500' : ''}`} /></td>
                        <td className="px-2 py-2.5"><input inputMode="decimal" placeholder="0" {...register(`items.${idx}.discount_rate`)} className={`${numCls} ${ie?.discount_rate ? 'border-danger-500' : ''}`} /></td>
                        <td className="px-2 py-2.5"><input inputMode="decimal" placeholder="0" {...register(`items.${idx}.tax_rate`)} className={`${numCls} ${ie?.tax_rate ? 'border-danger-500' : ''}`} /></td>
                        <td className="px-4 py-2.5 text-right font-medium text-ink tabular">
                          <span className="inline-block pt-2">{p?.items[idx] ? formatMoney(p.items[idx].line_total) : '—'}</span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <button type="button" onClick={() => fields.length > 1 && remove(idx)} disabled={fields.length === 1} className="mt-1 rounded-md p-1.5 text-muted hover:bg-danger-50 hover:text-danger-600 disabled:opacity-30" aria-label="Remove line">
                            <Trash2 className="size-4" />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="border-t border-line px-4 py-3">
              <Button type="button" size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => append(emptyItem(defaultTax))}>
                Add line
              </Button>
              {e.items?.root?.message && <p className="mt-1 text-xs text-danger-600">{e.items.root.message}</p>}
            </div>
          </Card>

          <Card>
            <CardHeader title="Notes & terms" description="Shown on the invoice PDF" />
            <div className="grid gap-4 p-5 md:grid-cols-2">
              <Textarea label="Notes to customer" rows={4} {...register('notes')} />
              <Textarea label="Terms & conditions" rows={4} {...register('terms')} />
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="sticky top-24">
            <CardHeader title="Summary" action={preview.isFetching && <Loader2 className="size-4 animate-spin text-muted" />} />
            <div className="space-y-4 p-5">
              <div className="grid grid-cols-2 gap-3">
                <Select label="Invoice discount" options={[{ value: '', label: 'None' }, { value: 'percent', label: 'Percent %' }, { value: 'fixed', label: 'Fixed amount' }]} {...register('discount_type')} />
                <Input label="Value" inputMode="decimal" disabled={!watched.discount_type} error={e.discount_value?.message} {...register('discount_value')} />
              </div>
              <dl className="space-y-2.5 border-t border-line pt-4 text-sm">
                <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="font-medium text-ink tabular">{formatMoney(p?.subtotal, currency)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Discounts</dt><dd className="font-medium text-ink tabular">−{formatMoney(p?.discount_total, currency)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Tax</dt><dd className="font-medium text-ink tabular">{formatMoney(p?.tax_total, currency)}</dd></div>
                <div className="flex justify-between border-t border-line pt-3 text-base"><dt className="font-semibold text-ink">Total</dt><dd className="font-bold text-ink tabular">{formatMoney(p?.total, currency)}</dd></div>
              </dl>
              <p className="text-xs text-muted">Saved as a draft. Send or finalize it from the invoice page to start collecting payments.</p>
              <Button type="submit" className="w-full" loading={save.isPending}>{editing ? 'Save draft' : 'Create draft'}</Button>
            </div>
          </Card>
        </div>
      </form>
      <CustomerFormModal open={newCustomer} onClose={() => setNewCustomer(false)} onSaved={(c) => { void qc.invalidateQueries({ queryKey: ['customers', 'options'] }); setTimeout(() => setValue('customer_id', String(c.id)), 300) }} />
    </>
  )
}
