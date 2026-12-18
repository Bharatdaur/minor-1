import { memo, useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import { homeFor, useSession } from '../auth/session-hooks'
import { LEVELS, levelFor, nextLevel, POINTS } from '../progress/levels'
import { weeklyPoints, weeksToLevels } from './planner'
import { Stop } from './Stop'

const ANSWERS = ['About 3%', 'About 15%', 'About 30%', 'About 50%']
const RIGHT = 0

export const LearnStop = memo(function LearnStop({ onAnswer }: { onAnswer: (right: boolean) => void }) {
  const [picked, setPicked] = useState<number | null>(null)
  const pick = (index: number) => {
    setPicked(index)
    onAnswer(index === RIGHT)
  }
  return (
    <Stop id="learn" side="right" title="Learn something. Bring back the stream.">
      <p className="mt-3 text-lg">The stream has run dry. Answer this sample question to fill it.</p>
      <p id="question" className="mt-5 text-lg font-semibold">How much of the water on Earth is fresh water?</p>
      <div role="group" aria-labelledby="question" className="mt-3 grid grid-cols-2 gap-2">
        {ANSWERS.map((answer, index) => (
          <button
            key={answer}
            aria-pressed={picked === index}
            onClick={() => pick(index)}
            className={`min-h-12 rounded-lg border-2 border-ink px-3 font-semibold not-aria-pressed:hover:bg-sky aria-pressed:text-white ${index === RIGHT ? 'aria-pressed:border-leaf-deep aria-pressed:bg-leaf-deep' : 'aria-pressed:border-danger aria-pressed:bg-danger'}`}
          >
            {answer}
          </button>
        ))}
      </div>
      <p role="status" className="mt-4 min-h-18">
        {picked === null && 'In EcoQuest, your teacher sets the lessons and each one ends with a quiz.'}
        {picked === RIGHT && 'Right, and the stream is flowing again. Only about 3% is fresh, and most of that is locked in ice.'}
        {picked !== null && picked !== RIGHT && 'Not quite. It is about 3%, and most of that is locked in ice. Pick 3% to fill the stream.'}
      </p>
    </Stop>
  )
})

export type Deed = 'lunch' | 'plant' | 'power'
const DEEDS: { id: Deed; title: string; before: string; after: string }[] = [
  { id: 'lunch', title: 'Pack a plastic-free lunch', before: 'Clears the litter', after: 'The litter is gone' },
  { id: 'plant', title: 'Plant a sapling', before: 'Adds more trees', after: 'New trees are up' },
  { id: 'power', title: 'Switch off for an hour', before: 'Lights the solar panel', after: 'The lamps run on sunlight' },
]

export const ActStop = memo(function ActStop({ done, onToggle }: { done: ReadonlySet<Deed>; onToggle: (deed: Deed) => void }) {
  return (
    <Stop id="act" side="left" title="Act on it, away from the screen.">
      <p className="mt-3 text-lg">Challenges happen in real life. Try these three samples and watch what each one changes.</p>
      <ul className="mt-5 grid gap-2">
        {DEEDS.map((deed) => {
          const on = done.has(deed.id)
          return (
            <li key={deed.id}>
              <button
                aria-pressed={on}
                onClick={() => onToggle(deed.id)}
                className="flex w-full items-center gap-4 rounded-lg border-2 border-ink px-4 py-2.5 text-left not-aria-pressed:hover:bg-sky aria-pressed:border-leaf-deep aria-pressed:bg-leaf-deep aria-pressed:text-white"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" className="size-7 shrink-0 fill-none stroke-current stroke-2">
                  <circle cx="12" cy="12" r="10" />
                  {on && <path d="m7 12.5 3.5 3.5L17 9" strokeWidth="2.5" />}
                </svg>
                <span>
                  <span className="block font-semibold">{deed.title}</span>
                  <span className="block text-sm">{on ? deed.after : deed.before}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="mt-4">For a real challenge you send a link or a few lines as proof, and your teacher approves it.</p>
    </Stop>
  )
})

const MAX = 1200

export function GrowStop({ points, onChange }: { points: number; onChange: (points: number) => void }) {
  const level = levelFor(points)
  const next = nextLevel(points)
  return (
    <Stop id="grow" side="right" title="Grow through four levels.">
      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4">
        <label htmlFor="points" className="font-semibold">Drag to add Eco Points</label>
        <p className="font-display text-2xl font-bold tabular-nums">{points} points</p>
      </div>
      <input
        id="points"
        type="range"
        min={0}
        max={MAX}
        step={10}
        value={points}
        aria-valuetext={`${points} points, ${level.name}`}
        onChange={(event) => onChange(Number(event.target.value))}
        className="points-slider"
        style={{ '--fill': `${(points / MAX) * 100}%` } as CSSProperties}
      />
      <ul className="mt-2 grid grid-cols-2 gap-2">
        {LEVELS.map((item) => (
          <li key={item.id}>
            <button
              aria-pressed={item.id === level.id}
              onClick={() => onChange(item.min)}
              className="h-full w-full rounded-lg px-3 py-2 text-left not-aria-pressed:hover:bg-sky aria-pressed:bg-ink aria-pressed:text-white"
            >
              <span className="block font-display text-lg leading-tight font-bold">{item.name}</span>
              <span className="text-sm">from {item.min} points</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-4 min-h-18">
        {level.island}. {next ? `${next.pointsToGo} more points to reach ${next.level.name}.` : 'This is the highest level.'}
      </p>
    </Stop>
  )
}

const LAYERS = [
  { points: POINTS.lesson, title: 'Finish a lesson quiz', text: 'Any score earns this. You can take each quiz once, so read the lesson first.', style: 'bg-[#5F2D18]', pad: 'py-2' },
  { points: POINTS.lessonWithBonus, title: `Score ${POINTS.bonusThreshold}% or more`, text: 'The lesson points plus a bonus of 20 for knowing your stuff.', style: 'bg-soil-deep', pad: 'py-4' },
  { points: POINTS.challenge, title: 'Complete a challenge', text: 'Doing something real is worth the most. You get the points when your teacher approves it.', style: 'bg-rock', pad: 'py-6' },
]

export const DigStop = memo(function DigStop({ open, onOpen }: { open: number | null; onOpen: (layer: number | null) => void }) {
  return (
    <Stop id="dig" side="left" title="Dig into the points.">
      <p className="mt-3 text-lg">Every island stands on what you have done. Open a layer to see what it is worth.</p>
      <ul className="on-dark mt-5 overflow-hidden rounded-xl text-white">
        {LAYERS.map((layer, index) => (
          <li key={layer.title} className={layer.style}>
            <h3 className="tracking-normal">
              <button
                aria-expanded={open === index}
                aria-controls={`layer-${index}`}
                onClick={() => onOpen(open === index ? null : index)}
                className={`flex w-full items-baseline gap-4 px-4 text-left -outline-offset-4! hover:bg-white/10 ${layer.pad}`}
              >
                <span className="w-16 text-3xl tabular-nums">+{layer.points}</span>
                <span className="font-sans text-lg font-semibold">{layer.title}</span>
              </button>
            </h3>
            <p id={`layer-${index}`} hidden={open !== index} className="px-4 pb-4 pl-24">{layer.text}</p>
          </li>
        ))}
      </ul>
    </Stop>
  )
})

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const button = 'size-12 rounded-lg border-2 border-white text-2xl leading-none font-semibold not-disabled:hover:bg-white not-disabled:hover:text-ink'
  return (
    <div role="group" aria-label={label} className="flex items-center justify-between gap-3">
      <span className="font-semibold">{label}</span>
      <span className="flex items-center gap-2">
        <button className={button} aria-label={`Fewer ${label.toLowerCase()}`} disabled={value === 0} onClick={() => onChange(value - 1)}>−</button>
        <output className="w-8 text-center font-display text-2xl font-bold tabular-nums">{value}</output>
        <button className={button} aria-label={`More ${label.toLowerCase()}`} disabled={value === 5} onClick={() => onChange(value + 1)}>+</button>
      </span>
    </div>
  )
}

export const TonightStop = memo(function TonightStop({ onPostcard }: { onPostcard: () => Promise<void> }) {
  const [saving, setSaving] = useState<'idle' | 'busy' | 'saved' | 'failed'>('idle')
  const save = async () => {
    setSaving('busy')
    setSaving(await onPostcard().then(() => 'saved' as const, () => 'failed' as const))
  }
  const [lessons, setLessons] = useState(1)
  const [challenges, setChallenges] = useState(1)
  const { session } = useSession()
  const points = weeklyPoints(lessons, challenges)
  const rows = weeksToLevels(points)
  const longest = rows.at(-1)?.weeks ?? 1
  return (
    <Stop id="tonight" side="right" dark title="Plan your week before you sleep.">
      <div className="mt-5 grid gap-3">
        <Stepper label="Lessons a week" value={lessons} onChange={setLessons} />
        <Stepper label="Challenges a week" value={challenges} onChange={setChallenges} />
      </div>
      <div role="status" className="mt-5">
        <p>{points ? `That is ${points} points a week if you score ${POINTS.bonusThreshold}% or more.` : 'Add a lesson or a challenge to see how far it takes you.'}</p>
        <ul className="mt-3 grid gap-2.5">
          {rows.map(({ level, weeks }) => (
            <li key={level.id}>
              <span className="flex justify-between gap-3">
                <span className="font-semibold">{level.name}</span>
                <span className="tabular-nums">{weeks === null ? 'Not yet' : weeks === 1 ? '1 week' : `${weeks} weeks`}</span>
              </span>
              <span aria-hidden="true" className="mt-1 block h-2 rounded-full bg-white/15">
                <span className="block h-full rounded-full bg-marigold" style={{ width: weeks ? `${(weeks / longest) * 100}%` : 0 }} />
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link to={session ? homeFor(session) : '/login'} className="btn-sun grow px-4">Start your island</Link>
        <button
          className="min-h-12 grow rounded-xl border-2 border-white px-4 font-semibold not-disabled:hover:bg-white not-disabled:hover:text-ink"
          disabled={saving === 'busy'}
          onClick={() => void save()}
        >
          {saving === 'busy' ? 'Saving…' : 'Save a postcard'}
        </button>
      </div>
      <p role="status" className={saving === 'saved' || saving === 'failed' ? 'mt-3' : 'sr-only'}>
        {saving === 'saved' && 'Postcard saved. Look in your downloads.'}
        {saving === 'failed' && 'The postcard could not be made in this browser.'}
      </p>
    </Stop>
  )
})
