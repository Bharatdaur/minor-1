import { useQueries } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Link, useLocation } from 'react-router'
import { ErrorNotice } from '../../components/ErrorNotice'
import { TYPE_LABEL, useActivities } from '../activities/queries'
import { useBackendStatus, useSession } from '../auth/session-hooks'
import { submissionsQuery } from './queries'

export default function TeacherPage() {
  const { session } = useSession()
  const { status } = useBackendStatus()
  const published: string | undefined = useLocation().state?.published
  const { data, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useActivities()

  // The backend cannot filter by teacher, so read the whole list and pick out this teacher's activities.
  const more = hasNextPage && !isFetchingNextPage && !error
  useEffect(() => { if (more) void fetchNextPage() }, [more, fetchNextPage])

  const mine = (data?.pages.flatMap((page) => page.activities) ?? [])
    .filter((activity) => activity.author.toLowerCase() === session?.email.toLowerCase())
    .reverse()
  const details = useQueries({ queries: mine.map(({ slug }) => submissionsQuery(slug)) })
  const loading = !error && (!data || hasNextPage)

  return (
    <div className="wrap py-10 lg:py-16">
      {published && <p role="status" className="mb-8 rounded-xl bg-leaf-deep p-4 font-semibold text-white">“{published}” is published. Students can see it now.</p>}
      <div className="flex flex-wrap items-end justify-between gap-5">
        <h1 className="text-[clamp(2.5rem,6vw,4rem)]">My activities</h1>
        <Link to="/teacher/new" className="btn">Create an activity</Link>
      </div>

      <div className="mt-8">
        {mine.length > 0 && (
          <ul className="border-t border-line">
            {mine.map((activity, i) => {
              const count = details[i]?.data?.submissions
              return (
                <li key={activity.activity_id} className="border-b border-line">
                  <Link to={`/teacher/activities/${encodeURIComponent(activity.slug)}`} className="group grid grid-cols-[1fr_auto] items-center gap-x-6 py-5">
                    <span className="min-w-0">
                      <span className="block font-display text-xl font-bold break-words underline-offset-4 group-hover:underline sm:text-2xl">{activity.title}</span>
                      <span className="block break-words text-ink-soft">{TYPE_LABEL[activity.type]}: {activity.description}</span>
                    </span>
                    <span className="text-right">
                      <span className="block font-display text-2xl font-bold tabular-nums">{count ?? '–'}</span>{' '}
                      <span className="text-sm text-ink-soft">{count === 1 ? 'submission' : 'submissions'}</span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
        {loading && (
          <div role="status" className="mt-4">
            <p className="mb-4">{status === 'waking' ? 'The server is waking up. This can take a minute or two.' : 'Looking for your activities…'}</p>
            <div className="skeleton h-20" />
          </div>
        )}
        {error && <div className="mt-6"><ErrorNotice error={error} onRetry={() => void (data ? fetchNextPage() : refetch())} /></div>}
        {!loading && !error && mine.length === 0 && (
          <p className="max-w-lg text-lg">You have not created anything yet. Start with a short lesson and a quiz, or set a challenge to do at home.</p>
        )}
      </div>
    </div>
  )
}
