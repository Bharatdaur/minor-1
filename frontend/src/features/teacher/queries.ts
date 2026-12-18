import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import * as z from 'zod/mini'
import { ApiError, request } from '../../lib/api/client'
import { activitySummarySchema } from '../../lib/api/schemas'
import { useSession } from '../auth/session-hooks'
import { toPayload, type Draft } from './draft'

const rawSchema = z.object({
  ...activitySummarySchema.shape,
  submissions: z.number(),
  quiz: z.nullish(z.object({ questions: z.array(z.object({ title: z.string(), ans: z.nullish(z.string()) })) })),
  evidences: z.nullish(z.array(z.object({ evidence: z.unknown(), student_email: z.nullish(z.string()) }))),
})

export type Submission = { student: string; proof: string | null; answers: string[] | null; correct: number | null }

/** Submissions with quiz scores. Exported for tests. */
export const submissionsSchema = z.pipe(rawSchema, z.transform(({ evidences, quiz, ...activity }) => {
  const key = quiz?.questions.map((question) => question.ans?.trim().toUpperCase() ?? null) ?? []
  const marked = key.length > 0 && key.every((answer) => answer !== null)
  const entries: Submission[] = (evidences ?? []).flatMap(({ evidence, student_email: student }): Submission[] => {
    if (!student) return []
    if (!Array.isArray(evidence)) return [{ student, proof: String(evidence ?? ''), answers: null, correct: null }]
    const answers = evidence.map((answer) => String(answer).trim().toUpperCase())
    return [{ student, proof: null, answers, correct: marked ? answers.filter((answer, i) => answer === key[i]).length : null }]
  })
  const questions = (quiz?.questions ?? []).map((question, i) => ({
    title: question.title,
    right: marked ? entries.filter((entry) => entry.answers?.[i] === key[i]).length : null,
  }))
  return { ...activity, entries, questions }
}))
export type ActivitySubmissions = z.infer<typeof submissionsSchema>

export const submissionsQuery = (slug: string) =>
  queryOptions({
    queryKey: ['submissions', slug],
    queryFn: ({ signal }) => request(`/activity/${encodeURIComponent(slug)}`, submissionsSchema, { signal }),
  })

const createdSchema = z.object({ slug: z.string() })

/** Publishes once. If the reply is lost, look for the activity instead of guessing. */
export async function publishActivity(draft: Draft, author: string) {
  const body = toPayload(draft)
  try {
    await request('/teacher/activity', createdSchema, { method: 'POST', body, auth: true })
  } catch (error) {
    if (!(error instanceof ApiError) || !error.unreachable) throw error
    const found = await request(`/activity/${encodeURIComponent(body.slug)}`, activitySummarySchema).catch((checkError) => {
      if (checkError instanceof ApiError && checkError.status === 404) return null
      throw new ApiError('The connection dropped, so we could not check whether this was published. Look in My activities before trying again.', 0)
    })
    if (found?.author.toLowerCase() !== author.toLowerCase() || found.title !== body.title) {
      throw new ApiError('This did not reach the server. Your draft is safe, so try again.', 0)
    }
  }
}

export function usePublish() {
  const { session } = useSession()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (draft: Draft) => publishActivity(draft, session?.email ?? ''),
    onSuccess: () => client.invalidateQueries({ queryKey: ['activities'] }),
  })
}
