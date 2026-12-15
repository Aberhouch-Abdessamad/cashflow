import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useReducedMotion } from './Mockups'

/**
 * Laid back in perspective when it enters the viewport, rising flat as it scrolls
 * towards the centre of the screen.
 */
export function ScrollTilt({ children, from = 28, className }: { children: ReactNode; from?: number; className?: string }) {
  const reduced = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const [p, setP] = useState(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      setP(1)
      return
    }
    let raf = 0
    const update = () => {
      raf = 0
      const el = ref.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const vh = window.innerHeight
      // 0 when the top sits at the bottom 85% of the viewport, 1 when it reaches 15%
      const progress = (vh * 0.85 - r.top) / (vh * 0.7)
      setP(Math.max(0, Math.min(1, progress)))
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [reduced])

  const eased = 1 - Math.pow(1 - p, 3)
  return (
    <div ref={ref} className={className} style={{ perspective: '1800px' }}>
      <div
        style={{
          transform: `rotateX(${from * (1 - eased)}deg) translateY(${(1 - eased) * 40}px) scale(${0.92 + 0.08 * eased})`,
          transformOrigin: '50% 0%',
          transformStyle: 'preserve-3d',
        }}
      >
        {children}
      </div>
    </div>
  )
}
