import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { dayAt, MAX_TREES, type Day, type RGB, type Tree, type World } from './journey'

const RADIUS = 3.2
const SEGMENTS = 48
const TAU = Math.PI * 2
const PANEL = { x: -1.75, z: -0.35 }
const TURBINE = { x: 1.35, z: -1.55 }
const SCHOOL = { x: 1.95, z: 0.3 }
const PEACOCK = { x: 0.15, z: 1.75 }
const SPRING = { x: 0.55, z: -0.95 }
const LAMPS = [{ x: -2.35, z: 0.45 }, { x: -1.15, z: -1.15 }, { x: -0.95, z: 1.15 }]
const LITTER_COLORS = ['#E8F1F2', '#D94F3D', '#F2F2EA', '#4B86C5', '#E9B44C']

const rgb = (hex: string) => new THREE.Color(hex)

/** Seeded so the island is the same on every visit and in the still images. */
function randomizer(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const noise = (x: number, z: number) =>
  Math.sin(x * 1.7 + z * 0.6) * 0.5 + Math.sin(z * 2.3 - x * 0.9) * 0.3 + Math.sin((x + z) * 3.1) * 0.2
const edge = (a: number) =>
  RADIUS * (1 + 0.06 * Math.sin(3 * a + 0.6) + 0.045 * Math.sin(5 * a + 2) + 0.02 * Math.sin(9 * a))
const smooth = (from: number, to: number, value: number) => THREE.MathUtils.smoothstep(value, from, to)

const MOUTH = 1.93
const streamCurve = new THREE.QuadraticBezierCurve(
  new THREE.Vector2(SPRING.x, SPRING.z),
  new THREE.Vector2(-0.3, 0.9),
  new THREE.Vector2(Math.cos(MOUTH) * edge(MOUTH), Math.sin(MOUTH) * edge(MOUTH)),
)
const streamPoints = streamCurve.getPoints(28)
function streamDistance(x: number, z: number) {
  let best = Infinity
  for (const p of streamPoints) best = Math.min(best, (p.x - x) ** 2 + (p.y - z) ** 2)
  return Math.sqrt(best)
}

function height(x: number, z: number) {
  const r = Math.min(1, Math.hypot(x, z) / edge(Math.atan2(z, x)))
  const hill = 0.85 * Math.exp(-((x - 0.8) ** 2 + (z + 1.2) ** 2) / 1.7)
  const bed = 0.13 * Math.exp(-((streamDistance(x, z) / 0.26) ** 2))
  return hill * (1 - r ** 6 * 0.6) + noise(x, z) * 0.09 * (1 - r) - bed - r ** 8 * 0.08
}

function paint(geometry: THREE.BufferGeometry, color: string, shade = 0) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry
  flat.deleteAttribute('uv')
  flat.computeVertexNormals()
  const count = flat.attributes.position!.count
  const colors = new Float32Array(count * 3)
  const base = rgb(color)
  const c = new THREE.Color()
  for (let i = 0; i < count; i++) {
    c.copy(base).offsetHSL(0, 0, Math.sin(Math.floor(i / 3) * 12.9) * shade).toArray(colors, i * 3)
  }
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return flat
}

function triangles(points: THREE.Vector3[], colors: THREE.Color[], grow?: number[]) {
  const g = new THREE.BufferGeometry().setFromPoints(points)
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors.flatMap((c) => c.toArray()), 3))
  if (grow) g.setAttribute('aGrow', new THREE.Float32BufferAttribute(grow, 1))
  g.computeVertexNormals()
  return g
}

async function groundGeometry(pause: () => Promise<void>) {
  const rings = 15
  const random = randomizer(4)
  const at = (ring: number, seg: number) => {
    const a = (seg / SEGMENTS) * TAU
    const r = (ring / rings) * edge(a)
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    return new THREE.Vector3(x, height(x, z), z)
  }
  const points: THREE.Vector3[] = []
  const colors: THREE.Color[] = []
  const grow: number[] = []
  const face = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    const x = (a.x + b.x + c.x) / 3
    const z = (a.z + b.z + c.z) / 3
    const color = rgb('#B4663C').offsetHSL(0, 0, (random() - 0.5) * 0.06)
    // Grass starts by the water and spreads outwards in patches.
    const start = THREE.MathUtils.clamp(0.12 + streamDistance(x, z) * 0.2 + noise(x * 1.6, z * 1.6) * 0.16, 0.03, 0.8)
    points.push(a, b, c)
    colors.push(color, color, color)
    grow.push(start, start, start)
  }
  for (let ring = 0; ring < rings; ring++) {
    if (ring % 4 === 3) await pause()
    for (let seg = 0; seg < SEGMENTS; seg++) {
      const [a, b, c, d] = [at(ring, seg), at(ring, seg + 1), at(ring + 1, seg), at(ring + 1, seg + 1)]
      if (ring > 0) face(a, b, c)
      face(b, d, c)
    }
  }
  return triangles(points, colors, grow)
}

function undersideGeometry() {
  const strata = ['#8A4526', '#B4572E', '#C9774A', '#A0522F', '#7C5546', '#66504A', '#57484A']
  const random = randomizer(9)
  const rows = strata.length
  const grid = Array.from({ length: rows + 1 }, (_, row) =>
    Array.from({ length: SEGMENTS }, (_, seg) => {
      const a = (seg / SEGMENTS) * TAU
      const t = row / rows
      const r = edge(a) * (1 - t ** 1.45) * (row === 0 ? 1 : 1 + (random() - 0.5) * 0.17)
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      const top = height(Math.cos(a) * edge(a), Math.sin(a) * edge(a))
      const y = row === 0 ? top : top - 0.16 - 2.75 * t ** 1.1 - (random() - 0.5) * 0.16
      return new THREE.Vector3(x + t * 0.25, y, z)
    }),
  )
  const points: THREE.Vector3[] = []
  const colors: THREE.Color[] = []
  const bands: number[] = []
  for (let row = 0; row < rows; row++) {
    for (let seg = 0; seg < SEGMENTS; seg++) {
      const next = (seg + 1) % SEGMENTS
      const [a, b, c, d] = [grid[row]![seg]!, grid[row]![next]!, grid[row + 1]![seg]!, grid[row + 1]![next]!]
      const color = rgb(strata[row]!).offsetHSL(0, 0, (random() - 0.5) * 0.035)
      points.push(a, b, c, b, d, c)
      for (let i = 0; i < 6; i++) {
        colors.push(color)
        bands.push(row < 2 ? 0 : row < 4 ? 1 : 2)
      }
    }
  }
  return triangles(points, colors, bands)
}

/**
 * Spring pool, stream and waterfall as one surface. `aFlow` runs 0 to 1 along the stream and 1 to 2 down the fall,
 * which lets the shader fill, drain and ripple it. `aAcross` points from the middle of the water to its side.
 */
function waterGeometry() {
  type Row = { left: THREE.Vector3; right: THREE.Vector3; flow: number; length: number }
  const points: THREE.Vector3[] = []
  const flow: number[] = []
  const length: number[] = []
  const side: number[] = []
  const across: number[] = []
  const put = (row: Row, s: number) => {
    const point = s < 0 ? row.left : row.right
    points.push(point)
    flow.push(row.flow)
    length.push(row.length)
    side.push(s)
    across.push((point.x - (row.left.x + row.right.x) / 2), 0, (point.z - (row.left.z + row.right.z) / 2))
  }

  const centre = new THREE.Vector3(SPRING.x, height(SPRING.x, SPRING.z) + 0.075, SPRING.z)
  const rim = (k: number) => new THREE.Vector3(centre.x + Math.cos((k / 12) * TAU) * 0.17, centre.y, centre.z + Math.sin((k / 12) * TAU) * 0.17)
  for (let k = 0; k < 12; k++) {
    points.push(centre, rim(k + 1), rim(k))
    flow.push(0, 0, 0)
    length.push(0, 0.17, 0.17)
    side.push(0, 0, 0)
    across.push(0, 0, 0, 0, 0, 0, 0, 0, 0)
  }

  let travelled = 0
  const rows: Row[] = streamPoints.map((p, k) => {
    const t = k / (streamPoints.length - 1)
    if (k > 0) travelled += p.distanceTo(streamPoints[k - 1]!)
    const tangent = streamCurve.getTangent(t)
    const w = 0.07 + t * 0.1
    const y = height(p.x, p.y) + 0.065
    return {
      left: new THREE.Vector3(p.x + tangent.y * w, y, p.y - tangent.x * w),
      right: new THREE.Vector3(p.x - tangent.y * w, y, p.y + tangent.x * w),
      flow: t,
      length: travelled,
    }
  })
  const lip = rows.at(-1)!
  for (let k = 1; k <= 14; k++) {
    const t = k / 14
    const move = new THREE.Vector3(Math.cos(MOUTH) * 0.42 * Math.sqrt(t), -1.6 * t * t - t * 0.15, Math.sin(MOUTH) * 0.42 * Math.sqrt(t))
    rows.push({ left: lip.left.clone().add(move), right: lip.right.clone().add(move), flow: 1 + t, length: travelled + t * 1.75 })
  }
  for (let k = 0; k < rows.length - 1; k++) {
    const [a, b] = [rows[k]!, rows[k + 1]!]
    put(a, -1); put(a, 1); put(b, -1)
    put(a, 1); put(b, 1); put(b, -1)
  }

  const geometry = new THREE.BufferGeometry().setFromPoints(points)
  geometry.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 1))
  geometry.setAttribute('aLength', new THREE.Float32BufferAttribute(length, 1))
  geometry.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1))
  geometry.setAttribute('aAcross', new THREE.Float32BufferAttribute(across, 3))
  geometry.computeVertexNormals()
  return { geometry, streamVertices: flow.findIndex((f) => f > 1) - 2 }
}

const move = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z)
const blob = (r: number, x: number, y: number, z: number, color: string) =>
  paint(move(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.86, 1), x, y, z), color, 0.025)
const trunk = (r: number, h: number) =>
  paint(move(new THREE.CylinderGeometry(r * 0.7, r, h, 6), 0, h / 2, 0), '#6E4630', 0.02)
const blade = (angle: number, lean: number, h: number, color: string) =>
  paint(new THREE.ConeGeometry(0.018, h, 3).translate(0, h / 2, 0).rotateZ(lean).rotateY(angle), color)

const flower = (color: string) => mergeGeometries([
  blade(0, 0.05, 0.16, '#4C8E47'),
  paint(new THREE.IcosahedronGeometry(0.045, 0).translate(0, 0.18, 0), color, 0.04),
])

function peacockGeometry() {
  const feathers = Array.from({ length: 13 }, (_, i) => {
    const angle = ((i - 6) / 6) * 1.35
    const place = (g: THREE.BufferGeometry) => g.rotateZ(-angle).translate(0, 0.17, -0.07)
    return [
      paint(place(new THREE.ConeGeometry(0.052, 0.46, 4).rotateX(Math.PI).scale(1, 1, 0.2).translate(0, 0.25, 0)), i % 2 ? '#1E8A6E' : '#2BA07C'),
      paint(place(new THREE.IcosahedronGeometry(0.036, 0).scale(1, 1.2, 0.4).translate(0, 0.42, 0.012)), '#F2A71B'),
      paint(place(new THREE.IcosahedronGeometry(0.019, 0).scale(1, 1.2, 0.6).translate(0, 0.42, 0.022)), '#1B4FA0'),
    ]
  }).flat()
  return mergeGeometries([
    ...feathers,
    paint(new THREE.IcosahedronGeometry(0.1, 1).scale(0.8, 0.85, 1.25).translate(0, 0.16, 0), '#1F5FB0', 0.03),
    paint(new THREE.CylinderGeometry(0.026, 0.055, 0.2, 6).rotateX(0.25).translate(0, 0.29, 0.1), '#2168BE'),
    paint(new THREE.IcosahedronGeometry(0.042, 1).translate(0, 0.4, 0.13), '#1F5FB0'),
    paint(new THREE.ConeGeometry(0.014, 0.06, 4).rotateX(Math.PI / 2).translate(0, 0.395, 0.19), '#E9B44C'),
    ...[-0.03, 0, 0.03].map((x) => paint(new THREE.ConeGeometry(0.008, 0.09, 3).rotateZ(-x * 9).translate(x, 0.475, 0.12), '#1B4FA0')),
    ...[-0.035, 0.035].map((x) => paint(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 4).translate(x, 0.05, 0), '#8A6A4A')),
  ])
}

/** A low arch in soft bands, drawn behind the island after rain. */
function rainbowGeometry() {
  const bands = ['#E8574A', '#F2A03D', '#F5D75C', '#5DB56A', '#4A93D6', '#8069C4']
  return mergeGeometries(bands.map((color, i) =>
    paint(new THREE.RingGeometry(3.02 - i * 0.085, 3.11 - i * 0.085, 44, 1, 0, Math.PI), color)))
}

const plants = {
  sprout: () => mergeGeometries([
    blade(0, 0, 0.16, '#5E9C4A'),
    paint(new THREE.SphereGeometry(0.06, 5, 3).scale(1.4, 0.35, 0.7).translate(0.07, 0.16, 0), '#7DBB55'),
    paint(new THREE.SphereGeometry(0.06, 5, 3).scale(1.4, 0.35, 0.7).translate(-0.07, 0.14, 0), '#8CC95F'),
  ]),
  tuft: () => mergeGeometries([
    blade(0, 0.35, 0.17, '#5C9E4B'), blade(2.1, 0.4, 0.15, '#76B356'), blade(4.2, 0.3, 0.2, '#4C8E47'),
  ]),
  flower: () => flower('#F2A71B'),
  shrub: () => mergeGeometries([
    blob(0.17, 0, 0.12, 0, '#3F8F4F'), blob(0.12, 0.15, 0.09, 0.05, '#56A255'), blob(0.11, -0.12, 0.08, 0.08, '#357A48'),
  ]),
  // Round neem-like crowns and the narrow ashoka trees that line many Indian campuses.
  neem: () => mergeGeometries([
    trunk(0.06, 0.5), blob(0.34, 0, 0.72, 0, '#3F8F4F'), blob(0.24, 0.22, 0.62, 0.1, '#58A553'), blob(0.23, -0.2, 0.66, -0.06, '#2F7445'),
  ]),
  ashoka: () => mergeGeometries([
    trunk(0.045, 0.3),
    paint(new THREE.ConeGeometry(0.2, 0.6, 7).translate(0, 0.5, 0), '#1F5F43', 0.02),
    paint(new THREE.ConeGeometry(0.165, 0.6, 7).translate(0, 0.83, 0), '#2A7048', 0.02),
    paint(new THREE.ConeGeometry(0.12, 0.55, 7).translate(0, 1.16, 0), '#37824F', 0.02),
  ]),
}
type Plant = keyof typeof plants

/** count, points when the first and last one appear, spacing, size range */
const planting: Record<Plant, { count: number; from: number; to: number; gap: number; size: [number, number] }> = {
  neem: { count: 24, from: 480, to: 1150, gap: 0.5, size: [0.8, 1.35] },
  ashoka: { count: 18, from: 560, to: 1180, gap: 0.36, size: [0.75, 1.15] },
  shrub: { count: 28, from: 190, to: 560, gap: 0.26, size: [0.7, 1.2] },
  sprout: { count: 16, from: -60, to: 185, gap: 0.2, size: [0.9, 1.5] },
  flower: { count: 46, from: 300, to: 1000, gap: 0.1, size: [0.8, 1.3] },
  tuft: { count: 170, from: 150, to: 620, gap: 0.07, size: [0.7, 1.4] },
}

type Placed = { start: number; matrix: THREE.Matrix4 }

function placePlants() {
  const random = randomizer(27)
  const taken: { x: number; z: number; gap: number }[] = [
    { ...PANEL, gap: 0.62 },
    { ...TURBINE, gap: 0.4 },
    { ...SCHOOL, gap: 1.05 },
    { ...PEACOCK, gap: 0.6 },
    { ...SPRING, gap: 0.8 },
    ...LAMPS.map((lamp) => ({ ...lamp, gap: 0.3 })),
  ]
  const result = {} as Record<Plant, Placed[]>
  for (const kind of Object.keys(planting) as Plant[]) {
    const { count, from, to, gap, size } = planting[kind]
    const list: Placed[] = (result[kind] = [])
    for (let tries = 0; list.length < count && tries < count * 60; tries++) {
      const a = random() * TAU
      const r = Math.sqrt(random()) * edge(a) * 0.92
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      if (streamDistance(x, z) < 0.22 + gap * 0.35) continue
      // Keep tall trees towards the back so the stream stays visible.
      if ((kind === 'neem' || kind === 'ashoka') && z > 1.3 && random() < 0.75) continue
      if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < Math.max(gap, t.gap * 0.6))) continue
      taken.push({ x, z, gap })
      const scale = size[0] + random() * (size[1] - size[0])
      list.push({
        start: from + ((to - from) * list.length) / (count - 1),
        matrix: new THREE.Matrix4().compose(
          new THREE.Vector3(x, height(x, z) - 0.02, z),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), random() * TAU),
          new THREE.Vector3(scale, scale, scale),
        ),
      })
    }
  }
  return result
}

const LAMP_ON = rgb('#FFD36B')
const CLOUD = rgb('#FFFFFF')
const RAIN_CLOUD = rgb('#8394A0')
const JET = 14
/** Seconds after a shower starts. */
const RAIN_ENDS = 4.2
const RAINBOW_ENDS = 13
/** Places where nothing else can be planted. */
const BUILDINGS = [
  { ...SCHOOL, room: 0.62 }, { ...PANEL, room: 0.5 }, { ...TURBINE, room: 0.25 }, { ...SPRING, room: 0.36 }, { ...PEACOCK, room: 0.3 },
]

/** The whole island as one object. `update` is the only per-frame work. */
export class IslandScene {
  readonly root = new THREE.Group()
  private shown = -1
  private time = 0
  private mess = 0
  private power = 0
  private uniforms = { uHead: { value: 0 }, uTail: { value: 0 }, uWide: { value: 0 }, uTime: { value: 0 }, uGrass: { value: 0 }, uBand: { value: 0 }, uFocus: { value: 0 } }
  private solid = new THREE.MeshLambertMaterial({ vertexColors: true })
  private ground = this.solid.clone()
  private foliage = this.solid.clone()
  private soil = this.solid.clone()
  private cells = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#3FA3E8', emissiveIntensity: 0 })
  private water = new THREE.MeshLambertMaterial({ color: '#68BCCC', side: THREE.DoubleSide, transparent: true, emissive: '#1c5a68', emissiveIntensity: 0.25 })
  private groundMesh!: THREE.Mesh
  private waterMesh!: THREE.Mesh
  private bedMesh!: THREE.Mesh
  private drops!: THREE.InstancedMesh
  private birds!: THREE.InstancedMesh
  private clouds!: THREE.InstancedMesh
  private panel = new THREE.Group()
  private turbine = new THREE.Group()
  private blades!: THREE.Mesh
  private litter!: THREE.InstancedMesh
  private litterAt: THREE.Matrix4[] = []
  private planted!: THREE.InstancedMesh
  private trees: { tree: Tree; born: number }[] = []
  private lamps = new THREE.Group()
  private spring = new THREE.Group()
  private school = new THREE.Group()
  private panes = new THREE.MeshBasicMaterial({ color: '#7FB3C4' })
  private peacock = new THREE.Group()
  private butterflies!: THREE.InstancedMesh
  private showers = 0
  private rainedAt = -Infinity
  private bloom = 0
  private rain!: THREE.InstancedMesh
  private rainAt: THREE.Vector3[] = []
  private blooms!: THREE.InstancedMesh
  private bloomAt: THREE.Vector3[] = []
  private rainbow!: THREE.Mesh
  private arc = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
  private vapour = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#9fb8bd', emissiveIntensity: 0.35 })
  private cloudAt = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  private bulbs = new THREE.MeshBasicMaterial({ color: '#8C9A97' })
  private fireflies!: THREE.Points
  private glow = new THREE.PointsMaterial({ color: '#FFE08A', size: 0.13, transparent: true, opacity: 0, depthWrite: false })
  private sun = new THREE.DirectionalLight()
  private sky = new THREE.HemisphereLight()
  private beds: { mesh: THREE.InstancedMesh; placed: Placed[] }[] = []
  private m = new THREE.Matrix4()
  private v = new THREE.Vector3()

  private constructor() {}

  /** Built in short steps with a pause between them, so the page stays responsive. */
  static async create(pause: () => Promise<void>) {
    const island = new IslandScene()
    await island.build(pause)
    return island
  }

  private async build(pause: () => Promise<void>) {
    const { uTime, uGrass, uBand, uFocus, uHead, uTail, uWide } = this.uniforms
    this.water.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uTime, uHead, uTail, uWide })
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float aFlow;
          attribute float aLength;
          attribute float aSide;
          attribute vec3 aAcross;
          uniform float uWide;
          varying float vFlow;
          varying float vLength;
          varying float vSide;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vFlow = aFlow;
          vLength = aLength;
          vSide = aSide;
          transformed += aAcross * (mix(.62, 1.5, uWide) - 1.) * smoothstep(1., 1.25, aFlow);`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uTime;
          uniform float uHead;
          uniform float uTail;
          varying float vFlow;
          varying float vLength;
          varying float vSide;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vFlow > uHead || vFlow < uTail) discard;
          float wave = sin(vLength * 15. - uTime * 5.5 + sin(vSide * 2.6 + vLength * 5.) * 1.3);
          float ripple = smoothstep(.5, .72, wave) * .34;
          float streak = sin(vSide * 8. + sin(vLength * 2.) * 1.5) * sin(vLength * 8. - uTime * 10. + vSide * 4.);
          float falling = smoothstep(.98, 1.06, vFlow);
          float foam = smoothstep(.95, 1., vFlow) * (1. - smoothstep(1.03, 1.16 + .05 * sin(uTime * 7. + vSide * 9.), vFlow));
          float shine = mix(ripple, smoothstep(.12, .4, streak) * .5, falling);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.92, .98, 1.), clamp(shine + foam * .85, 0., 1.));
          diffuseColor.a *= 1. - smoothstep(1.5, 2., vFlow);`)
    }
    this.ground.onBeforeCompile = (shader) => {
      shader.uniforms.uGrass = uGrass
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aGrow;\nuniform float uGrass;')
        .replace('#include <color_vertex>', `#include <color_vertex>
          vec3 grass = mix(vec3(.17,.42,.14), vec3(.27,.53,.17), fract(aGrow * 37.));
          vColor.rgb = mix(vColor.rgb, grass, smoothstep(aGrow, aGrow + .1, uGrass));`)
    }
    this.soil.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uBand, uFocus })
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aGrow;\nuniform float uBand;\nuniform float uFocus;')
        .replace('#include <color_vertex>', `#include <color_vertex>
          vColor.rgb *= mix(1., abs(aGrow - uBand) < .5 ? 1.7 : .5, uFocus);`)
    }
    this.foliage.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          transformed.x += sin(uTime * 1.5 + instanceMatrix[3].x * 1.4 + instanceMatrix[3].z) * .045 * position.y;`)
    }

    const ground = await groundGeometry(pause)
    await pause()
    const underside = undersideGeometry()
    const water = waterGeometry()
    await pause()
    this.waterMesh = new THREE.Mesh(water.geometry, this.water)
    this.groundMesh = new THREE.Mesh(ground, this.ground)
    // The dry bed shows through until water covers it.
    const bed = water.geometry.clone().translate(0, -0.018, 0)
    bed.setDrawRange(0, water.streamVertices)
    this.bedMesh = new THREE.Mesh(bed, new THREE.MeshLambertMaterial({ color: '#B98A5E', side: THREE.DoubleSide }))
    this.root.add(
      this.groundMesh,
      this.bedMesh,
      new THREE.Mesh(underside, this.soil),
      this.waterMesh,
    )

    const placed = placePlants()
    for (const kind of Object.keys(plants) as Plant[]) {
      await pause()
      const mesh = this.instances(plants[kind](), this.foliage, placed[kind].length)
      this.beds.push({ mesh, placed: placed[kind] })
    }

    await pause()
    this.panel.add(new THREE.Mesh(mergeGeometries([
      paint(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 5).translate(0, 0.17, 0), '#DCE5E2'),
      paint(new THREE.BoxGeometry(0.92, 0.04, 0.56).rotateX(0.6).translate(0, 0.4, 0), '#E8EFEC'),
    ]), this.solid), new THREE.Mesh(mergeGeometries([-0.29, 0, 0.29].flatMap((x) => [-0.125, 0.125].map((z) =>
      paint(new THREE.BoxGeometry(0.26, 0.05, 0.22).translate(x, 0.008, z).rotateX(0.6).translate(0, 0.4, 0), '#1E4E79', 0.03)))), this.cells))
    this.panel.position.set(PANEL.x, height(PANEL.x, PANEL.z) - 0.03, PANEL.z)
    this.panel.rotation.y = 0.35

    this.turbine.add(new THREE.Mesh(mergeGeometries([
      paint(new THREE.CylinderGeometry(0.035, 0.07, 2.3, 7).translate(0, 1.15, 0), '#F3F6F4'),
      paint(new THREE.BoxGeometry(0.13, 0.13, 0.26).translate(0, 2.32, 0.02), '#DCE5E2'),
    ]), this.solid))
    this.blades = new THREE.Mesh(mergeGeometries([0, 1, 2].map((i) =>
      paint(new THREE.ConeGeometry(0.07, 0.95, 4).scale(1, 1, 0.3).translate(0, 0.5, 0).rotateZ((i * TAU) / 3), '#FFFFFF'))), this.solid)
    this.blades.position.set(0, 2.32, 0.18)
    this.turbine.add(this.blades)
    this.turbine.position.set(TURBINE.x, height(TURBINE.x, TURBINE.z) - 0.05, TURBINE.z)
    this.lamps.add(
      new THREE.Mesh(mergeGeometries(LAMPS.map(({ x, z }) =>
        paint(new THREE.CylinderGeometry(0.018, 0.026, 0.62, 5).translate(x, height(x, z) + 0.29, z), '#33443F'))), this.solid),
      new THREE.Mesh(mergeGeometries(LAMPS.map(({ x, z }) =>
        new THREE.IcosahedronGeometry(0.075, 1).translate(x, height(x, z) + 0.64, z))), this.bulbs),
    )
    const springY = height(SPRING.x, SPRING.z)
    const exit = streamCurve.getTangent(0)
    this.spring.add(new THREE.Mesh(mergeGeometries(Array.from({ length: 11 }, (_, i) => (i / 11) * TAU)
      .filter((a) => Math.cos(a) * exit.x + Math.sin(a) * exit.y < 0.72)
      .map((a, i) => paint(new THREE.IcosahedronGeometry(0.068, 0).scale(1.1, 0.85 + (i % 3) * 0.2, 0.9).rotateY(i)
        .translate(SPRING.x + Math.cos(a) * 0.215, springY + 0.07, SPRING.z + Math.sin(a) * 0.215), i % 2 ? '#A7AFAA' : '#8F9995', 0.03))), this.solid))

    await pause()
    this.school.add(
      new THREE.Mesh(mergeGeometries([
        paint(new THREE.BoxGeometry(0.86, 0.42, 0.5).translate(0, 0.21, 0), '#F4E3C1', 0.01),
        paint(new THREE.ConeGeometry(0.68, 0.34, 4).rotateY(Math.PI / 4).scale(1.04, 1, 0.7).translate(0, 0.59, 0), '#C4563A', 0.03),
        paint(new THREE.BoxGeometry(0.15, 0.27, 0.03).translate(0, 0.135, 0.255), '#7A3A20'),
        paint(new THREE.BoxGeometry(0.32, 0.04, 0.2).translate(0, 0.02, 0.34), '#CDBB98'),
        paint(new THREE.CylinderGeometry(0.012, 0.014, 1.02, 5).translate(-0.58, 0.51, 0.12), '#DCE5E2'),
        paint(new THREE.BoxGeometry(0.25, 0.15, 0.012).translate(-0.45, 0.94, 0.12), '#F2A71B'),
      ]), this.solid),
      new THREE.Mesh(mergeGeometries([-0.27, 0.27].map((x) => new THREE.BoxGeometry(0.17, 0.15, 0.02).translate(x, 0.24, 0.252))), this.panes),
    )
    this.school.position.set(SCHOOL.x, height(SCHOOL.x, SCHOOL.z) - 0.02, SCHOOL.z)
    this.school.rotation.y = -0.25

    this.peacock.add(new THREE.Mesh(peacockGeometry(), this.solid))
    this.peacock.position.set(PEACOCK.x, height(PEACOCK.x, PEACOCK.z) - 0.01, PEACOCK.z)
    this.root.add(this.panel, this.turbine, this.lamps, this.spring, this.school, this.peacock)

    await pause()
    const random = randomizer(61)
    this.planted = this.instances(plants.neem(), this.foliage, MAX_TREES)
    this.planted.count = 0
    this.litter = this.instances(mergeGeometries([
      paint(new THREE.CylinderGeometry(0.045, 0.045, 0.15, 6).rotateZ(1.4), '#FFFFFF', 0.04),
      paint(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 6).rotateZ(1.4).translate(0.1, 0.015, 0), '#FFFFFF'),
    ]), this.solid, 14)
    while (this.litterAt.length < 14) {
      // Scattered over the side the camera visits at the "Act" stop.
      const a = 1.5 + random() * 1.9
      const distance = 1.1 + random() * 1.65
      const x = Math.cos(a) * distance
      const z = Math.sin(a) * distance
      if (streamDistance(x, z) < 0.25 || Math.hypot(x - PANEL.x, z - PANEL.z) < 0.5) continue
      const i = this.litterAt.length
      this.litterAt.push(new THREE.Matrix4().compose(
        new THREE.Vector3(x, height(x, z) + 0.05, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, random() * TAU, 0)),
        new THREE.Vector3(1, 1, 1).multiplyScalar(1 + random() * 0.5),
      ))
      this.litter.setColorAt(i, rgb(LITTER_COLORS[i % LITTER_COLORS.length]!))
    }
    const specks = Array.from({ length: 46 }, () => {
      const a = random() * TAU
      const distance = Math.sqrt(random()) * 2.8
      return new THREE.Vector3(Math.cos(a) * distance, 0.35 + random() * 1.3, Math.sin(a) * distance)
    })
    this.fireflies = new THREE.Points(new THREE.BufferGeometry().setFromPoints(specks), this.glow)
    this.root.add(this.fireflies)

    await pause()
    while (this.bloomAt.length < 34) {
      const a = random() * TAU
      const distance = Math.sqrt(random()) * 2.75
      const x = Math.cos(a) * distance
      const z = Math.sin(a) * distance
      if (streamDistance(x, z) < 0.26 || BUILDINGS.some((b) => Math.hypot(b.x - x, b.z - z) < b.room)) continue
      this.bloomAt.push(new THREE.Vector3(x, height(x, z) - 0.02, z))
    }
    this.blooms = this.instances(flower('#FFFFFF'), this.foliage, this.bloomAt.length)
    this.bloomAt.forEach((_, i) => this.blooms.setColorAt(i, rgb(['#F58FB0', '#C9A2F2', '#FFF3B8'][i % 3]!)))
    this.rainAt = Array.from({ length: 90 }, () => {
      const a = random() * TAU
      const distance = Math.sqrt(random()) * 2.8
      return new THREE.Vector3(Math.cos(a) * distance, random(), Math.sin(a) * distance)
    })
    this.rain = this.instances(new THREE.BoxGeometry(0.014, 0.2, 0.014), new THREE.MeshBasicMaterial({ color: '#7FB6CC' }), this.rainAt.length)
    this.rainbow = new THREE.Mesh(rainbowGeometry(), this.arc)
    this.root.add(this.rainbow)

    const flutter = (s: number) => [
      new THREE.Vector3(0, 0, 0.05), new THREE.Vector3(s * 0.1, 0.05, 0.07), new THREE.Vector3(s * 0.05, 0.025, -0.02),
      new THREE.Vector3(0, 0, 0.01), new THREE.Vector3(s * 0.07, 0.035, -0.03), new THREE.Vector3(0, 0, -0.04),
    ]
    this.butterflies = this.instances(
      new THREE.BufferGeometry().setFromPoints([...flutter(1), ...flutter(-1)]),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 8,
    )
    for (let i = 0; i < 8; i++) this.butterflies.setColorAt(i, rgb(['#F28C38', '#FFFFFF', '#6C7BE0', '#F5D04E'][i % 4]!))

    // The first JET drops bubble out of the spring; the rest fall below the waterfall.
    this.drops = this.instances(paint(new THREE.IcosahedronGeometry(0.035, 0), '#E4F5F7'), this.solid, JET + 26)
    const wing = (s: number) => triangles(
      [new THREE.Vector3(0, 0, 0.07), new THREE.Vector3(s * 0.2, 0.07, -0.03), new THREE.Vector3(0, 0, -0.05)],
      [rgb('#12302B'), rgb('#12302B'), rgb('#12302B')],
    )
    const birdMaterial = new THREE.MeshBasicMaterial({ color: '#12302B', side: THREE.DoubleSide })
    this.birds = this.instances(mergeGeometries([wing(1), wing(-1)]), birdMaterial, 5)
    this.clouds = this.instances(mergeGeometries([
      blob(0.32, 0, 0, 0, '#FFFFFF'), blob(0.24, 0.34, -0.04, 0.04, '#FFFFFF'), blob(0.22, -0.32, -0.05, 0, '#F6FBFB'),
    ]), this.vapour, 3)

    this.sun.position.set(-4, 7, 5)
    this.root.add(this.sky, this.sun)
  }

  private instances(geometry: THREE.BufferGeometry, material: THREE.Material, count: number) {
    const mesh = new THREE.InstancedMesh(geometry, material, count)
    mesh.frustumCulled = false
    this.root.add(mesh)
    return mesh
  }

  /** The spot on the ground under a ray, or null if a tree cannot go there. */
  spot(ray: THREE.Raycaster): Tree | null {
    const point = ray.intersectObject(this.groundMesh)[0]?.point
    if (!point || streamDistance(point.x, point.z) < 0.24) return null
    if (Math.hypot(point.x, point.z) > edge(Math.atan2(point.z, point.x)) * 0.93) return null
    if (BUILDINGS.some((b) => Math.hypot(b.x - point.x, b.z - point.z) < b.room)) return null
    return { x: point.x, z: point.z }
  }

  /** Whether a ray passes through a cloud, with some margin for fingers. */
  hitsCloud(ray: THREE.Raycaster) {
    return this.cloudAt.some((cloud) => ray.ray.distanceToPoint(cloud) < 0.55)
  }

  /** How far the water gets: 0 dry, 1 at the edge of the island, 2 at the foot of the waterfall. */
  get waterReach() {
    return this.uniforms.uTail.value > 0 ? 0 : this.uniforms.uHead.value
  }
  /** 0 for a thin waterfall, 1 for the full one. */
  get waterfallWidth() {
    return this.uniforms.uWide.value
  }
  get raining() {
    return this.time - this.rainedAt < RAIN_ENDS
  }

  setTrees(trees: Tree[]) {
    this.trees = trees.slice(0, MAX_TREES).map((tree) =>
      this.trees.find((known) => known.tree === tree) ?? { tree, born: this.time })
    this.planted.count = this.trees.length
  }

  /** Eases the island towards `world`. Plant matrices are rewritten only while they are changing. */
  update(delta: number, world: World, instant = false, day: Day = dayAt(0)) {
    const { points } = world
    const ease = (from: number, to: number, rate: number) =>
      instant || Math.abs(to - from) < 0.003 ? to : from + (to - from) * (1 - Math.exp(-delta * rate))
    this.time += delta
    const t = this.time
    this.uniforms.uTime.value = t
    if (this.shown !== points) {
      const gap = points - this.shown
      this.shown = instant || Math.abs(gap) < 0.5 ? points : this.shown + gap * (1 - Math.exp(-delta * 4))
      this.grow(this.shown)
    }
    this.blades.rotation.z = -t * 1.1

    const color = (target: THREE.Color, c: RGB) => target.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace)
    color(this.sun.color, day.sun)
    color(this.sky.color, day.fill)
    color(this.sky.groundColor, day.ground)
    this.sun.intensity = day.sunPower
    this.sky.intensity = day.fillPower

    this.pour(delta, world.stream ?? this.shown >= 190, instant)
    this.shower(world.showers ?? 0, instant, day)

    this.power = ease(this.power, Math.max(Number(world.lit), day.night > 0.5 ? 1 : 0), 4)
    this.cells.emissiveIntensity = this.power * 0.75 * (1 - day.night)
    this.bulbs.color.set('#8C9A97').lerp(LAMP_ON, this.power)
    this.panes.color.set('#7FB3C4').lerp(LAMP_ON, day.night)

    this.peacock.rotation.y = 0.15 + Math.sin(t * 0.35) * 0.45
    this.butterflies.visible = this.shown >= 260 && day.night < 0.4
    if (this.butterflies.visible) {
      for (let i = 0; i < 8; i++) {
        const home = this.bloomAt[i * 3]!
        const a = t * (0.5 + (i % 3) * 0.12) + i * 2
        this.m.makeRotationY(-a).scale(this.v.set(1.15, 0.25 + Math.abs(Math.sin(t * 9 + i)) * 2.2, 1.15))
        this.m.setPosition(home.x + Math.cos(a) * 0.4, home.y + 0.42 + Math.sin(a * 2.3) * 0.13, home.z + Math.sin(a) * 0.4)
        this.butterflies.setMatrixAt(i, this.m)
      }
      this.butterflies.instanceMatrix.needsUpdate = true
    }

    this.uniforms.uFocus.value = ease(this.uniforms.uFocus.value, world.band === null ? 0 : 1, 6)
    if (world.band !== null) this.uniforms.uBand.value = world.band

    const mess = ease(this.mess, Number(world.litter), 5)
    if (mess !== this.mess || instant) {
      this.mess = mess
      this.litter.visible = mess > 0
      this.litterAt.forEach((matrix, i) => this.litter.setMatrixAt(i, this.m.copy(matrix).scale(this.v.setScalar(Math.max(mess, 0.001)))))
      this.litter.instanceMatrix.needsUpdate = true
    }

    if (this.trees.some(({ born }) => t - born < 1.5 + delta)) {
      this.trees.forEach(({ tree, born }, i) => {
        const age = t - born
        // Springs up, overshoots slightly and settles.
        const size = age > 1.4 ? 1 : 1 - Math.exp(-5 * age) * Math.cos(9 * age)
        this.m.makeRotationY(tree.x * 9).scale(this.v.setScalar(Math.max(size, 0.001) * 0.95))
        this.m.setPosition(tree.x, height(tree.x, tree.z) - 0.02, tree.z)
        this.planted.setMatrixAt(i, this.m)
      })
      this.planted.instanceMatrix.needsUpdate = true
    }
    this.planted.visible = this.trees.length > 0

    this.fireflies.visible = day.night > 0.3
    this.glow.opacity = smooth(0.3, 1, day.night) * (0.75 + Math.sin(t * 2.2) * 0.25)
    this.fireflies.rotation.y = t * 0.05
    this.fireflies.position.y = Math.sin(t * 0.6) * 0.12

    if (this.birds.visible) {
      for (let i = 0; i < 5; i++) {
        const a = -t * 0.28 + i * 0.24
        const r = 2.5 + (i % 2) * 0.28
        this.m.makeRotationY(-a + Math.PI)
        this.m.scale(this.v.set(1, 1 + Math.sin(t * 7 + i * 2) * 1.3, 1))
        this.m.setPosition(Math.cos(a) * r, 2.35 + Math.sin(t + i) * 0.07, Math.sin(a) * r)
        this.birds.setMatrixAt(i, this.m)
      }
      this.birds.instanceMatrix.needsUpdate = true
    }
    if (this.drops.visible) {
      const x = Math.cos(MOUTH) * (edge(MOUTH) + 0.42)
      const z = Math.sin(MOUTH) * (edge(MOUTH) + 0.42)
      const springY = height(SPRING.x, SPRING.z) + 0.08
      const spread = 0.6 + this.waterfallWidth * 0.9
      for (let i = 0; i < this.drops.count; i++) {
        if (i < JET) {
          const p = (t * 1.15 + i / JET) % 1
          const a = i * 2.4
          this.m.makeScale(1.05 - p * 0.45, 1.05 - p * 0.45, 1.05 - p * 0.45)
          this.m.setPosition(SPRING.x + Math.cos(a) * p * 0.15, springY + p * (1 - p) * 1.75, SPRING.z + Math.sin(a) * p * 0.15)
        } else {
          const p = (t * 0.7 + i / 26) % 1
          const size = (1 - p) * (0.7 + (i % 3) * 0.3)
          this.m.makeScale(size, size, size)
          this.m.setPosition(x + Math.sin(i * 7) * 0.2 * spread, -0.5 - p * p * 2.1, z + Math.cos(i * 5) * 0.14)
        }
        this.drops.setMatrixAt(i, this.m)
      }
      this.drops.instanceMatrix.needsUpdate = true
    }
    // Rain clouds gather over the island, grow and darken.
    const gather = this.rainAmount()
    this.vapour.color.copy(CLOUD).lerp(RAIN_CLOUD, gather)
    for (let i = 0; i < 3; i++) {
      const s = (0.85 + i * 0.14) * (1 + gather * 0.45)
      this.m.makeScale(s, s, s)
      const inward = 1 - gather * 0.5
      this.cloudAt[i]!.set(([-2.7, 2.6, 0.2][i]! + Math.sin(t * 0.11 + i * 2) * 0.3) * inward, [2.7, 2.95, 3.15][i]!, [-1.2, -1.8, -2.4][i]! * inward)
      this.m.setPosition(this.cloudAt[i]!)
      this.clouds.setMatrixAt(i, this.m)
    }
    this.clouds.instanceMatrix.needsUpdate = true
  }

  private grow(points: number) {
    this.uniforms.uGrass.value = smooth(120, 720, points)
    for (const { mesh, placed } of this.beds) {
      let visible = 0
      for (const { start, matrix } of placed) {
        const s = smooth(start - 12, start + 45, points)
        if (s <= 0) continue
        mesh.setMatrixAt(visible++, this.m.copy(matrix).scale(this.v.set(s, s, s)))
      }
      mesh.count = visible
      mesh.visible = visible > 0
      mesh.instanceMatrix.needsUpdate = true
    }
    this.birds.visible = points >= 500
    const arrivals = [[this.spring, 190], [this.school, 225], [this.panel, 500], [this.lamps, 500], [this.peacock, 500], [this.turbine, 1000]] as const
    for (const [group, start] of arrivals) {
      const s = smooth(start - 25, start, points)
      group.visible = s > 0
      group.scale.setScalar(Math.max(s, 0.001))
    }
  }

  /** Water runs from the spring to the edge and over it. When it stops, it drains in the same direction. */
  private pour(delta: number, wet: boolean, instant: boolean) {
    const { uHead, uTail, uWide } = this.uniforms
    const step = delta * 1.35
    if (instant) {
      uHead.value = wet ? 2 : 0
      uTail.value = 0
    } else if (wet) {
      uTail.value = Math.max(0, uTail.value - step * 2)
      uHead.value = Math.min(2, uHead.value + step)
    } else if (uHead.value > 0) {
      uTail.value += step
      if (uTail.value >= uHead.value) uHead.value = uTail.value = 0
    }
    uWide.value = smooth(960, 1000, this.shown)
    const reach = this.waterReach
    this.waterMesh.visible = uHead.value > 0
    this.bedMesh.visible = this.shown > 215 && reach < 2
    this.drops.visible = reach > 0
    this.drops.count = reach === 2 ? JET + 26 : JET
  }

  private rainAmount() {
    const age = this.time - this.rainedAt
    return smooth(0, 0.7, age) * (1 - smooth(RAIN_ENDS - 0.6, RAIN_ENDS + 0.6, age))
  }

  /** Each increase of `showers` starts one shower. Asking again while it rains changes nothing. */
  private shower(showers: number, instant: boolean, day: Day) {
    if (showers > this.showers && !instant && !this.raining) {
      this.rainedAt = this.time
    }
    this.showers = showers
    const age = this.time - this.rainedAt
    const amount = this.rainAmount()

    this.rain.visible = amount > 0.05
    if (this.rain.visible) {
      this.rain.count = Math.ceil(this.rainAt.length * amount)
      for (let i = 0; i < this.rain.count; i++) {
        const { x, y, z } = this.rainAt[i]!
        this.m.makeTranslation(x, 2.75 - ((this.time * 1.5 + y) % 1) * 2.6, z)
        this.rain.setMatrixAt(i, this.m)
      }
      this.rain.instanceMatrix.needsUpdate = true
    }

    const bloom = Math.max(this.bloom, smooth(1, 3.6, age) * Number(age < 60))
    if (bloom !== this.bloom) {
      this.bloom = bloom
      this.bloomAt.forEach(({ x, y, z }, i) => {
        const grown = Math.max(0.001, smooth(i / this.bloomAt.length * 0.6, i / this.bloomAt.length * 0.6 + 0.4, bloom) * 1.25)
        this.m.makeScale(grown, grown, grown).setPosition(x, y, z)
        this.blooms.setMatrixAt(i, this.m)
      })
      this.blooms.instanceMatrix.needsUpdate = true
    }
    this.blooms.visible = bloom > 0

    this.arc.opacity = 0.62 * smooth(RAIN_ENDS - 1.2, RAIN_ENDS + 0.8, age) * (1 - smooth(RAINBOW_ENDS - 2.5, RAINBOW_ENDS, age))
    this.rainbow.visible = this.arc.opacity > 0.01
    // Always faces the visitor, on the far side of the island.
    this.rainbow.rotation.y = day.az
    this.rainbow.position.set(-Math.sin(day.az) * 1.9, -0.15, -Math.cos(day.az) * 1.9)
  }

  dispose() {
    this.root.traverse((object) => {
      if (object instanceof THREE.InstancedMesh) object.dispose()
      if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
        object.geometry.dispose()
        ;(object.material as THREE.Material).dispose()
      }
    })
  }
}
