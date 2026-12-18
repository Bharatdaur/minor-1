import { Raycaster, Vector3, type InstancedMesh } from 'three'
import { expect, test } from 'vitest'
import { MAX_TREES, TREE_SPOTS, type World } from './journey'
import { IslandScene } from './scene'

const world = (change: Partial<World> = {}): World =>
  ({ points: 640, stream: null, litter: false, lit: false, band: null, ...change })

const visibleParts = (island: IslandScene) => {
  let parts = 0
  island.root.traverseVisible((o) => { parts += (o as InstancedMesh).count ?? 1 })
  return parts
}
const down = (x: number, z: number) => new Raycaster(new Vector3(x, 9, z), new Vector3(0, -1, 0))

test('the island builds in steps and grows with points', async () => {
  let pauses = 0
  const island = await IslandScene.create(async () => { pauses++ })
  expect(pauses).toBeGreaterThan(5)
  const counts = [0, 200, 500, 1000, 1200].map((points) => {
    island.update(0, world({ points }), true)
    return visibleParts(island)
  })
  expect(counts).toEqual([...counts].sort((a, b) => a - b))
  expect(new Set(counts).size).toBe(5)
  island.dispose()
})

test('litter and trees answer to the visitor', async () => {
  const island = await IslandScene.create(async () => {})
  const count = (change: Partial<World>) => {
    island.update(0, world(change), true)
    return visibleParts(island)
  }
  expect(count({ litter: true })).toBe(count({ litter: false }) + 14)
  const before = count({})
  island.setTrees([{ x: 1.5, z: 1.75 }, { x: 0.9, z: 1.3 }])
  expect(count({})).toBe(before + 2)
  island.dispose()
})

test('whenever the stream flows it goes over the edge, and only Planet Guardian has the full fall', async () => {
  const island = await IslandScene.create(async () => {})
  const look = (change: Partial<World>) => {
    island.update(0, world(change), true)
    return [island.waterReach, island.waterfallWidth]
  }
  expect(look({ points: 640, stream: true })).toEqual([2, 0]) // the opening island
  expect(look({ points: 640, stream: false })).toEqual([0, 0])
  expect(look({ points: 199 })).toEqual([2, 0])
  expect(look({ points: 100 })).toEqual([0, 0])
  expect(look({ points: 999 })[1]).toBeLessThan(1)
  expect(look({ points: 1000 })).toEqual([2, 1])
  island.dispose()
})

test('water takes time to arrive and to drain, and can change its mind', async () => {
  const island = await IslandScene.create(async () => {})
  const run = (stream: boolean, seconds: number) => {
    for (let t = 0; t < seconds; t += 0.05) island.update(0.05, world({ stream }))
    return island.waterReach
  }
  island.update(0, world({ stream: false }), true)
  const partly = run(true, 0.5)
  expect(partly).toBeGreaterThan(0)
  expect(partly).toBeLessThan(1)
  expect(run(true, 2)).toBe(2)
  run(false, 0.4)
  expect(run(true, 2)).toBe(2)
  expect(run(false, 3)).toBe(0)
  island.dispose()
})

test('each request makes one shower, and asking during rain changes nothing', async () => {
  const island = await IslandScene.create(async () => {})
  const run = (showers: number, seconds: number) => {
    for (let t = 0; t < seconds; t += 0.05) island.update(0.05, world({ showers }))
    return island.raining
  }
  island.update(0, world({ showers: 3 }), true)
  expect(island.raining).toBe(false) // coming back to the page does not replay old rain
  expect(run(4, 1)).toBe(true)
  expect(run(5, 1)).toBe(true)
  expect(run(5, 3)).toBe(false)
  expect(run(6, 1)).toBe(true)
  island.dispose()
})

test('every spot used by the plant button is free land', async () => {
  const island = await IslandScene.create(async () => {})
  island.root.updateMatrixWorld(true)
  expect(TREE_SPOTS.filter(({ x, z }) => !island.spot(down(x, z)))).toEqual([])
  expect(TREE_SPOTS).toHaveLength(MAX_TREES)
  expect(island.spot(down(1.95, 0.3))).toBeNull() // the school
  island.dispose()
})

test('trees can be planted on land only', async () => {
  const island = await IslandScene.create(async () => {})
  island.root.updateMatrixWorld(true)
  expect(island.spot(down(1.5, 1.75))).toMatchObject({ x: 1.5, z: 1.75 })
  expect(island.spot(down(9, 9))).toBeNull()
  expect(island.spot(down(0.55, -0.95))).toBeNull() // the stream's source
  island.dispose()
})
