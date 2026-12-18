import { useEffect, useRef, useState, type FormEvent } from 'react'
import { evidenceProblem, MAX_EVIDENCE, webLink } from './evidence'
import { isDuplicate, useSubmit, type Outcome } from './queries'

/** Write the proof, look it over, then send it. Two steps because a submission cannot be changed. */
export function ChallengeForm({ slug, onDone }: { slug: string; onDone: (outcome: Outcome) => void }) {
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const submit = useSubmit(slug)
  const field = useRef<HTMLTextAreaElement>(null)
  const review = useRef<HTMLHeadingElement>(null)
  const proof = text.trim()
  const link = webLink(proof)

  useEffect(() => { if (checking) review.current?.focus() }, [checking])

  const onCheck = (event: FormEvent) => {
    event.preventDefault()
    const found = evidenceProblem(text)
    setProblem(found)
    if (found) field.current?.focus()
    else setChecking(true)
  }

  if (isDuplicate(submit.error)) return <p className="mt-10 text-lg font-semibold">You have already submitted this challenge.</p>

  if (checking) {
    return (
      <section className="mt-10 max-w-2xl">
        <h2 ref={review} tabIndex={-1} className="text-3xl outline-none">Is this right?</h2>
        <p className="mt-2 text-lg">You can submit this challenge once, and you can't change it afterwards.</p>
        <blockquote className="mt-4 border-l-4 border-leaf-deep bg-white p-4 break-words whitespace-pre-line">
          {link ? <a href={link.href} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{proof}</a> : proof}
        </blockquote>
        {link && <p className="mt-2">Open the link to make sure your teacher will be able to see it.</p>}
        {submit.error && <p role="alert" className="mt-4 border-l-4 border-danger bg-white p-3">{submit.error.message}</p>}
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            className="btn"
            disabled={submit.isPending}
            onClick={() => submit.mutate({ evidence_type: 'doc', evidence: proof }, { onSuccess: onDone })}
          >
            {submit.isPending ? 'Submitting…' : 'Submit challenge'}
          </button>
          <button className="btn-quiet" disabled={submit.isPending} onClick={() => setChecking(false)}>Edit</button>
        </div>
      </section>
    )
  }

  return (
    <form noValidate onSubmit={onCheck} className="mt-10 max-w-2xl">
      <h2 className="text-3xl">Show what you did</h2>
      <label htmlFor="proof" className="mt-4 block font-semibold">Paste a link to a photo, or describe what you did</label>
      <textarea
        ref={field}
        id="proof"
        rows={5}
        value={text}
        aria-invalid={!!problem}
        aria-describedby="proof-problem proof-help"
        onChange={(event) => { setText(event.target.value); setProblem(null) }}
        className="field mt-1.5 block resize-y"
      />
      <p id="proof-problem" role="alert" className="mt-1 text-danger">{problem}</p>
      <p id="proof-help" className="mt-1 text-ink-soft">
        Leave out phone numbers, addresses and other people's faces.
        {proof.length > MAX_EVIDENCE * 0.8 && ` ${proof.length} of ${MAX_EVIDENCE} characters.`}
      </p>
      <button type="submit" className="btn mt-5">Check it over</button>
    </form>
  )
}
