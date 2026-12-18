import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { ErrorNotice } from '../../components/ErrorNotice'
import { Field } from '../../components/Field'
import { ApiError } from '../../lib/api/client'
import { TYPE_LABEL } from '../activities/queries'
import { POINTS } from '../progress/levels'
import { webLink } from '../student/evidence'
import { ownDetailQuery, questionResults, useDeleteActivity, useReview, type Submission } from './queries'

const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export default function SubmissionsPage() {
  const { slug = '' } = useParams()
  const saved: string | undefined = useLocation().state?.notice
  const { data, error, isPending, isFetching, refetch } = useQuery({ ...ownDetailQuery(slug), staleTime: 0 })
  const [notice, setNotice] = useState(saved ?? '')

  if (isPending) return <p role="status" className="wrap py-16">Loading submissions…</p>
  if (!data) {
    return (
      <div className="wrap py-16">
        {error instanceof ApiError && error.status === 404 ? (
          <>
            <h1 className="text-4xl">This is not one of your activities</h1>
            <p className="mt-3 text-lg">It may have been deleted, or it belongs to another teacher.</p>
            <Link to="/teacher" className="btn mt-6">Go to my activities</Link>
          </>
        ) : <ErrorNotice error={error} onRetry={() => void refetch()} />}
      </div>
    )
  }

  const { activity, submissions } = data
  const path = encodeURIComponent(slug)
  const waiting = submissions.filter((entry) => entry.status === 'pending').length
  const answered = submissions.filter((entry) => Array.isArray(entry.evidence)).length
  return (
    <div className="wrap py-10 lg:py-16">
      <Link to="/teacher" className="font-semibold underline underline-offset-4">My activities</Link>
      <h1 className="mt-6 text-[clamp(2.25rem,5.5vw,4rem)] break-words">{activity.title}</h1>
      <p className="mt-3 text-lg text-ink-soft">
        {TYPE_LABEL[activity.type]} with {activity.submissions} {activity.submissions === 1 ? 'submission' : 'submissions'}
        {waiting > 0 && `, ${waiting} waiting for you`}
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link to={`/teacher/activities/${path}/edit`} className="btn-quiet">Edit</Link>
        <Link to={`/activities/${path}`} className="btn-quiet">See it as a student</Link>
        <button className="btn-quiet" disabled={isFetching} onClick={() => void refetch()}>{isFetching ? 'Checking…' : 'Check for new ones'}</button>
        {activity.submissions === 0 && <DeleteButton slug={slug} title={activity.title} />}
      </div>
      <p role="status" className={notice ? 'mt-6 rounded-xl bg-leaf-deep p-4 font-semibold text-white' : 'sr-only'}>{notice}</p>

      {answered > 0 && (
        <section className="mt-12 max-w-3xl" aria-labelledby="questions">
          <h2 id="questions" className="text-3xl">How each question went</h2>
          <ol className="mt-5 grid gap-4">
            {questionResults(data).map((question, i) => {
              const share = Math.round((question.right / answered) * 100)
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
        {submissions.length > 0 ? (
          <ul className="mt-5 border-t border-line">
            {submissions.map((entry) => (
              <li key={entry.submission_id} className="grid gap-x-8 gap-y-2 border-b border-line py-5 md:grid-cols-[15rem_1fr]">
                <div>
                  <p className="font-semibold break-words">{entry.student_name}</p>
                  <p className="text-ink-soft break-all">{entry.scholar_no}</p>
                  {entry.submitted_at && <p className="text-sm text-ink-soft">{day.format(new Date(entry.submitted_at))}</p>}
                </div>
                <div className="min-w-0">
                  <Work entry={entry} total={activity.quiz?.questions.length ?? 0} />
                  {entry.status === 'pending' ? <Review entry={entry} onDone={setNotice} /> : !Array.isArray(entry.evidence) && (
                    <p className="mt-2">
                      <span className={`font-semibold ${entry.status === 'approved' ? 'text-leaf-deep' : 'text-danger'}`}>
                        {entry.status === 'approved' ? `Approved, ${entry.points_awarded} points` : 'Sent back'}
                      </span>
                      {entry.feedback && <span className="block break-words whitespace-pre-line">You wrote: {entry.feedback}</span>}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-lg">Nothing yet. Submissions appear here as students finish.</p>}
      </section>
    </div>
  )
}

function Work({ entry, total }: { entry: Submission; total: number }) {
  if (Array.isArray(entry.evidence)) {
    return (
      <p>
        {typeof entry.correct === 'number' && <span className="font-semibold">{entry.correct} of {total} right. </span>}
        Answered {entry.evidence.join(', ')}
      </p>
    )
  }
  const link = webLink(entry.evidence)
  return link
    ? <a href={link.href} target="_blank" rel="noopener noreferrer" className="font-semibold break-all underline">{entry.evidence}</a>
    : <p className="max-w-prose break-words whitespace-pre-line">{entry.evidence}</p>
}

function Review({ entry, onDone }: { entry: Submission; onDone: (text: string) => void }) {
  const review = useReview()
  const [rejecting, setRejecting] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [missing, setMissing] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (rejecting) field.current?.focus() }, [rejecting])

  const approve = () => review.mutate({ id: entry.submission_id, status: 'approved' }, {
    onSuccess: () => onDone(`Approved. ${entry.student_name} gets ${POINTS.challenge} points.`),
  })
  const reject = () => {
    const text = feedback.trim()
    setMissing(!text)
    if (!text) return field.current?.focus()
    review.mutate({ id: entry.submission_id, status: 'rejected', feedback: text }, {
      onSuccess: () => onDone(`Sent back to ${entry.student_name} with your feedback.`),
    })
  }

  return (
    <div className="mt-3">
      {rejecting && (
        <Field
          id={`feedback-${entry.submission_id}`}
          label={`What should ${entry.student_name} change?`}
          hint="They see this and can submit again."
          error={missing ? 'Write what to change first.' : undefined}
          className="mb-3 max-w-xl"
        >
          {(input) => <textarea {...input} ref={field} rows={3} maxLength={1000} value={feedback} onChange={(event) => { setFeedback(event.target.value); setMissing(false) }} />}
        </Field>
      )}
      {review.error && <p role="alert" className="mb-3 max-w-xl border-l-4 border-danger bg-white p-3">{review.error.message}</p>}
      <div className="flex flex-wrap gap-3">
        {rejecting ? (
          <>
            <button className="btn" disabled={review.isPending} onClick={reject}>{review.isPending ? 'Sending…' : 'Send back'}</button>
            <button className="btn-quiet" disabled={review.isPending} onClick={() => setRejecting(false)}>Cancel</button>
          </>
        ) : (
          <>
            <button className="btn" disabled={review.isPending} onClick={approve}>{review.isPending ? 'Saving…' : 'Approve'}<span className="sr-only"> {entry.student_name}'s work</span></button>
            <button className="btn-quiet" disabled={review.isPending} onClick={() => setRejecting(true)}>Send back<span className="sr-only"> {entry.student_name}'s work</span></button>
          </>
        )}
      </div>
    </div>
  )
}

function DeleteButton({ slug, title }: { slug: string; title: string }) {
  const navigate = useNavigate()
  const remove = useDeleteActivity(slug)
  const [sure, setSure] = useState(false)
  if (!sure) return <button className="btn-quiet" onClick={() => setSure(true)}>Delete</button>
  return (
    <div className="flex w-full flex-wrap items-center gap-3 rounded-xl bg-sky p-4">
      <p className="font-semibold">Delete this activity for good?</p>
      <button className="btn bg-danger" disabled={remove.isPending} onClick={() => remove.mutate(undefined, { onSuccess: () => navigate('/teacher', { state: { notice: `“${title}” is deleted.` } }) })}>
        {remove.isPending ? 'Deleting…' : 'Yes, delete it'}
      </button>
      <button className="btn-quiet" disabled={remove.isPending} onClick={() => setSure(false)}>Keep it</button>
      {remove.error && <p role="alert" className="w-full text-danger">{remove.error.message}</p>}
    </div>
  )
}
