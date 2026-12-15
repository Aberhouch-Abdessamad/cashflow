import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

const base =
  'w-full rounded-lg border bg-surface text-sm text-ink placeholder:text-muted/70 transition-colors ' +
  'focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 focus:outline-none ' +
  'disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-muted'

const errorCls = 'border-danger-500 focus:border-danger-500 focus:ring-danger-500/10'

export interface FieldProps {
  label?: ReactNode
  error?: string
  hint?: ReactNode
  required?: boolean
  className?: string
  children: ReactNode
  htmlFor?: string
  action?: ReactNode
}

export function Field({ label, error, hint, required, className, children, htmlFor, action }: FieldProps) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {(label || action) && (
        <div className="flex items-center justify-between gap-2">
          {label && (
            <label htmlFor={htmlFor} className="text-sm font-medium text-ink-2">
              {label}
              {required && <span className="ml-0.5 text-danger-600">*</span>}
            </label>
          )}
          {action}
        </div>
      )}
      {children}
      {error ? <p className="text-xs font-medium text-danger-600">{error}</p> : hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  )
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: ReactNode
  error?: string
  hint?: ReactNode
  leading?: ReactNode
  trailing?: ReactNode
  containerClassName?: string
  /** Element shown at the right of the label row (e.g. a "Forgot password?" link). */
  action?: ReactNode
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, leading, trailing, className, containerClassName, id, required, action, ...props },
  ref,
) {
  const autoId = useId()
  const inputId = id ?? autoId
  const input = (
    <div className="relative">
      {leading && <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted">{leading}</div>}
      <input
        ref={ref}
        id={inputId}
        required={required}
        aria-invalid={!!error || undefined}
        className={cn(base, 'h-10 px-3', leading && 'pl-9', trailing && 'pr-10', error && errorCls, className)}
        {...props}
      />
      {trailing && <div className="absolute inset-y-0 right-0 flex items-center pr-3 text-sm text-muted">{trailing}</div>}
    </div>
  )
  if (!label && !error && !hint && !action) return <div className={containerClassName}>{input}</div>
  return (
    <Field label={label} error={error} hint={hint} required={required} htmlFor={inputId} className={containerClassName} action={action}>
      {input}
    </Field>
  )
})

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: ReactNode
  error?: string
  hint?: ReactNode
  containerClassName?: string
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, error, hint, className, containerClassName, id, rows = 3, required, ...props },
  ref,
) {
  const autoId = useId()
  const inputId = id ?? autoId
  return (
    <Field label={label} error={error} hint={hint} required={required} htmlFor={inputId} className={containerClassName}>
      <textarea ref={ref} id={inputId} rows={rows} className={cn(base, 'px-3 py-2', error && errorCls, className)} {...props} />
    </Field>
  )
})

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: ReactNode
  error?: string
  hint?: ReactNode
  options?: { value: string | number; label: string; disabled?: boolean }[]
  placeholder?: string
  containerClassName?: string
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, error, hint, options, placeholder, className, containerClassName, children, id, required, ...props },
  ref,
) {
  const autoId = useId()
  const inputId = id ?? autoId
  const select = (
    <div className="relative">
      <select
        ref={ref}
        id={inputId}
        required={required}
        aria-invalid={!!error || undefined}
        className={cn(base, 'h-10 appearance-none pr-9 pl-3', error && errorCls, className)}
        {...props}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options?.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" />
    </div>
  )
  if (!label && !error && !hint) return <div className={containerClassName}>{select}</div>
  return (
    <Field label={label} error={error} hint={hint} required={required} htmlFor={inputId} className={containerClassName}>
      {select}
    </Field>
  )
})

export const Checkbox = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label?: ReactNode; description?: ReactNode }>(
  function Checkbox({ label, description, className, ...props }, ref) {
    return (
      <label className={cn('flex cursor-pointer items-start gap-3', className)}>
        <input
          ref={ref}
          type="checkbox"
          className="mt-0.5 size-4 shrink-0 cursor-pointer rounded border-line text-primary-600 accent-primary-600 focus:ring-primary-500"
          {...props}
        />
        {(label || description) && (
          <span className="text-sm">
            {label && <span className="font-medium text-ink">{label}</span>}
            {description && <span className="block text-muted">{description}</span>}
          </span>
        )}
      </label>
    )
  },
)

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label?: ReactNode
  description?: ReactNode
  disabled?: boolean
}) {
  return (
    <label className={cn('flex items-center justify-between gap-4', disabled ? 'opacity-60' : 'cursor-pointer')}>
      {(label || description) && (
        <span className="text-sm">
          {label && <span className="font-medium text-ink">{label}</span>}
          {description && <span className="block text-muted">{description}</span>}
        </span>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-primary-500',
          checked ? 'bg-primary-600' : 'bg-navy-200 dark:bg-navy-700',
        )}
      >
        <span className={cn('inline-block size-5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-5.5' : 'translate-x-0.5')} />
      </button>
    </label>
  )
}

/** Money input: keeps the value as a string, restricts to digits and two decimals. */
export const MoneyInput = forwardRef<HTMLInputElement, InputProps & { currency?: string; allowNegative?: boolean }>(function MoneyInput(
  { currency, allowNegative, onChange, ...props },
  ref,
) {
  return (
    <Input
      ref={ref}
      inputMode="decimal"
      autoComplete="off"
      placeholder="0.00"
      trailing={currency}
      className="tabular text-right"
      onChange={(e) => {
        const pattern = allowNegative ? /^-?\d*(\.\d{0,2})?$/ : /^\d*(\.\d{0,2})?$/
        const v = e.target.value.replace(/,/g, '')
        if (v === '' || pattern.test(v)) {
          e.target.value = v
          e.target.dataset.prev = v
          onChange?.(e)
        } else {
          // Reject the keystroke: restore the last valid value (works for controlled and uncontrolled inputs).
          e.target.value = e.target.dataset.prev ?? ''
        }
      }}
      {...props}
    />
  )
})
