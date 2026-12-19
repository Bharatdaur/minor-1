import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cssColor, dayAt, progressAt } from '../../three/journey'

const WIDE = '(min-width: 64rem)'
const PLACE_KEY = 'ecoquest_place'

/** After a reload the browser may restore the scroll position before this page has its height, so keep our own copy. */
let reloaded = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload'
function restorePlace() {
  if (!reloaded) return
  reloaded = false
  try {
    const place = Number(sessionStorage.getItem(PLACE_KEY))
    if (place > 0) scrollTo({ top: place, behavior: 'instant' })
  } catch { /* storage blocked: start at the top */ }
}
function savePlace() {
  try { sessionStorage.setItem(PLACE_KEY, String(Math.round(scrollY))) } catch { /* storage blocked */ }
}

export function useWide() {
  const [wide, setWide] = useState(() => matchMedia(WIDE).matches)
  useEffect(() => {
    const query = matchMedia(WIDE)
    const update = () => setWide(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return wide
}

/**
 * Follows normal scrolling. Sky, sun and moon are written straight to the page and the camera reads `progress`,
 * so React renders only when the visitor reaches a different stop.
 */
export function useJourney(wide: boolean) {
  const root = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const sun = useRef<HTMLDivElement>(null)
  const moon = useRef<HTMLDivElement>(null)
  const stars = useRef<HTMLDivElement>(null)
  const progress = useRef(0)
  const [stop, setStop] = useState(0)

  // A layout effect, so listeners are gone before the elements are when leaving the page.
  useLayoutEffect(() => {
    let targets: number[] = []
    let width = 0
    let height = 0

    const paint = () => {
      const p = progressAt(targets, scrollY)
      progress.current = p
      const day = dayAt(p)
      const sky = cssColor(day.sky)
      root.current!.style.backgroundColor = sky
      stage.current!.style.backgroundColor = sky
      const place = (disc: HTMLDivElement, [x, y]: number[]) => {
        disc.style.transform = `translate(${(x! / 100) * width}px, ${(y! / 100) * height}px) translate(-50%, -50%)`
      }
      place(sun.current!, day.sunAt)
      place(moon.current!, day.moonAt)
      stars.current!.style.opacity = String(Math.max(0, day.night * 1.4 - 0.4))
      setStop(Math.round(p))
    }
    const measure = () => {
      width = stage.current!.clientWidth
      height = stage.current!.clientHeight
      targets = [...root.current!.querySelectorAll('[data-stop]')].map((section, i) => {
        const box = section.getBoundingClientRect()
        if (i === 0) return 0
        return scrollY + (wide ? box.top + box.height / 2 - height / 2 : box.top - height)
      })
      paint()
    }

    const observer = new ResizeObserver(measure)
    observer.observe(root.current!)
    observer.observe(stage.current!)
    addEventListener('scroll', paint, { passive: true })
    addEventListener('pagehide', savePlace)
    restorePlace()
    measure()
    return () => {
      observer.disconnect()
      removeEventListener('scroll', paint)
      removeEventListener('pagehide', savePlace)
    }
  }, [wide])

  return { root, stage, sun, moon, stars, progress, stop }
}
