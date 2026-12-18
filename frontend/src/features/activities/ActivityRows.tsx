import { Link } from 'react-router'
import type { ActivitySummary, HistoryItem } from '../../lib/api/schemas'
import { POINTS } from '../progress/levels'
import { TYPE_LABEL } from './queries'

export function ActivityRows({ activities, history }: { activities: ActivitySummary[]; history?: ReadonlyMap<string, HistoryItem> }) {
  return (
    <ul className="border-t border-line">
      {activities.map((activity) => {
        const lesson = activity.type === 'Learning'
        const status = history?.get(activity.slug)?.status
        return (
          <li key={activity.activity_id} className="border-b border-line">
            <Link
              to={`/activities/${encodeURIComponent(activity.slug)}`}
              className="group grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 py-5 sm:grid-cols-[8rem_1fr_auto]"
            >
              <span className={`col-span-2 w-fit rounded px-2.5 py-0.5 text-sm font-semibold sm:col-span-1 ${lesson ? 'bg-sky' : 'bg-soil-deep text-white'}`}>
                {TYPE_LABEL[activity.type]}
              </span>
              <span className="min-w-0">
                <span className="block font-display text-xl font-bold break-words underline-offset-4 group-hover:underline sm:text-2xl">{activity.title}</span>
                <span className="block break-words text-ink-soft">{activity.description}</span>
              </span>
              {status === 'pending' ? <span className="max-w-24 text-right font-semibold">With your teacher</span>
              : status === 'rejected' ? <span className="max-w-24 text-right font-semibold text-danger">Needs a change</span>
              : status === 'approved' ? (
                <span className="flex items-center gap-1.5 font-semibold text-leaf-deep">
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6 fill-none stroke-current stroke-[2.5]"><path d="m5 12.5 4.5 4.5L19 7" /></svg>
                  Done
                </span>
              ) : (
                <span className="text-right">
                  <span className="block font-display text-2xl font-bold tabular-nums">{lesson ? POINTS.lessonWithBonus : POINTS.challenge}</span>
                  <span className="text-sm text-ink-soft">{lesson ? 'points max' : 'points'}</span>
                </span>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
