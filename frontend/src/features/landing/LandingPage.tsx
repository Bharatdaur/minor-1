import { memo, useCallback, useRef, useState } from 'react'
import { Link } from 'react-router'
import { IslandFrame } from '../../components/IslandView'
import type { Snap } from '../../three/IslandCanvas'
import { MAX_TREES, STOPS, TREE_SPOTS, type Tree, type World } from '../../three/journey'
import { useBackendStatus } from '../auth/session-hooks'
import { levelFor } from '../progress/levels'
import { savePostcard } from './postcard'
import { ActStop, DigStop, GrowStop, LearnStop, TonightStop, type Deed } from './stops'
import { useJourney, useWide } from './useJourney'

const START_POINTS = 640
const NO_DEEDS: ReadonlySet<Deed> = new Set()

type Choices = { learned: boolean; done: ReadonlySet<Deed>; points: number; layer: number | null; showers: number }

/** What the island looks like at a stop: the 3D state, the matching still image, and a description. */
function islandAt(id: string, { learned, done, points, layer, showers }: Choices): { world: World; still: string; label: string } {
  const lit = done.has('power')
  const morning: World = { points: START_POINTS, stream: true, litter: false, lit: false, band: null, showers }
  // The dry spell lasts until the question is answered.
  const dry: World = { ...morning, stream: learned }
  const level = levelFor(points)
  switch (id) {
    case 'learn':
      return learned
        ? { world: dry, still: 'learn', label: 'The stream is flowing and falls off the edge of the island.' }
        : { world: dry, still: 'learn-dry', label: 'A dry stream bed on the island.' }
    case 'act':
      return {
        world: { ...dry, points: done.has('plant') ? 920 : START_POINTS, litter: !done.has('lunch'), lit },
        still: done.size ? 'act-done' : 'act',
        label: done.size ? 'The island after your challenges.' : 'Litter scattered near a solar panel on the island.',
      }
    case 'grow':
      return {
        world: { ...morning, points, stream: null, lit },
        still: level.id,
        label: `Floating island at ${level.name} level. ${level.island}.`,
      }
    case 'dig':
      return { world: { ...morning, points, stream: null, lit, band: layer }, still: 'dig', label: 'The layers of soil under the island.' }
    case 'tonight':
      return {
        world: { ...morning, points: 1200, stream: true, lit: true },
        still: 'tonight',
        label: 'The island at night, fully grown, with lamps lit.',
      }
    default:
      return { world: morning, still: 'arrive', label: 'A floating island in the morning, with a stream, a waterfall, trees and a small school.' }
  }
}

export default function LandingPage() {
  const wide = useWide()
  const { root, stage, sun, moon, stars, progress, stop } = useJourney(wide)
  const [live, setLive] = useState(false)
  const [trees, setTrees] = useState<Tree[]>([])
  const [learned, setLearned] = useState(false)
  const [done, setDone] = useState(NO_DEEDS)
  const [points, setPoints] = useState(START_POINTS)
  const [layer, setLayer] = useState<number | null>(null)
  const [showers, setShowers] = useState(0)
  const snap = useRef<Snap | null>(null)
  useBackendStatus()

  const plant = useCallback((tree: Tree) => setTrees((now) => (now.length < MAX_TREES ? [...now, tree] : now)), [])
  const plantNext = () => {
    const free = TREE_SPOTS.find((spot) => trees.every((tree) => Math.hypot(tree.x - spot.x, tree.z - spot.z) > 0.35))
    plant(free ?? TREE_SPOTS[trees.length % TREE_SPOTS.length]!)
  }
  const toggle = useCallback((deed: Deed) => setDone((now) => {
    const next = new Set(now)
    if (!next.delete(deed)) next.add(deed)
    return next
  }), [])

  const rain = useCallback(() => setShowers((now) => now + 1), [])
  const treeCount = trees.length
  const postcard = useCallback(() => savePostcard(snap.current?.() ?? null, treeCount), [treeCount])

  const { id, shift } = STOPS[stop]!
  const { world, still, label } = islandAt(id, { learned, done, points, layer, showers })

  return (
    <>
      <div ref={root} className="relative bg-sky">
        <div ref={stage} className="sticky top-0 z-10 h-[46svh] overflow-hidden bg-sky lg:z-0 lg:-mb-[100svh] lg:h-svh">
          <div ref={stars} aria-hidden="true" className="stars absolute inset-0 opacity-0" />
          <div ref={sun} aria-hidden="true" className="absolute top-0 left-0 size-16 rounded-full bg-[#FFE9A8] lg:size-28" />
          <div ref={moon} aria-hidden="true" className="absolute top-0 left-0 size-12 overflow-hidden rounded-full bg-[#E9F0F5] lg:size-20">
            <span className="absolute top-1/4 left-1/4 size-1/4 rounded-full bg-[#CBD8E2]" />
            <span className="absolute top-1/2 left-3/5 size-1/6 rounded-full bg-[#CBD8E2]" />
          </div>
          <IslandFrame
            world={world}
            still={still}
            label={label}
            progress={progress}
            beside={wide}
            trees={trees}
            onPlant={id === 'arrive' ? plant : undefined}
            onRain={id === 'arrive' || id === 'grow' ? rain : undefined}
            snap={snap}
            onLive={setLive}
            className="absolute inset-0"
            // In step with the sideways shift in three/journey.ts.
            imageClassName={`inset-y-0 left-1/2 my-auto size-[min(46svh,100vw)] max-w-none -translate-x-1/2 lg:size-[min(100svh,57vw)] ${shift > 0 ? 'lg:left-[70%]' : 'lg:left-[30%]'}`}
          />
        </div>

        <div className="pointer-events-none sticky top-0 z-20 -mt-[46svh] h-[46svh] lg:mt-0 lg:-mb-[100svh] lg:h-svh">
          <nav
            aria-label="Stops of the day"
            className="pointer-events-auto absolute bottom-1.5 left-1/2 flex -translate-x-1/2 rounded-full bg-paper px-1.5 lg:top-1/2 lg:right-4 lg:bottom-auto lg:left-auto lg:translate-x-0 lg:-translate-y-1/2 lg:flex-col lg:px-0 lg:py-1.5"
          >
            {STOPS.map((item, index) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                aria-label={item.label}
                aria-current={index === stop ? 'step' : undefined}
                className="group relative grid size-8 place-items-center rounded-full"
              >
                <span className="size-2.5 rounded-full border-2 border-ink group-hover:bg-ink group-aria-[current]:size-4 group-aria-[current]:bg-ink" />
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 right-full mr-3 hidden -translate-y-1/2 rounded-md bg-ink px-2.5 py-1 text-sm font-semibold text-white lg:group-hover:block lg:group-focus-visible:block"
                >
                  {item.label}
                </span>
              </a>
            ))}
          </nav>
        </div>

        <section
          id="arrive"
          data-stop
          className="pointer-events-none relative flex scroll-mt-[46svh] items-start pt-6 pb-24 lg:min-h-svh lg:scroll-mt-0 lg:items-center lg:py-24"
        >
          <div className="wrap">
            <div className="pointer-events-auto w-fit max-w-full">
              <h1 className="text-[clamp(2rem,10.2vw,4rem)] leading-none lg:text-[clamp(2.9rem,4.5vw,5rem)]">
                <span className="block">Help the planet.</span> <span className="block">Grow your island.</span>
              </h1>
              <p className="mt-5 max-w-md text-lg">
                EcoQuest turns environmental lessons and real eco challenges into an island that grows with every one you finish.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link to="/activities" className="btn">Browse activities</Link>
                {live && (
                  <>
                    <button className="btn-quiet" disabled={trees.length === MAX_TREES} onClick={plantNext}>Plant a tree</button>
                    <button className="btn-quiet" onClick={rain}>Make it rain</button>
                  </>
                )}
              </div>
              <p role="status" className="mt-4 min-h-7">
                {live && (trees.length === 0 ? 'Or tap the island to plant, and a cloud for rain.'
                  : trees.length < MAX_TREES ? `${trees.length} of ${MAX_TREES} trees planted.`
                  : `All ${MAX_TREES} trees planted. Scroll to spend the day here.`)}
              </p>
            </div>
          </div>
        </section>
        <LearnStop onAnswer={setLearned} />
        <ActStop done={done} onToggle={toggle} />
        <GrowStop points={points} onChange={setPoints} />
        <DigStop open={layer} onOpen={setLayer} />
        <TonightStop onPostcard={postcard} />
      </div>
      <Roles />
    </>
  )
}

const ROLES = [
  { who: 'Students', text: 'Take lessons, pass quizzes and complete challenges. Your island shows how far you have come.' },
  { who: 'Teachers', text: 'Write lessons with quizzes, set real-world challenges and approve what students submit.' },
  { who: 'Schools', text: 'Create and manage accounts, with separate access for HR and student managers.' },
]

const Roles = memo(function Roles() {
  return (
    <section aria-labelledby="roles" className="relative bg-night text-white">
      <div className="wrap py-16 lg:py-24">
        <h2 id="roles" className="max-w-2xl text-[clamp(2rem,4.5vw,3.25rem)]">One island each. One school together.</h2>
        <dl className="mt-10 grid gap-8 md:grid-cols-3 md:gap-12">
          {ROLES.map((role) => (
            <div key={role.who}>
              <dt className="font-display text-2xl font-bold">{role.who}</dt>
              <dd className="mt-2 max-w-sm text-lg">{role.text}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-12 max-w-2xl">Designed in line with the National Education Policy 2020 and Mission LiFE, India's programme for sustainable everyday habits.</p>
      </div>
    </section>
  )
})
