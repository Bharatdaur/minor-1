import { useEffect } from 'react'
import { Link } from 'react-router'
import { ErrorNotice } from '../../components/ErrorNotice'
import { IslandView } from '../../components/IslandView'
import { ActivityRows } from '../activities/ActivityRows'
import { useActivities } from '../activities/queries'
import { useBackendStatus } from '../auth/session-hooks'
import { levelFor, nextLevel } from '../progress/levels'
import { bySlug, useHistory, useProfile } from './queries'

const SHOWN = 4

export default function DashboardPage() {
  const { data: profile, error, refetch } = useProfile()
  const { status } = useBackendStatus()

  if (!profile) {
    return (
      <div className="wrap py-16">
        {error ? <ErrorNotice error={error} onRetry={() => void refetch()} /> : (
          <div role="status">
            <p className="mb-4">{status === 'waking' ? 'The server is waking up. This can take a minute or two.' : 'Loading your island…'}</p>
            <div className="skeleton h-16 max-w-md" />
            <div className="skeleton mt-4 h-64 max-w-2xl" />
          </div>
        )}
      </div>
    )
  }

  const points = profile.ecopoints
  const level = levelFor(points)
  const next = nextLevel(points)
  const share = next ? ((points - level.min) / (next.level.min - level.min)) * 100 : 100
  return (
    <>
      <section className="bg-sky">
        <div className="wrap grid items-center gap-x-10 gap-y-2 py-6 lg:grid-cols-[1.15fr_1fr] lg:py-8">
          <div className="lg:order-2">
            <h1 className="text-[clamp(2.25rem,5vw,3.75rem)] break-words">{profile.name}'s island</h1>
            <p className="mt-5 font-display text-2xl font-bold">{level.name}</p>
            <p className="font-display text-6xl font-bold tabular-nums">{points}</p>
            <p>Eco Points</p>
            <div
              role="progressbar"
              aria-label={next ? `Progress to ${next.level.name}` : 'Highest level reached'}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(share)}
              className="mt-5 h-3 max-w-md overflow-hidden rounded-full bg-soil"
            >
              <div className="h-full bg-leaf-deep" style={{ width: `${share}%` }} />
            </div>
            <p className="mt-2 max-w-md">{next ? `${next.pointsToGo} more points to reach ${next.level.name}.` : 'You have reached the highest level.'}</p>
            <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-3">
              <div><dt>Activity streak</dt><dd className="font-display text-2xl font-bold tabular-nums">{profile.streak}</dd></div>
              <div><dt>Scholar number</dt><dd className="font-display text-2xl font-bold break-all">{profile.scholar_no}</dd></div>
            </dl>
            <Link to="/leaderboard" className="btn-quiet mt-6">See the leaderboard</Link>
          </div>
          <IslandView points={points} className="mx-auto w-full max-w-[min(38rem,50svh)] lg:max-w-152" />
        </div>
      </section>
      <Reviews />
      <NextUp />
    </>
  )
}

/** Challenges that need a change, then those the teacher still has. */
function Reviews() {
  const { data: history = [] } = useHistory()
  const back = history.filter((item) => item.status === 'rejected')
  const waiting = history.filter((item) => item.status === 'pending')
  if (!back.length && !waiting.length) return null
  return (
    <section aria-labelledby="reviews" className="wrap pt-12 lg:pt-16">
      <h2 id="reviews" className="text-[clamp(1.9rem,4vw,2.75rem)]">With your teacher</h2>
      <ul className="mt-6 grid gap-3">
        {back.map((item) => (
          <li key={item.slug} className="border-l-4 border-soil bg-white p-5">
            <p className="font-display text-xl font-bold break-words">{item.title} needs a change</p>
            <p className="mt-1 break-words whitespace-pre-line">{item.feedback}</p>
            <Link to={`/activities/${encodeURIComponent(item.slug)}`} className="btn mt-4">Try again<span className="sr-only"> with {item.title}</span></Link>
          </li>
        ))}
        {waiting.map((item) => (
          <li key={item.slug} className="border-l-4 border-sky-deep bg-white p-5">
            <p className="font-display text-xl font-bold break-words">{item.title}</p>
            <p className="mt-1">Waiting to be checked. You get the points when it is approved.</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

function NextUp() {
  const { data, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useActivities()
  const activities = data?.pages.flatMap((page) => page.activities) ?? []
  const history = useHistory()
  const checking = history.isPending
  const mine = bySlug(history.data)
  const open = activities.filter((activity) => !mine.has(activity.slug))

  // Look further down the list when everything loaded so far is finished.
  const lookFurther = !checking && !!data && open.length < SHOWN && hasNextPage && !isFetchingNextPage && !error
  useEffect(() => { if (lookFurther) void fetchNextPage() }, [lookFurther, fetchNextPage])

  // One lesson and one challenge first, so learning always sits next to doing.
  const first = [open.find((a) => a.type === 'Learning'), open.find((a) => a.type === 'Challange')].filter((a) => a !== undefined)
  const shown = [...first, ...open.filter((activity) => !first.includes(activity))].slice(0, SHOWN)
  const busy = !error && (!data || checking || isFetchingNextPage)

  return (
    <section aria-labelledby="next" className="wrap py-12 lg:py-16">
      <h2 id="next" className="text-[clamp(1.9rem,4vw,2.75rem)]">Grow it further</h2>
      <div className="mt-6">
        {error && !data ? <ErrorNotice error={error} onRetry={() => void refetch()} />
          : busy ? <div role="status"><span className="sr-only">Finding activities…</span>{[0, 1].map((i) => <div key={i} className="skeleton mb-3 h-24" />)}</div>
          : shown.length ? <ActivityRows activities={shown} />
          : activities.length ? <p className="text-lg">You have done every activity. New ones appear here when a teacher adds them.</p>
          : <p className="text-lg">There are no activities yet. They appear here when a teacher adds them.</p>}
      </div>
      {shown.length > 0 && <Link to="/activities" className="btn-quiet mt-8">See all activities</Link>}
    </section>
  )
}
