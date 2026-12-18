import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { ErrorNotice } from '../../components/ErrorNotice'
import { ApiError } from '../../lib/api/client'
import { useSession } from '../auth/session-hooks'
import { POINTS } from '../progress/levels'
import { ChallengeForm } from '../student/ChallengeForm'
import type { Outcome } from '../student/queries'
import { Reward } from '../student/Reward'
import { TYPE_LABEL, useActivity } from './queries'

export default function ActivityPage() {
  const { slug = '' } = useParams()
  const { data: activity, error, isPending, refetch } = useActivity(slug)
  const { session, restoring } = useSession()
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  if (outcome) return <Reward outcome={outcome} detail="You did something real, and that is worth the most." />

  if (isPending) {
    return (
      <div role="status" className="wrap py-16">
        <span className="sr-only">Loading activity…</span>
        <div className="skeleton h-14 max-w-xl" />
        <div className="skeleton mt-6 h-48 max-w-3xl" />
      </div>
    )
  }
  if (error) {
    return (
      <div className="wrap py-16">
        {error instanceof ApiError && error.status === 404 ? (
          <>
            <h1 className="text-4xl">This activity does not exist</h1>
            <p className="mt-3 text-lg">The link may be wrong, or the activity was removed.</p>
            <Link to="/activities" className="btn mt-6">See all activities</Link>
          </>
        ) : (
          <ErrorNotice error={error} onRetry={() => void refetch()} />
        )}
      </div>
    )
  }

  const lesson = activity.type === 'Learning'
  const student = session?.accountType === 'student'
  const questions = activity.quiz?.questions.length ?? 0
  return (
    <article className="wrap grid gap-10 py-10 lg:grid-cols-[1fr_19rem] lg:gap-16 lg:py-16">
      <div className="min-w-0">
        <Link to="/activities" className="font-semibold underline underline-offset-4">All activities</Link>
        <h1 className="mt-6 text-[clamp(2.25rem,5.5vw,4rem)] break-words">{activity.title}</h1>
        <p className="mt-4 max-w-2xl text-xl break-words text-ink-soft">{activity.description}</p>
        <div className="mt-8 max-w-[68ch] text-lg break-words whitespace-pre-line">{activity.content}</div>
        {activity.prompts.length > 0 && (
          <section className="mt-10">
            <h2 className="text-2xl">What to submit</h2>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-lg">
              {activity.prompts.map((prompt, i) => <li key={i}>{prompt}</li>)}
            </ul>
          </section>
        )}
        {student && !lesson && !activity.submitted && <ChallengeForm slug={slug} onDone={setOutcome} />}
      </div>
      <aside className="h-fit rounded-2xl bg-sky p-6">
        <p className="font-semibold">{TYPE_LABEL[activity.type]}</p>
        <p className="mt-2 font-display text-5xl font-bold tabular-nums">{lesson ? POINTS.lessonWithBonus : POINTS.challenge}</p>
        <p>{lesson ? `points for ${POINTS.bonusThreshold}% or more, ${POINTS.lesson} otherwise` : 'points when you complete it'}</p>
        <ul className="mt-5 space-y-1">
          {lesson && <li>{questions} {questions === 1 ? 'question' : 'questions'}</li>}
          {activity.quiz?.duration ? <li>About {activity.quiz.duration} minutes</li> : null}
          <li>{activity.submissions} {activity.submissions === 1 ? 'submission' : 'submissions'} so far</li>
          <li>You can submit once</li>
        </ul>
        {activity.submitted ? <p className="mt-6 font-semibold">You have finished this one.</p>
          : student && lesson ? <Link to={`/activities/${encodeURIComponent(slug)}/quiz`} className="btn mt-6 w-full">Start the quiz</Link>
          : session?.accountType === 'teacher' && session.email.toLowerCase() === activity.author.toLowerCase() ? <Link to={`/teacher/activities/${encodeURIComponent(slug)}`} className="btn mt-6 w-full">See submissions</Link>
          : session && !student ? <p className="mt-6">Log in with a student account to take part.</p>
          : !session && !restoring ? <Link to="/login" state={{ from: `/activities/${encodeURIComponent(slug)}` }} className="btn mt-6 w-full">Log in to take part</Link>
          : null}
      </aside>
    </article>
  )
}
