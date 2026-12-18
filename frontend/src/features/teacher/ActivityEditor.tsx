import { useEffect, useRef, useState } from 'react'
import { set, useFieldArray, useForm, useWatch, type FieldErrors, type Resolver } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { Field } from '../../components/Field'
import { ApiError } from '../../lib/api/client'
import { POINTS } from '../progress/levels'
import { blankQuestion, findProblems, LETTERS, promptList, slugify, type Draft } from './draft'
import { usePublish, useSaveEdit } from './queries'

/** A published activity keeps its link name, so that rule applies only to new ones. */
const problemsIn = (draft: Draft, editing: boolean) => findProblems(draft).filter((problem) => !editing || problem.path !== 'slug')

const resolverFor = (editing: boolean): Resolver<Draft> => (values) => {
  const problems = problemsIn(values, editing)
  if (!problems.length) return { values, errors: {} }
  const errors: FieldErrors<Draft> = {}
  for (const { path, message } of problems) set(errors, path, { type: 'invalid', message })
  return { values: {}, errors }
}

export function ActivityEditor({ start, editing, onChange, onPublished }: {
  start: Draft
  editing?: { slug: string; questionsLocked: boolean }
  onChange?: (draft: Draft) => void
  onPublished?: () => void
}) {
  const navigate = useNavigate()
  const [resolver] = useState(() => resolverFor(!!editing))
  const form = useForm<Draft>({ resolver, defaultValues: start })
  const { register, control, handleSubmit, setValue, setError, getValues, formState: { errors, isSubmitted } } = form
  const questions = useFieldArray({ control, name: 'questions' })
  const draft = useWatch({ control }) as Draft
  const ownSlug = useRef(start.slug !== '' && start.slug !== slugify(start.title))
  const [preview, setPreview] = useState<Draft | null>(null)
  const [slugTaken, setSlugTaken] = useState(false)
  const create = usePublish()
  const save = useSaveEdit(editing?.slug ?? '', editing?.questionsLocked ?? false)
  const publish = editing ? save : create
  const locked = editing?.questionsLocked ?? false
  const heading = useRef<HTMLHeadingElement>(null)
  const lesson = draft.type === 'Learning'

  useEffect(() => { onChange?.(draft) }, [draft, onChange])
  useEffect(() => { if (preview) heading.current?.focus() }, [preview])
  useEffect(() => {
    // Runs once the form is back on screen, so the field can take focus.
    if (!slugTaken || preview) return
    setSlugTaken(false)
    setError('slug', { message: 'Another activity already uses this link name. Choose a different one.' }, { shouldFocus: true })
  }, [slugTaken, preview, setError])

  const send = (ready: Draft) => publish.mutate(ready, {
    onSuccess: () => {
      onPublished?.()
      if (editing) navigate(`/teacher/activities/${encodeURIComponent(editing.slug)}`, { state: { notice: 'Your changes are saved.' } })
      else navigate('/teacher', { state: { notice: `“${ready.title.trim()}” is published. Students can see it now.` } })
    },
    onError: (error) => {
      if (editing || !(error instanceof ApiError) || error.status !== 409) return
      setPreview(null)
      setSlugTaken(true)
    },
  })

  if (preview) {
    return (
      <div className="wrap max-w-3xl! py-10 lg:py-16">
        <h1 ref={heading} tabIndex={-1} className="text-[clamp(2.25rem,5vw,3.5rem)] outline-none">{editing ? 'Ready to save?' : 'Ready to publish?'}</h1>
        <p className="mt-3 text-lg">{editing ? 'Students will see the changes straight away.' : 'Students will see it straight away. You can fix the text later, but not the questions once a student has answered them.'}</p>
        <Preview draft={preview} />
        {publish.error && <p role="alert" className="mt-6 border-l-4 border-danger bg-white p-3">{publish.error.message}</p>}
        <div className="mt-8 flex flex-wrap gap-3">
          <button className="btn" disabled={publish.isPending} onClick={() => send(preview)}>{editing ? (publish.isPending ? 'Saving…' : 'Save changes') : publish.isPending ? 'Publishing…' : 'Publish'}</button>
          <button className="btn-quiet" disabled={publish.isPending} onClick={() => setPreview(null)}>Keep editing</button>
        </div>
      </div>
    )
  }

  const title = register('title', {
    onChange: (event) => { if (!editing && !ownSlug.current) setValue('slug', slugify(event.target.value), { shouldValidate: isSubmitted }) },
  })
  const problemCount = isSubmitted ? problemsIn(draft, !!editing).length : 0
  return (
    <form noValidate className="wrap max-w-3xl! py-10 lg:py-16" onSubmit={handleSubmit((ready) => { publish.reset(); setPreview(structuredClone(ready)) })}>
      <Link to={editing ? `/teacher/activities/${encodeURIComponent(editing.slug)}` : '/teacher'} className="font-semibold underline underline-offset-4">{editing ? 'Back to submissions' : 'My activities'}</Link>
      <h1 className="mt-6 text-[clamp(2.5rem,6vw,4rem)]">{editing ? 'Edit activity' : 'Create an activity'}</h1>

      {!editing && <fieldset className="mt-8">
        <legend className="font-semibold">What are you making?</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {([['Learning', 'Lesson', `Reading and a quiz, up to ${POINTS.lessonWithBonus} points`], ['Challange', 'Challenge', `Something to do in real life, ${POINTS.challenge} points`]] as const).map(([value, name, about]) => (
            <label key={value} className="relative rounded-xl border-2 border-line p-4 has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink">
              <input type="radio" value={value} className="sr-only" {...register('type')} />
              <span className="block font-display text-xl font-bold">{name}</span>
              <span>{about}</span>
            </label>
          ))}
        </div>
      </fieldset>}

      <div className="mt-8 grid gap-5">
        <Field id="title" label="Title" error={errors.title?.message}>{(input) => <input {...input} {...title} />}</Field>
        {!editing && <Field id="slug" label="Link name" error={errors.slug?.message} hint={<span className="break-all">Students open it at /activities/{draft.slug || 'link-name'}</span>}>
          {(input) => <input {...input} autoCapitalize="none" spellCheck={false} {...register('slug', { onChange: (event) => { ownSlug.current = event.target.value !== '' } })} />}
        </Field>}
        <Field id="description" label="Short summary" hint="Shown in the list of activities." error={errors.description?.message}>
          {(input) => <input {...input} {...register('description')} />}
        </Field>
        <Field id="content" label={lesson ? 'Lesson text' : 'What students should do'} error={errors.content?.message}>
          {(input) => <textarea {...input} rows={lesson ? 10 : 6} {...register('content')} />}
        </Field>
        {!lesson && (
          <Field id="prompts" label="What students should submit (optional)" hint="One per line. Students send a link or a written description.">
            {(input) => <textarea {...input} rows={3} placeholder="A photo of your lunch box" {...register('prompts')} />}
          </Field>
        )}
      </div>

      {lesson && (
        <section className="mt-12" aria-labelledby="quiz">
          <h2 id="quiz" className="text-3xl">Quiz</h2>
          <Field id="duration" label="Minutes it should take (optional)" hint="A guide for students, not a limit." error={errors.duration?.message} className="mt-4 max-w-xs">
            {(input) => <input {...input} inputMode="numeric" {...register('duration')} />}
          </Field>
          {locked && <p className="mt-4 max-w-xl border-l-4 border-sky-deep bg-white p-4">Students have already answered these questions, so they can't change. You can still edit everything else.</p>}
          <fieldset disabled={locked} className="contents">
          <ol className="mt-6 grid gap-6">
            {questions.fields.map((field, i) => {
              const problem = errors.questions?.[i]
              return (
                <li key={field.id} className="rounded-2xl bg-sky p-5 sm:p-6">
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="text-xl">Question {i + 1}</h3>
                    {questions.fields.length > 1 && (
                      <button type="button" className="min-h-11 px-2 font-semibold underline underline-offset-4" onClick={() => questions.remove(i)}>
                        Remove<span className="sr-only"> question {i + 1}</span>
                      </button>
                    )}
                  </div>
                  <Field id={`q${i}`} label="Question" error={problem?.title?.message} className="mt-2">
                    {(input) => <input {...input} {...register(`questions.${i}.title`)} />}
                  </Field>
                  <fieldset className="mt-3" aria-describedby={`q${i}-ans`}>
                    <legend className="font-semibold">Answers. Select the right one.</legend>
                    <div className="mt-2 grid gap-2.5">
                      {LETTERS.map((letter) => (
                        <div key={letter}>
                          <div className="flex items-center gap-3">
                            <input type="radio" value={letter} aria-label={`${letter} is right`} className="size-6 shrink-0 accent-leaf-deep" {...register(`questions.${i}.ans`)} />
                            <input
                              aria-label={`Answer ${letter}`}
                              aria-invalid={!!problem?.[letter]}
                              aria-describedby={`q${i}-${letter}`}
                              placeholder={`Answer ${letter}`}
                              className="field"
                              {...register(`questions.${i}.${letter}`)}
                            />
                          </div>
                          <p id={`q${i}-${letter}`} className="pl-9 text-danger">{problem?.[letter]?.message}</p>
                        </div>
                      ))}
                    </div>
                  </fieldset>
                  <p id={`q${i}-ans`} className="mt-1 text-danger">{problem?.ans?.message}</p>
                </li>
              )
            })}
          </ol>
          <button type="button" className="btn-quiet mt-5" onClick={() => questions.append(blankQuestion(), { focusName: `questions.${getValues('questions').length}.title` })}>
            Add a question
          </button>
          </fieldset>
        </section>
      )}

      <div className="mt-10 flex flex-wrap items-center gap-4 border-t border-line pt-6">
        <button type="submit" className="btn">Preview</button>
        <p role="status">{problemCount > 0 && (problemCount === 1 ? '1 thing still needs fixing.' : `${problemCount} things still need fixing.`)}</p>
      </div>
    </form>
  )
}

function Preview({ draft }: { draft: Draft }) {
  const prompts = promptList(draft)
  return (
    <article className="mt-8 rounded-2xl bg-white p-5 sm:p-8">
      <p className="font-semibold">{draft.type === 'Learning' ? 'Lesson' : 'Challenge'} at <span className="break-all">/activities/{draft.slug}</span></p>
      <h2 className="mt-2 text-3xl break-words">{draft.title}</h2>
      <p className="mt-2 text-lg break-words text-ink-soft">{draft.description}</p>
      <p className="mt-5 break-words whitespace-pre-line">{draft.content}</p>
      {draft.type === 'Learning' ? (
        <ol className="mt-6 grid gap-5 border-t border-line pt-6">
          {draft.questions.map((question, i) => (
            <li key={i}>
              <p className="font-semibold break-words">{i + 1}. {question.title}</p>
              <ul className="mt-1">
                {LETTERS.map((letter) => (
                  <li key={letter} className={`break-words ${question.ans === letter ? 'font-semibold text-leaf-deep' : ''}`}>
                    {letter}. {question[letter]}{question.ans === letter && ' (right answer)'}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      ) : prompts.length > 0 && (
        <div className="mt-6">
          <p className="font-semibold">Students submit</p>
          <ul className="list-disc pl-5">{prompts.map((prompt, i) => <li key={i} className="break-words">{prompt}</li>)}</ul>
        </div>
      )}
    </article>
  )
}
