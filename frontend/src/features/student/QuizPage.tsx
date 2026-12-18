import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ErrorNotice } from '../../components/ErrorNotice'
import type { ActivityDetail } from '../../lib/api/schemas'
import { useActivity } from '../activities/queries'
import { POINTS } from '../progress/levels'
import { isDuplicate, useSubmit } from './queries'
import { Reward } from './Reward'

const LETTERS = ['A', 'B', 'C', 'D'] as const
type Letter = (typeof LETTERS)[number]
type Quiz = NonNullable<ActivityDetail['quiz']>

const draftKey = (slug: string) => `ecoquest_quiz:${slug}`
function readDraft(slug: string, count: number): (Letter | null)[] {
  const blank = Array<Letter | null>(count).fill(null)
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(draftKey(slug)) ?? 'null')
    if (!Array.isArray(saved) || saved.length !== count) return blank
    return saved.map((value) => (LETTERS.includes(value) ? (value as Letter) : null))
  } catch {
    return blank
  }
}
function saveDraft(slug: string, answers: (Letter | null)[] | null) {
  try {
    if (answers) sessionStorage.setItem(draftKey(slug), JSON.stringify(answers))
    else sessionStorage.removeItem(draftKey(slug))
  } catch { /* storage blocked: answers just won't survive a reload */ }
}

export default function QuizPage() {
  const { slug = '' } = useParams()
  const { data: activity, error, isPending, refetch } = useActivity(slug)

  if (isPending) return <p role="status" className="wrap py-16">Loading the quiz…</p>
  if (error) return <div className="wrap py-16"><ErrorNotice error={error} onRetry={() => void refetch()} /></div>
  if (!activity.quiz?.questions.length) {
    return (
      <div className="wrap py-16">
        <h1 className="text-4xl">This activity has no quiz</h1>
        <Link to={`/activities/${encodeURIComponent(slug)}`} className="btn mt-6">Back to the activity</Link>
      </div>
    )
  }
  return <QuizRun key={slug} slug={slug} quiz={activity.quiz} alreadyDone={activity.submitted} />
}

function QuizRun({ slug, quiz, alreadyDone }: { slug: string; quiz: Quiz; alreadyDone: boolean }) {
  const count = quiz.questions.length
  const [answers, setAnswers] = useState(() => readDraft(slug, count))
  /** Question index, or `count` for the final check. */
  const [step, setStep] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const moved = useRef(false)
  const submit = useSubmit(slug)
  const back = `/activities/${encodeURIComponent(slug)}`
  const missing = answers.flatMap((answer, i) => (answer ? [] : [i]))

  useEffect(() => { if (moved.current) heading.current?.focus() }, [step])
  const go = (to: number) => {
    moved.current = true
    setStep(to)
  }
  const choose = (letter: Letter) => {
    const next = answers.with(step, letter)
    setAnswers(next)
    saveDraft(slug, next)
  }
  const send = () => {
    const complete = answers.filter((answer) => answer !== null)
    if (complete.length !== count || submit.isPending) return
    submit.mutate({ evidence_type: 'quiz', evidence: complete }, { onSuccess: () => saveDraft(slug, null) })
  }

  if (submit.data) {
    return (
      <Reward
        outcome={submit.data}
        detail={submit.data.earned >= POINTS.lessonWithBonus
          ? `You scored ${POINTS.bonusThreshold}% or more, so you got the bonus.`
          : `You finished the quiz. Scoring ${POINTS.bonusThreshold}% or more earns ${POINTS.lessonWithBonus}.`}
      />
    )
  }
  if (alreadyDone || isDuplicate(submit.error)) {
    return (
      <div className="wrap py-16">
        <h1 className="text-4xl">You have already taken this quiz</h1>
        <p className="mt-3 text-lg">Each quiz counts once.</p>
        <Link to="/dashboard" className="btn mt-6">See my island</Link>
      </div>
    )
  }

  const question = quiz.questions[step]
  return (
    <div className="wrap max-w-3xl! py-8 lg:py-14">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <Link to={back} className="font-semibold underline underline-offset-4">Back to the lesson</Link>
        {quiz.duration ? <p>Takes about {quiz.duration} minutes. There is no time limit.</p> : null}
      </div>

      <ol aria-label="Questions" className="mt-6 flex gap-1.5">
        {answers.map((answer, i) => (
          <li key={i} className="grow">
            <button
              aria-label={`Question ${i + 1}, ${answer ? 'answered' : 'not answered'}`}
              aria-current={i === step ? 'step' : undefined}
              disabled={submit.isPending}
              onClick={() => go(i)}
              className="block h-8 w-full py-2.5"
            >
              <span className={`block h-3 rounded-full ${answer ? 'bg-leaf-deep' : 'bg-line'} ${i === step ? 'outline-2 outline-offset-2 outline-ink' : ''}`} />
            </button>
          </li>
        ))}
      </ol>

      {question ? (
        <>
          <fieldset className="mt-8">
            <legend className="w-full">
              <span className="text-ink-soft">Question {step + 1} of {count}</span>
              <h1 ref={heading} tabIndex={-1} className="mt-1 text-[clamp(1.75rem,4.5vw,2.75rem)] break-words outline-none">{question.title}</h1>
            </legend>
            <div className="mt-6 grid gap-2.5">
              {LETTERS.map((letter) => (
                <label
                  key={letter}
                  className="relative flex items-center gap-4 rounded-xl border-2 border-line bg-white p-3.5 text-lg has-checked:border-leaf-deep has-checked:bg-leaf-deep has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink not-has-checked:hover:border-ink"
                >
                  <input type="radio" name={`question-${step}`} className="sr-only" checked={answers[step] === letter} onChange={() => choose(letter)} />
                  <span aria-hidden="true" className="w-6 shrink-0 text-center font-display text-xl font-bold">{letter}</span>
                  <span className="min-w-0 break-words">{question[letter]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-7 flex justify-between gap-3">
            <button className="btn-quiet" disabled={step === 0} onClick={() => go(step - 1)}>Previous</button>
            <button className="btn" onClick={() => go(step + 1)}>{step === count - 1 ? 'Check answers' : 'Next'}</button>
          </div>
        </>
      ) : (
        <>
          <h1 ref={heading} tabIndex={-1} className="mt-8 text-[clamp(1.75rem,4.5vw,2.75rem)] outline-none">Check your answers</h1>
          <p className="mt-2 text-lg">You can submit this quiz once.</p>
          <ol className="mt-6 border-t border-line">
            {quiz.questions.map((item, i) => {
              const answer = answers[i]
              return (
                <li key={i} className="flex items-start justify-between gap-4 border-b border-line py-4">
                  <div className="min-w-0">
                    <p className="font-semibold break-words">{i + 1}. {item.title}</p>
                    <p className={`break-words ${answer ? 'text-ink-soft' : 'font-semibold text-danger'}`}>{answer ? `${answer}. ${item[answer]}` : 'Not answered yet'}</p>
                  </div>
                  <button className="min-h-11 shrink-0 px-2 font-semibold underline underline-offset-4" disabled={submit.isPending} onClick={() => go(i)}>
                    {answer ? 'Change' : 'Answer'}<span className="sr-only"> question {i + 1}</span>
                  </button>
                </li>
              )
            })}
          </ol>
          {submit.error && <p role="alert" className="mt-5 border-l-4 border-danger bg-white p-3">{submit.error.message}</p>}
          <div className="mt-7 flex flex-wrap items-center gap-4">
            <button className="btn" disabled={missing.length > 0 || submit.isPending} onClick={send}>{submit.isPending ? 'Submitting…' : 'Submit quiz'}</button>
            {missing.length > 0 && <p>{missing.length === 1 ? '1 question still needs an answer.' : `${missing.length} questions still need answers.`}</p>}
          </div>
        </>
      )}
    </div>
  )
}
