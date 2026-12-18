import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { IslandView } from '../../components/IslandView'
import { levelFor, nextLevel } from '../progress/levels'
import type { Outcome } from './queries'

/** Shown right after a submission: the island grows from the old total to the new one. */
export function Reward({ outcome, detail }: { outcome: Outcome; detail: string }) {
  const { before, total, earned, streak } = outcome
  const [points, setPoints] = useState(before)
  const heading = useRef<HTMLHeadingElement>(null)
  const level = levelFor(total)
  const levelUp = earned > 0 && level.id !== levelFor(before).id
  const next = nextLevel(total)

  useEffect(() => {
    heading.current?.focus()
    // If the 3D island never starts, still show the new level.
    const timer = setTimeout(() => setPoints(total), 4000)
    return () => clearTimeout(timer)
  }, [total])

  return (
    <div className="flex-1 bg-sky">
      <div className="wrap grid items-center gap-x-10 gap-y-4 py-8 lg:grid-cols-[1.1fr_1fr] lg:py-12">
        <IslandView points={points} onLive={(live) => { if (live) setTimeout(() => setPoints(total), 500) }} className="mx-auto w-full max-w-[min(38rem,48svh)] lg:max-w-152" />
        <div>
          <h1 ref={heading} tabIndex={-1} className="text-[clamp(2.25rem,5vw,3.75rem)] outline-none">
            {levelUp ? `You are now ${/^[AEIOU]/.test(level.name) ? 'an' : 'a'} ${level.name}` : 'Your island just grew'}
          </h1>
          {earned > 0 && (
            <p className="mt-5 w-fit rounded-xl bg-marigold px-5 py-2 font-display text-4xl font-bold tabular-nums">+{earned} points</p>
          )}
          <p className="mt-4 max-w-md text-lg">{earned > 0 ? detail : 'Your work is in. No points have been added yet.'}</p>
          <p className="mt-2 max-w-md text-lg">
            You have {total} Eco Points and an activity streak of {streak}.{' '}
            {next ? `${next.pointsToGo} more to reach ${next.level.name}.` : 'You are at the highest level.'}
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/dashboard" className="btn">See my island</Link>
            <Link to="/activities" className="btn-quiet">Find another activity</Link>
          </div>
        </div>
      </div>
    </div>
  )
}
