import { Link, useLocation } from 'react-router'
import { ErrorNotice } from '../../components/ErrorNotice'
import { TYPE_LABEL } from '../activities/queries'
import { useBackendStatus } from '../auth/session-hooks'
import { useMyActivities } from './queries'

export default function TeacherPage() {
  const { status } = useBackendStatus()
  const notice: string | undefined = useLocation().state?.notice
  const { data: mine, error, refetch } = useMyActivities()
  const waiting = mine?.reduce((sum, activity) => sum + activity.pending, 0) ?? 0
  // Work to review comes first; the newest activity leads within each group.
  const ordered = mine && [...mine.filter((activity) => activity.pending), ...mine.filter((activity) => !activity.pending)]

  return (
    <div className="wrap py-10 lg:py-16">
      {notice && <p role="status" className="mb-8 rounded-xl bg-leaf-deep p-4 font-semibold text-white">{notice}</p>}
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="text-[clamp(2.5rem,6vw,4rem)]">My activities</h1>
          {mine && mine.length > 0 && (
            <p className="mt-2 text-lg">{waiting ? `${waiting} ${waiting === 1 ? 'submission is' : 'submissions are'} waiting for you.` : 'Nothing is waiting for you.'}</p>
          )}
        </div>
        <Link to="/teacher/new" className="btn">Create an activity</Link>
      </div>

      <div className="mt-8">
        {error && !mine ? <ErrorNotice error={error} onRetry={() => void refetch()} />
          : !ordered ? (
            <div role="status">
              <p className="mb-4">{status === 'waking' ? 'The server is waking up. This can take a minute or two.' : 'Loading your activities…'}</p>
              {[0, 1].map((i) => <div key={i} className="skeleton mb-3 h-20" />)}
            </div>
          ) : ordered.length === 0 ? (
            <p className="max-w-lg text-lg">You have not created anything yet. Start with a short lesson and a quiz, or set a challenge to do at home.</p>
          ) : (
            <ul className="border-t border-line">
              {ordered.map((activity) => (
                <li key={activity.activity_id} className="border-b border-line">
                  <Link to={`/teacher/activities/${encodeURIComponent(activity.slug)}`} className="group grid grid-cols-[1fr_auto] items-center gap-x-6 py-5">
                    <span className="min-w-0">
                      <span className="block font-display text-xl font-bold break-words underline-offset-4 group-hover:underline sm:text-2xl">{activity.title}</span>
                      <span className="block break-words text-ink-soft">{TYPE_LABEL[activity.type]}: {activity.description}</span>
                      {activity.pending > 0 && <span className="mt-1.5 block w-fit rounded bg-marigold px-2.5 py-0.5 text-sm font-semibold">{activity.pending} to review</span>}
                    </span>
                    <span className="text-right">
                      <span className="block font-display text-2xl font-bold tabular-nums">{activity.submissions}</span>{' '}
                      <span className="text-sm text-ink-soft">{activity.submissions === 1 ? 'submission' : 'submissions'}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
      </div>
    </div>
  )
}
