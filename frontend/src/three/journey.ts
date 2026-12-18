// The camera path and time of day for the landing page. Plain numbers with no three.js import,
// so the page can use it before (or without) the 3D code.

export type RGB = [number, number, number]

/** What the visitor's choices have done to the island. */
export type World = {
  points: number
  /** true or false overrides the stream; null lets Eco Points decide. */
  stream: boolean | null
  litter: boolean
  lit: boolean
  /** Soil layer to highlight, 0 at the top. */
  band: number | null
  /** Each increase starts one shower of rain. */
  showers?: number
}

export type Tree = { x: number; z: number }
export const MAX_TREES = 12
/** Clear spots, used in order by the "Plant a tree" button. */
export const TREE_SPOTS: Tree[] = [
  { x: 0.6, z: 2.35 }, { x: 1.5, z: 1.75 }, { x: -1.7, z: 1.65 }, { x: 2.2, z: 1.3 }, { x: 0.9, z: 1.3 }, { x: -2.45, z: 1.0 },
  { x: 0.95, z: 0.35 }, { x: -0.45, z: 0.1 }, { x: 2.35, z: -0.8 }, { x: -1.25, z: 2.1 }, { x: -0.6, z: -0.7 }, { x: 0.2, z: -1.9 },
]

type Stop = {
  id: string
  label: string
  sky: string
  /** Camera: angle round the island, height angle, distance, point looked at, sideways shift of the island. */
  az: number
  el: number
  dist: number
  look: RGB
  shift: number
  sun: string
  sunPower: number
  fill: string
  ground: string
  fillPower: number
  night: number
  /** Position of the sun and moon discs, in % of the stage. */
  sunAt: [number, number]
  moonAt: [number, number]
}

const DAY = { sun: '#FFF1D6', sunPower: 2.5, fill: '#E6F4F7', ground: '#D9A184', fillPower: 2.3, night: 0 }

export const STOPS: Stop[] = [
  { ...DAY, id: 'arrive', label: 'Morning', sky: '#CFE6EA', az: 0, el: 0.31, dist: 14.6, look: [0, 0.15, 0], shift: 0.2, sunAt: [47, 22], moonAt: [50, 130] },
  { ...DAY, id: 'learn', label: 'Learn', sky: '#C3E2E6', az: -0.42, el: 0.42, dist: 9.8, look: [-0.25, 0, 0.5], shift: -0.2, sunAt: [55, 12], moonAt: [50, 130] },
  { ...DAY, id: 'act', label: 'Act', sky: '#BFE0EC', az: -0.95, el: 0.36, dist: 10.6, look: [-0.5, 0.15, 0.1], shift: 0.2, sunAt: [50, 9], moonAt: [50, 130] },
  { id: 'grow', label: 'Grow', sky: '#F3D9A4', az: 0.35, el: 0.28, dist: 14.6, look: [0, 0.2, 0], shift: -0.2, sun: '#FFC987', sunPower: 2.9, fill: '#FFF0D2', ground: '#C98B62', fillPower: 1.9, night: 0, sunAt: [53, 24], moonAt: [50, 130] },
  { id: 'dig', label: 'Dig', sky: '#8FB0BA', az: 0.85, el: -0.2, dist: 12.4, look: [0, -0.95, 0], shift: 0.2, sun: '#FFD2A6', sunPower: 2.2, fill: '#D6E6EC', ground: '#E0B49A', fillPower: 2.4, night: 0.15, sunAt: [57, 130], moonAt: [50, 130] },
  { id: 'tonight', label: 'Tonight', sky: '#16324A', az: 0.12, el: 0.27, dist: 14.6, look: [0, 0.2, 0], shift: -0.2, sun: '#A9C8F0', sunPower: 1.5, fill: '#6C92C0', ground: '#3B4A63', fillPower: 1.9, night: 1, sunAt: [57, 130], moonAt: [55, 15] },
]

export const hexToRgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB
export const cssColor = (c: RGB) => `rgb(${c.map(Math.round).join(' ')})`

const COLORS = STOPS.map((s) => ({ sky: hexToRgb(s.sky), sun: hexToRgb(s.sun), fill: hexToRgb(s.fill), ground: hexToRgb(s.ground) }))
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** Everything that depends on how far along the day is. `p` runs from 0 to the last stop. */
export function dayAt(p: number) {
  const at = clamp(p, 0, STOPS.length - 1)
  const i = Math.min(Math.floor(at), STOPS.length - 2)
  const t = at - i
  const [a, b, ca, cb] = [STOPS[i]!, STOPS[i + 1]!, COLORS[i]!, COLORS[i + 1]!]
  const mix = (from: number, to: number) => from + (to - from) * t
  const mixAll = <T extends number[]>(from: T, to: T) => from.map((v, k) => mix(v, to[k]!)) as T
  return {
    az: mix(a.az, b.az),
    el: mix(a.el, b.el),
    dist: mix(a.dist, b.dist),
    look: mixAll(a.look, b.look),
    shift: mix(a.shift, b.shift),
    sunPower: mix(a.sunPower, b.sunPower),
    fillPower: mix(a.fillPower, b.fillPower),
    night: mix(a.night, b.night),
    sky: mixAll(ca.sky, cb.sky),
    sun: mixAll(ca.sun, cb.sun),
    fill: mixAll(ca.fill, cb.fill),
    ground: mixAll(ca.ground, cb.ground),
    sunAt: mixAll(a.sunAt, b.sunAt),
    moonAt: mixAll(a.moonAt, b.moonAt),
  }
}
export type Day = ReturnType<typeof dayAt>

/**
 * Turns a scroll position into progress along the stops. `targets` are the scroll positions at which
 * each stop is centred. The camera rests around each stop and travels in between.
 */
export function progressAt(targets: number[], scroll: number) {
  if (targets.length < 2 || scroll <= targets[0]!) return 0
  const i = targets.findLastIndex((t) => scroll >= t)
  if (i >= targets.length - 1) return targets.length - 1
  const t = clamp(((scroll - targets[i]!) / Math.max(1, targets[i + 1]! - targets[i]!) - 0.25) / 0.6, 0, 1)
  return i + t * t * (3 - 2 * t)
}
