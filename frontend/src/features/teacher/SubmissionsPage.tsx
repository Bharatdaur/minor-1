import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { ErrorNotice } from '../../components/ErrorNotice'
import { TYPE_LABEL } from '../activities/queries'
import { useSession } from '../auth/session-hooks'
import { webLink } from '../student/evidence'
import { submissionsQuery, type Submission } from './queries'

export default function SubmissionsPage() {
  const { slug = '' } = useParams()
  const { session } = useSession()
  const { data: activity, error, isPending, isFetching, refetch } = useQuery(submissionsQuery(slug))

  if (isPending) return <p role="status" className="wrap py-16">Loading submissions…</p>
  if (error) return <div className="wrap py-16"><ErrorNotice error={error} onRetry={() => void refetch()} /></div>
  if (activity.author.toLowerCase() !== session?.email.toLowerCase()) {
    return (
      <div className="wrap py-16">
        <h1 className="text-4xl">This activity belongs to another teacher</h1>
        <p className="mt-3 text-lg">You can see submissions only for activities you created.</p>
        <Link to="/teacher" className="btn mt-6">Go to my activities</Link>
      </div>
    )
  }

  const { entries, questions } = activity
  const hidden = activity.submissions - entries.length
  const scored = entries.length > 0 && questions.length > 0 && questions.every((question) => question.right !== null)
  return (
    <div className="wrap py-10 lg:py-16">
      <Link to="/teacher" className="font-semibold underline underline-offset-4">My activities</Link>
      <h1 className="mt-6 text-[clamp(2.25rem,5.5vw,4rem)] break-words">{activity.title}</h1>
      <p className="mt-3 text-lg text-ink-soft">
        {TYPE_LABEL[activity.type]} with {activity.submissions} {activity.submissions === 1 ? 'submission' : 'submissions'}
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link to={`/activities/${encodeURIComponent(slug)}`} className="btn-quiet">See it as a student</Link>
        <button className="btn-quiet" disabled={isFetching} onClick={() => void refetch()}>{isFetching ? 'Checking…' : 'Check for new ones'}</button>
      </div>

      {scored && (
        <section className="mt-12 max-w-3xl" aria-labelledby="questions">
          <h2 id="questions" className="text-3xl">How each question went</h2>
          <ol className="mt-5 grid gap-4">
            {questions.map((question, i) => {
              const share = Math.round(((question.right ?? 0) / entries.length) * 100)
              return (
                <li key={i}>
                  <span className="flex justify-between gap-4">
                    <span className="min-w-0 break-words">{i + 1}. {question.title}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{share}% right</span>
                  </span>
                  <span aria-hidden="true" className="mt-1 block h-2.5 overflow-hidden rounded-full bg-soil">
                    <span className="block h-full bg-leaf-deep" style={{ width: `${share}%` }} />
                  </span>
                </li>
              )
            })}
          </ol>
        </section>
      )}

      <section className="mt-12" aria-labelledby="entries">
        <h2 id="entries" className="text-3xl">Submissions</h2>
        {entries.length > 0 ? (
          <ul className="mt-5 border-t border-line">
            {entries.map((entry, i) => (
              <li key={i} className="grid gap-x-8 gap-y-1 border-b border-line py-4 md:grid-cols-[18rem_1fr]">
                <p className="font-semibold break-all">{entry.student}</p>
                <Work entry={entry} total={questions.length} />
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-lg">Nothing yet. Submissions appear here as students finish.</p>}
        {hidden > 0 && <p className="mt-4">{hidden} more cannot be shown because the server did not send their details.</p>}
      </section>
    </div>
  )
}

function Work({ entry, total }: { entry: Submission; total: number }) {
  if (entry.answers) {
    return (
      <p>
        {entry.correct !== null && <span className="font-semibold">{entry.correct} of {total} right. </span>}
        Answered {entry.answers.join(', ')}
      </p>
    )
  }
  const link = webLink(entry.proof ?? '')
  return link
    ? <a href={link.href} target="_blank" rel="noopener noreferrer" className="font-semibold break-all underline">{entry.proof}</a>
    : <p className="max-w-prose break-words whitespace-pre-line">{entry.proof}</p>
}
