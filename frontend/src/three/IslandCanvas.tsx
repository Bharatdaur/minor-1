import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { Raycaster, Vector2, type PerspectiveCamera } from 'three'
import { dayAt, type Tree, type World } from './journey'
import { IslandScene } from './scene'

const RESOLUTIONS = [1.5, 1.25, 1, 0.75]
const SAMPLE = 45
/** Very slow devices are judged after this many seconds instead of waiting for a full sample. */
const SAMPLE_TIME = 1.5
const SLOW = 1 / 45
const UNUSABLE = 1 / 24
const HOPELESS = 1 / 12
const ISLAND_WIDTH = 7.6
/** Share of the stage width left for the island when text sits beside it. */
const BESIDE_TEXT = 0.58

export type TapHandler = (clientX: number, clientY: number) => void
/** A square picture of the island on a clear background. */
export type Snap = () => HTMLCanvasElement
const SNAP_SIZE = 1200

type Props = {
  world: World
  running: boolean
  /** Progress along the day, written by the page while scrolling. Omit for the plain morning view. */
  progress?: RefObject<number>
  /** The island moves aside to make room for text. */
  beside?: boolean
  trees?: Tree[]
  onPlant?: (tree: Tree) => void
  onRain?: () => void
  snap?: RefObject<Snap | null>
  tap?: RefObject<TapHandler | null>
  turn?: RefObject<number>
  onReady?: () => void
  onFail?: () => void
  /** Fixed view and full quality, for capturing the still images. */
  still?: boolean
}

/** Without a working graphics card the browser draws 3D on the main processor, which slows the whole computer. */
function drawsInSoftware(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  return /swiftshader|llvmpipe|softpipe|basic render/i.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))
}

const pause = () => new Promise<void>((resolve) => { setTimeout(resolve, 0) })

type IslandProps = Omit<Props, 'onFail'> & { scene: IslandScene; onCompiled: () => void; onSlow: (average: number) => void }

function Island({ scene, world, running, progress, beside, trees, onPlant, onRain, snap, tap, turn, onReady, still, onCompiled, onSlow }: IslandProps) {
  const gl = useThree((state) => state.gl)
  const root = useThree((state) => state.scene)
  const size = useThree((state) => state.size)
  const camera = useThree((state) => state.camera) as PerspectiveCamera
  const sample = useRef({ frames: -10, time: 0, total: 0, clock: 0, at: progress?.current ?? 0 })

  useEffect(() => {
    // One part per step, so compiling shaders never blocks the page for long.
    let current = true
    const compile = async () => {
      for (const part of [...scene.root.children]) {
        await pause()
        if (!current) return
        await gl.compileAsync(part, camera, root)
      }
    }
    const done = () => { if (current) onCompiled() }
    compile().then(done, done)
    return () => { current = false }
    // Runs once for a new canvas.
  }, [gl, root, camera, scene])

  useEffect(() => {
    sample.current.frames = -10
    sample.current.time = 0
  }, [running, size])

  useEffect(() => { if (trees) scene.setTrees(trees) }, [scene, trees])

  useEffect(() => {
    if (!tap || (!onPlant && !onRain)) return
    const ray = new Raycaster()
    tap.current = (clientX, clientY) => {
      const box = gl.domElement.getBoundingClientRect()
      ray.setFromCamera(new Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2), camera)
      if (scene.hitsCloud(ray)) return onRain?.()
      const spot = onPlant && scene.spot(ray)
      if (spot) onPlant(spot)
    }
    return () => { tap.current = null }
  }, [gl, camera, scene, tap, onPlant, onRain])

  useEffect(() => {
    if (!snap) return
    snap.current = () => {
      const square = camera.clone()
      square.clearViewOffset()
      square.aspect = 1
      const day = dayAt(sample.current.at)
      square.position.set(
        day.look[0] + Math.sin(day.az) * Math.cos(day.el) * day.dist,
        day.look[1] + Math.sin(day.el) * day.dist,
        day.look[2] + Math.cos(day.az) * Math.cos(day.el) * day.dist,
      )
      square.lookAt(...day.look)
      square.updateProjectionMatrix()

      const picture = document.createElement('canvas')
      picture.width = picture.height = SNAP_SIZE
      const ratio = gl.getPixelRatio()
      gl.setPixelRatio(1)
      gl.setSize(SNAP_SIZE, SNAP_SIZE, false)
      gl.render(root, square)
      // Copied in the same step, before the browser clears the drawing.
      picture.getContext('2d')!.drawImage(gl.domElement, 0, 0)
      gl.setPixelRatio(ratio)
      gl.setSize(size.width, size.height, false)
      gl.render(root, camera)
      return picture
    }
    return () => { snap.current = null }
  }, [gl, root, camera, size, snap])

  useFrame((_, delta) => {
    const s = sample.current
    const step = Math.min(delta, 0.05)
    const first = s.total === 0
    s.clock += step

    const goal = progress?.current ?? 0
    s.at = still || first ? goal : s.at + (goal - s.at) * (1 - Math.exp(-step * 7))
    // Travelling to another stop eases the visitor's own turn back, so each stop shows what it is about.
    if (turn && Math.abs(goal - s.at) > 0.01) turn.current *= Math.exp(-step * 4)
    const day = dayAt(s.at)
    scene.update(step, world, still || first, day)

    const sway = still ? 0 : Math.sin(s.clock * 0.22) * 0.12 + (turn?.current ?? 0)
    const az = day.az - sway
    const room = (beside ? BESIDE_TEXT : 1) * 2 * Math.tan(Math.PI / 12) * 14 * (size.width / size.height)
    // Stills are pulled back so the whole island fits in the square.
    const distance = Math.max(day.dist, still ? 13.6 : 0) * Math.max(1, ISLAND_WIDTH / room)
    camera.position.set(
      day.look[0] + Math.sin(az) * Math.cos(day.el) * distance,
      day.look[1] + Math.sin(day.el) * distance,
      day.look[2] + Math.cos(az) * Math.cos(day.el) * distance,
    )
    camera.lookAt(...day.look)
    camera.setViewOffset(size.width, size.height, beside ? -day.shift * size.width : 0, 0, size.width, size.height)

    if (++s.total === 2 || s.total % 60 === 0) {
      gl.domElement.dataset.drawCalls = String(gl.info.render.calls)
      gl.domElement.dataset.triangles = String(gl.info.render.triangles)
    }
    if (s.total === 2) onReady?.()
    if (++s.frames > 0) s.time += delta
    if (s.frames === SAMPLE || (s.frames > 4 && s.time > SAMPLE_TIME)) {
      const average = s.time / s.frames
      s.frames = 0
      s.time = 0
      if (average > SLOW && !still) onSlow(average)
    }
  })
  return <primitive object={scene.root} />
}

export default function IslandCanvas({ onFail, ...props }: Props) {
  const [quality, setQuality] = useState(0)
  const [scene, setScene] = useState<IslandScene | null>(null)
  const [compiled, setCompiled] = useState(false)
  const limit = RESOLUTIONS[quality]!

  useEffect(() => {
    let built: IslandScene | null = null
    let gone = false
    IslandScene.create(pause).then((island) => {
      if (gone) return island.dispose()
      built = island
      setScene(island)
    }, () => onFail?.())
    return () => {
      gone = true
      built?.dispose()
    }
    // Built once per canvas; later changes animate through update().
  }, [])

  if (!scene) return null
  return (
    <Canvas
      flat
      aria-hidden="true"
      dpr={props.still ? 1 : Math.min(window.devicePixelRatio, limit)}
      frameloop={props.running && compiled ? 'always' : 'never'}
      camera={{ fov: 30, near: 2, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'default', failIfMajorPerformanceCaveat: !props.still }}
      onCreated={({ gl }) => {
        if (!props.still && drawsInSoftware(gl.getContext())) return onFail?.()
        gl.domElement.addEventListener('webglcontextlost', () => onFail?.(), { once: true })
      }}
    >
      <Island
        {...props}
        scene={scene}
        onCompiled={() => setCompiled(true)}
        onSlow={(average) => {
          if (average > HOPELESS) onFail?.()
          else if (quality < RESOLUTIONS.length - 1) setQuality(quality + 1)
          else if (average > UNUSABLE) onFail?.()
        }}
      />
    </Canvas>
  )
}
