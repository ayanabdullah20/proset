import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import type { CrosshairLook } from '../api'

export type Backdrop = 'wall' | 'dark' | 'sky'

export const BACKDROPS: { id: Backdrop; label: string }[] = [
  { id: 'wall', label: 'Light wall' },
  { id: 'dark', label: 'Dark corner' },
  { id: 'sky', label: 'Sky' }
]

const SCENES: Record<Backdrop, { fill: string; grid: string; gridMajor: string }> = {
  wall: { fill: 'url(#bench-wall)', grid: 'rgb(0 0 0 / 0.06)', gridMajor: 'rgb(0 0 0 / 0.14)' },
  dark: { fill: 'url(#bench-dark)', grid: 'rgb(255 255 255 / 0.04)', gridMajor: 'rgb(255 255 255 / 0.1)' },
  sky: { fill: 'url(#bench-sky)', grid: 'rgb(20 50 80 / 0.07)', gridMajor: 'rgb(20 50 80 / 0.16)' }
}

/** How a share code's look becomes in-game pixels (approximation at 1080p). */
export function reticlePixels(look: CrosshairLook) {
  if (look.pixels) {
    const p = look.pixels
    return { thickness: Math.max(1, p.thickness), length: Math.max(1, p.length), gap: Math.max(0, p.gap), outline: p.outline }
  }
  return {
    thickness: Math.max(1, Math.round(look.thickness * 2)),
    length: Math.max(1, Math.round(look.size * 2)),
    gap: Math.max(0, Math.floor(look.gap) + 5),
    outline: look.outline_enabled ? Math.max(1, Math.round(look.outline_thickness)) : 0
  }
}

interface Props {
  look: CrosshairLook | null
  backdrop: Backdrop
  /** Width/height in CSS pixels. */
  size?: number
  /** Screen pixels per in-game pixel. */
  zoom?: number
  /** Aim with the mouse and click to test fire. */
  interactive?: boolean
  /** Draw the pixel grid (off for tiny thumbnails). */
  grid?: boolean
  /** Put the crosshair on the lit 3D range instead of a flat backdrop (main app only). */
  scene3d?: boolean
}

/** The 3D range behind the crosshair. Three.js loads only when this first appears. */
function RangeCanvas({ size, backdrop, aim, shot }: { size: number; backdrop: Backdrop; aim: { x: number; y: number } | null; shot: { n: number; x: number; y: number } | null }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const range = useRef<import('../three/range').Range | null>(null)
  const [ready, setReady] = useState(false)
  const latest = useRef({ backdrop })
  latest.current.backdrop = backdrop

  useEffect(() => {
    let disposed = false
    import('../three/range').then(({ Range }) => {
      if (disposed || !canvas.current) return
      range.current = new Range(canvas.current, size, latest.current.backdrop)
      setReady(true)
    })
    return () => {
      disposed = true
      range.current?.dispose()
      range.current = null
    }
  }, [size])

  useEffect(() => range.current?.setBackdrop(backdrop), [backdrop, ready])
  useEffect(() => range.current?.setAim(aim ? aim.x : null, aim ? aim.y : 0), [aim, ready])
  useEffect(() => {
    if (shot) range.current?.fire(shot.x, shot.y)
  }, [shot])

  return (
    <canvas
      ref={canvas}
      width={size}
      height={size}
      aria-hidden
      className={`absolute inset-0 size-full transition-opacity duration-500 ${ready ? 'opacity-100' : 'opacity-0'}`}
    />
  )
}

interface Shot {
  id: number
  x: number
  y: number
}

/**
 * The crosshair on a zoomed pixel grid, against a chosen backdrop, so you can
 * judge both its shape (one grid square = one in-game pixel) and how well it
 * stands out. When interactive, the crosshair follows the mouse (snapped to
 * whole pixels, so its shape stays true) and a click fires a test shot.
 */
export function CrosshairPreview({ look, backdrop, size = 320, zoom = 9, interactive = false, grid = true, scene3d = false }: Props) {
  const half = size / zoom / 2
  const scene = SCENES[backdrop]
  const [aim, setAim] = useState<{ x: number; y: number } | null>(null)
  const [shots, setShots] = useState<Shot[]>([])
  const [kicks, setKicks] = useState(0)
  const [lastShot, setLastShot] = useState<{ n: number; x: number; y: number } | null>(null)
  const nextShot = useRef(0)
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])

  /** Mouse position in grid pixels from the centre, snapped and kept on the bench. */
  const toGrid = (e: MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const limit = Math.floor(half) - 2
    const clamp = (n: number) => Math.max(-limit, Math.min(limit, Math.round(n)))
    return {
      x: clamp(((e.clientX - box.left) / box.width) * 2 * half - half),
      y: clamp(((e.clientY - box.top) / box.height) * 2 * half - half)
    }
  }

  const fire = (e: MouseEvent<SVGSVGElement>) => {
    const at = toGrid(e)
    // A little spread, like a real first shot.
    const shot = { id: nextShot.current++, x: at.x + (Math.random() - 0.5) * 1.6, y: at.y + (Math.random() - 0.5) * 1.6 }
    setKicks((k) => k + 1)
    // On the 3D range the shot lands on the wall or a crate; on the flat backdrop it's drawn here.
    if (scene3d) {
      setLastShot({ n: shot.id, x: shot.x / half, y: shot.y / half })
      return
    }
    setShots((list) => [...list.slice(-5), shot])
    timers.current.push(window.setTimeout(() => setShots((list) => list.filter((s) => s.id !== shot.id)), 1700))
  }
  const offset = interactive && aim ? aim : { x: 0, y: 0 }
  // The aim as -1..1 on each axis, for the 3D range's camera.
  const aimOnRange = useMemo(() => (interactive && aim ? { x: aim.x / half, y: aim.y / half } : null), [interactive, aim, half])
  const lines = []
  for (let i = Math.ceil(-half); grid && i <= half; i++) {
    const major = i % 10 === 0
    lines.push(
      <line key={`v${i}`} x1={i} y1={-half} x2={i} y2={half} stroke={major ? scene.gridMajor : scene.grid} strokeWidth={1 / zoom} />,
      <line key={`h${i}`} x1={-half} y1={i} x2={half} y2={i} stroke={major ? scene.gridMajor : scene.grid} strokeWidth={1 / zoom} />
    )
  }

  let reticle = null
  if (look) {
    const px = reticlePixels(look)
    const t = px.thickness
    const h = t / 2
    const arms: [number, number, number, number][] = [
      [h + px.gap, -h, px.length, t], // right
      [-h - px.gap - px.length, -h, px.length, t], // left
      [-h, h + px.gap, t, px.length] // bottom
    ]
    // Hidden arms keep their slot (zero size) so they can animate back in.
    arms.push(look.t_style ? [-h, -h - px.gap, t, 0] : [-h, -h - px.gap - px.length, t, px.length]) // top
    arms.push(look.center_dot ? [-h, -h, t, t] : [0, 0, 0, 0]) // dot
    const o = px.outline
    reticle = (
      <g key={kicks} className={`reticle ${kicks ? 'reticle-kick' : ''}`}>
        {arms.map(([x, y, w, hgt], i) => (
          <rect key={`o${i}`} x={x - o} y={y - o} width={w && hgt ? w + 2 * o : 0} height={w && hgt ? hgt + 2 * o : 0} fill="#000" />
        ))}
        <g fill={`rgb(${look.red} ${look.green} ${look.blue})`} opacity={look.alpha_enabled ? look.alpha / 255 : 1}>
          {arms.map(([x, y, w, hgt], i) => (
            <rect key={i} x={x} y={y} width={w} height={hgt} />
          ))}
        </g>
      </g>
    )
  }

  const svg = (
    <svg
      width={size}
      height={size}
      viewBox={`${-half} ${-half} ${half * 2} ${half * 2}`}
      shapeRendering="crispEdges"
      className={`relative block ${scene3d ? '' : 'rounded-md'} ${interactive && look ? 'cursor-none' : ''}`}
      role="img"
      aria-label={look ? `${look.color} ${look.style} crosshair on a ${backdrop} backdrop` : 'No crosshair to preview'}
      onMouseMove={interactive && look ? (e) => setAim(toGrid(e)) : undefined}
      onMouseLeave={interactive ? () => setAim(null) : undefined}
      onMouseDown={interactive && look ? fire : undefined}
    >
      <defs>
        <radialGradient id="bench-wall" cx="40%" cy="35%" r="80%">
          <stop offset="0%" stopColor="#cfc7b6" />
          <stop offset="100%" stopColor="#9d9584" />
        </radialGradient>
        <radialGradient id="bench-dark" cx="50%" cy="40%" r="80%">
          <stop offset="0%" stopColor="#3a4048" />
          <stop offset="100%" stopColor="#1f2328" />
        </radialGradient>
        <linearGradient id="bench-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8fb9da" />
          <stop offset="100%" stopColor="#dbe8f0" />
        </linearGradient>
      </defs>
      {!scene3d && <rect x={-half} y={-half} width={half * 2} height={half * 2} fill={scene.fill} />}
      {lines}
      {shots.map((s) => (
        <g key={s.id} className="impact" shapeRendering="geometricPrecision">
          <circle cx={s.x} cy={s.y} r={0.9} fill="rgb(15 15 15 / 0.8)" />
          <circle cx={s.x} cy={s.y} r={1.3} fill="none" stroke="rgb(255 255 255 / 0.25)" strokeWidth={0.3} />
        </g>
      ))}
      <g
        style={{
          transform: `translate(${offset.x}px, ${offset.y}px)`,
          // Quick while aiming; a slower glide back to the centre.
          transition: `transform ${aim ? 70 : 260}ms ease-out`
        }}
      >
        {reticle}
      </g>
    </svg>
  )

  if (!scene3d) return svg
  return (
    <div className="chamfer relative shrink-0 bg-raised [--cut:14px]" style={{ width: size, height: size }}>
      <RangeCanvas size={size} backdrop={backdrop} aim={aimOnRange} shot={lastShot} />
      {svg}
    </div>
  )
}
