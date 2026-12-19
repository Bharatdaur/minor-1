import { useState } from 'react'
import { ErrorNotice } from '../../components/ErrorNotice'
import type { ActivityType } from '../../lib/api/schemas'
import { useBackendStatus } from '../auth/session-hooks'
import { bySlug, useHistory } from '../student/queries'
import { ActivityRows } from './ActivityRows'
import { useActivities } from './queries'

const FILTERS: { value: ActivityType | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'Learning', label: 'Lessons' },
  { value: 'Challange', label: 'Challenges' },
]

export default function ActivitiesPage() {
  const [filter, setFilter] = useState<ActivityType | 'all'>('all')
  const { data, error, isPending, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useActivities()
  const { status } = useBackendStatus()
  const loaded = data?.pages.flatMap((page) => page.activities) ?? []
  const history = bySlug(useHistory().data)
  const shown = loaded.filter((activity) => filter === 'all' || activity.type === filter)

  return (
    <div className="wrap py-10 lg:py-16">
      <h1 className="text-[clamp(2.5rem,6vw,4rem)]">Activities</h1>
      <p className="mt-3 max-w-xl text-lg text-ink-soft">Take a lesson to learn something new, or a challenge to do something about it.</p>

      <div role="group" aria-label="Show" className="mt-8 flex flex-wrap gap-2">
        {FILTERS.map(({ value, label }) => (
          <button
            key={value}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            className="min-h-11 rounded-lg px-4 font-semibold not-aria-pressed:hover:bg-sky aria-pressed:bg-ink aria-pressed:text-white"
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {isPending && (
          <div role="status">
            <p className="mb-4">{status === 'waking' ? 'The server is waking up. This can take a minute or two.' : 'Loading activities…'}</p>
            {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton mb-3 h-24" />)}
          </div>
        )}
        {error && !data && <ErrorNotice error={error} onRetry={() => void refetch()} />}
        {data && shown.length === 0 && (
          <p className="py-8 text-lg">
            {hasNextPage ? 'None in this part of the list. Show more to keep looking.' : 'Nothing here yet. New activities will appear once a teacher adds them.'}
          </p>
        )}
        {shown.length > 0 && (
          <ActivityRows activities={shown} history={history} />
        )}
        {hasNextPage && (
          <button className="btn-quiet mt-8" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>
            {isFetchingNextPage ? 'Loading…' : 'Show more'}
          </button>
        )}
        {error && data && <p role="alert" className="mt-4 text-danger">More activities could not be loaded. Try again.</p>}
      </div>
    </div>
  )
}
