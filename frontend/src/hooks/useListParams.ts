import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'

/** Keeps list filters in the URL so they survive refresh and are shareable. */
export function useListParams<T extends Record<string, string>>(defaults: T) {
  const [params, setParams] = useSearchParams()

  const values = useMemo(() => {
    const out = { ...defaults } as Record<string, string>
    for (const key of Object.keys(defaults)) {
      const v = params.get(key)
      if (v !== null) out[key] = v
    }
    out.page = params.get('page') ?? '1'
    return out as T & { page: string }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  const set = useCallback(
    (patch: Partial<T & { page: string }>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          for (const [k, v] of Object.entries(patch)) {
            if (v === undefined || v === '' || v === (defaults as Record<string, string>)[k]) next.delete(k)
            else next.set(k, String(v))
          }
          if (!('page' in patch)) next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setParams, defaults],
  )

  return [values, set] as const
}
