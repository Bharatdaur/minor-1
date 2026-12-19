import { Component, lazy, Suspense, useEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { levelFor } from '../features/progress/levels'
import type { Snap, TapHandler } from '../three/IslandCanvas'
import type { Tree, World } from '../three/journey'

const IslandCanvas = lazy(() => import('../three/IslandCanvas'))

function deviceSuits3D() {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
  return (
    !matchMedia('(prefers-reduced-motion: reduce)').matches &&
    !nav.connection?.saveData &&
    (nav.deviceMemory ?? 8) > 2 &&
    (nav.hardwareConcurrency ?? 8) > 2 &&
    'WebGL2RenderingContext' in window
  )
}

/** Any failure in the 3D code or its download leaves the still image in place. */
class Boundary extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.onFail() }
  render() { return this.state.failed ? null : this.props.children }
}

type FrameProps = {
  world: World
  /** File name in public/island, shown until the 3D island is ready or when it can't run. */
  still: string
  label: string
  className?: string
  imageClassName?: string
  progress?: RefObject<number>
  beside?: boolean
  trees?: Tree[]
  onPlant?: (tree: Tree) => void
  onRain?: () => void
  snap?: RefObject<Snap | null>
  onLive?: (live: boolean) => void
}

/** A still image first; the 3D island replaces it once the page is idle and the device can run it. */
export function IslandFrame({ world, still, label, className = '', imageClassName = 'inset-0 size-full', onLive, ...scene }: FrameProps) {
  const box = useRef<HTMLDivElement>(null)
  const turn = useRef(0)
  const tap = useRef<TapHandler | null>(null)
  const drag = useRef<{ x: number; y: number; from: number; moved: boolean } | null>(null)
  const [mode, setMode] = useState<'still' | 'loading' | 'live'>('still')
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!deviceSuits3D()) return
    const hasIdle = 'requestIdleCallback' in window
    let idle = 0
    const begin = () => setMode('loading')
    const start = () => {
      idle = hasIdle ? requestIdleCallback(begin, { timeout: 2500 }) : Number(setTimeout(begin, 300))
    }
    if (document.readyState === 'complete') start()
    else addEventListener('load', start, { once: true })
    return () => {
      removeEventListener('load', start)
      if (hasIdle) cancelIdleCallback(idle)
      else clearTimeout(idle)
    }
  }, [])

  useEffect(() => {
    let onScreen = false
    const update = () => setVisible(onScreen && !document.hidden)
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? false
      update()
    })
    observer.observe(box.current!)
    document.addEventListener('visibilitychange', update)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  const change = (next: 'still' | 'live') => {
    setMode(next)
    onLive?.(next === 'live')
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (mode !== 'live' || event.button !== 0) return
    drag.current = { x: event.clientX, y: event.clientY, from: turn.current, moved: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    if (Math.hypot(event.clientX - d.x, event.clientY - d.y) > 6) d.moved = true
    if (d.moved) turn.current = d.from + (event.clientX - d.x) * 0.008
  }
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current && !drag.current.moved) tap.current?.(event.clientX, event.clientY)
    drag.current = null
  }

  return (
    <div
      ref={box}
      role="img"
      aria-label={label}
      data-mode={mode}
      data-trees={scene.trees?.length}
      data-showers={world.showers}
      className={`touch-pan-y select-none ${mode === 'live' ? 'cursor-grab active:cursor-grabbing' : ''} ${className}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { drag.current = null }}
    >
      {mode !== 'live' && (
        <img
          src={`/island/${still}.webp`}
          alt=""
          width={800}
          height={800}
          draggable={false}
          fetchPriority="high"
          className={`absolute object-contain ${imageClassName}`}
        />
      )}
      {mode !== 'still' && (
        <Boundary onFail={() => change('still')}>
          <Suspense>
            <div className={`absolute inset-0 ${mode === 'live' ? '' : 'opacity-0'}`}>
              <IslandCanvas
                {...scene}
                world={world}
                running={visible}
                turn={turn}
                tap={tap}
                onReady={() => change('live')}
                onFail={() => change('still')}
              />
            </div>
          </Suspense>
        </Boundary>
      )}
    </div>
  )
}

/** The island for a number of Eco Points, in a square. */
export function IslandView({ points, className = '', onLive }: { points: number; className?: string; onLive?: (live: boolean) => void }) {
  const level = levelFor(points)
  return (
    <IslandFrame
      world={{ points, stream: null, litter: false, lit: points >= 500, band: null }}
      still={level.id}
      onLive={onLive}
      label={`Floating island at ${level.name} level. ${level.island}.`}
      className={`relative aspect-square ${className}`}
    />
  )
}
