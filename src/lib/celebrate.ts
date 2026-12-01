/**
 * Lightweight confetti, no dependencies. Draws on a temporary full-screen
 * canvas that ignores clicks and removes itself when the pieces have fallen.
 * Does nothing when the user prefers reduced motion.
 */

const COLORS = ['#0E9C83', '#3DA491', '#F2703F', '#D99A0B', '#6A4CE2', '#E35D8E', '#2F7FD8']

interface Piece {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  rot: number
  vr: number
  shape: 'rect' | 'circle'
  life: number
}

export function celebrate({
  intensity = 'big',
  origin,
}: {
  intensity?: 'small' | 'big'
  /** Viewport coordinates as 0–1 fractions. Default: centre-top for big, bottom-right for small. */
  origin?: { x: number; y: number }
} = {}) {
  if (typeof window === 'undefined') return
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

  const canvas = document.createElement('canvas')
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = window.innerWidth
  const h = window.innerHeight
  canvas.width = w * dpr
  canvas.height = h * dpr
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    width: `${w}px`,
    height: `${h}px`,
    pointerEvents: 'none',
    zIndex: '9999',
  } as CSSStyleDeclaration)
  canvas.setAttribute('aria-hidden', 'true')
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    canvas.remove()
    return
  }
  ctx.scale(dpr, dpr)

  const big = intensity === 'big'
  const o = origin ?? (big ? { x: 0.5, y: 0.25 } : { x: 0.85, y: 0.9 })
  const count = big ? 160 : 60
  const pieces: Piece[] = []

  const spawn = (ox: number, oy: number, n: number, spread: number, power: number, angleBias: number) => {
    for (let i = 0; i < n; i++) {
      const angle = angleBias + (Math.random() - 0.5) * spread
      const speed = power * (0.55 + Math.random() * 0.6)
      pieces.push({
        x: ox,
        y: oy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 5 + Math.random() * 6,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.3,
        shape: Math.random() < 0.7 ? 'rect' : 'circle',
        life: 0,
      })
    }
  }

  if (big) {
    // Two side cannons plus a centre burst.
    spawn(0, h * 0.7, count * 0.3, 0.9, 16, -Math.PI / 3)
    spawn(w, h * 0.7, count * 0.3, 0.9, 16, (-2 * Math.PI) / 3)
    spawn(w * o.x, h * o.y, count * 0.4, Math.PI * 2, 9, 0)
  } else {
    spawn(w * o.x, h * o.y, count, 1.3, 11, -Math.PI / 2)
  }

  const gravity = 0.32
  const drag = 0.985
  const maxLife = big ? 190 : 120
  let raf = 0

  const frame = () => {
    ctx.clearRect(0, 0, w, h)
    let alive = 0
    for (const p of pieces) {
      p.life++
      p.vx *= drag
      p.vy = p.vy * drag + gravity
      p.x += p.vx
      p.y += p.vy
      p.rot += p.vr
      if (p.y > h + 20 || p.life > maxLife) continue
      alive++
      const fade = p.life > maxLife - 40 ? (maxLife - p.life) / 40 : 1
      ctx.save()
      ctx.globalAlpha = Math.max(0, fade)
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      ctx.fillStyle = p.color
      if (p.shape === 'rect') {
        // Flip effect: squash width as it tumbles.
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size * Math.abs(Math.cos(p.rot * 2)), p.size / 2)
      } else {
        ctx.beginPath()
        ctx.arc(0, 0, p.size / 3, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }
    if (alive > 0) raf = requestAnimationFrame(frame)
    else {
      cancelAnimationFrame(raf)
      canvas.remove()
    }
  }
  raf = requestAnimationFrame(frame)
}

/** Run `fn` only the first time `key` is seen on this device. */
export function once(key: string, fn: () => void) {
  try {
    if (localStorage.getItem(key)) return
    localStorage.setItem(key, '1')
  } catch {
    // Storage blocked: better to skip than to repeat on every visit.
    return
  }
  fn()
}
