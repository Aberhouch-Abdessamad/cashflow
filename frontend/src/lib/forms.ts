import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'
import { ApiError } from './api'

/**
 * Maps Laravel validation errors (422) onto react-hook-form fields.
 * Returns true when at least one field error was applied.
 */
export function applyApiErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, fields?: string[]): boolean {
  if (!(error instanceof ApiError) || !Object.keys(error.errors).length) return false
  let applied = false
  for (const [key, messages] of Object.entries(error.errors)) {
    if (fields && !fields.includes(key.split('.')[0])) continue
    setError(key as Path<T>, { type: 'server', message: messages[0] })
    applied = true
  }
  return applied
}
