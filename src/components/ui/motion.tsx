import { useEffect, useRef, useState } from 'react'

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)

/**
 * Animates a number toward `target`. The first render counts up from 0;
 * later changes (e.g. switching This week → This month) glide from the
 * previous value. Instant when the user prefers reduced motion.
 */
export function useCountUp(target: number, duration = 750): number {
  const [value, setValue] = useState(() => (prefersReducedMotion() ? target : 0))
  const fromRef = useRef(value)
  const valueRef = useRef(value)
  valueRef.current = value

  useEffect(() => {
    if (!Number.isFinite(target)) return
    if (prefersReducedMotion() || duration <= 0) {
      setValue(target)
      return
    }
    fromRef.current = valueRef.current
    const from = fromRef.current
    if (from === target) return
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      setValue(from + (target - from) * easeOutCubic(t))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])

  return value
}

/**
 * A number that counts up. `decimals` keeps fractional values (e.g. 27.3);
 * otherwise it rounds and adds thousands separators.
 */
export function CountUp({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  duration,
}: {
  value: number
  decimals?: number
  prefix?: string
  suffix?: string
  duration?: number
}) {
  const v = useCountUp(value, duration)
  const text =
    decimals > 0
      ? v.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
      : Math.round(v).toLocaleString()
  return (
    <span className="tabular-nums" aria-label={`${prefix}${decimals > 0 ? value.toFixed(decimals) : value.toLocaleString()}${suffix}`}>
      <span aria-hidden="true">
        {prefix}
        {text}
        {suffix}
      </span>
    </span>
  )
}
