import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as z from 'zod/mini'
import { ApiError, request } from '../../lib/api/client'
import { activityTypeSchema, statusSchema } from '../../lib/api/schemas'
import { useSession } from '../auth/session-hooks'
import { toPayload, type Draft } from './draft'

const mineSchema = z.object({
  activities: z.array(z.object({
    activity_id: z.number(), slug: z.string(), type: activityTypeSchema, title: z.string(), description: z.string(),
    submissions: z.number(), pending: z.number(),
  })),
})

const ownActivitySchema = z.object({
  slug: z.string(), type: activityTypeSchema, title: z.string(), description: z.string(), content: z.string(), submissions: z.number(),
  quiz: z.nullish(z.object({
    duration: z.nullish(z.number()),
    questions: z.array(z.object({ title: z.string(), A: z.string(), B: z.string(), C: z.string(), D: z.string(), ans: z.string() })),
  })),
  evidences: z.array(z.object({ evidence: z.unknown() })),
})
export type OwnActivity = z.infer<typeof ownActivitySchema>

const submissionSchema = z.object({
  submission_id: z.number(), student_name: z.string(), scholar_no: z.string(),
  evidence: z.union([z.string(), z.array(z.string())]),
  correct: z.nullish(z.number()), status: statusSchema, feedback: z.nullish(z.string()),
  points_awarded: z.number(), submitted_at: z.nullish(z.string()),
})
export type Submission = z.infer<typeof submissionSchema>

export const ownDetailSchema = z.object({ activity: ownActivitySchema, submissions: z.array(submissionSchema) })
export type OwnDetail = z.infer<typeof ownDetailSchema>

export const useMyActivities = () =>
  useQuery({
    queryKey: ['teaching', useSession().session?.email],
    queryFn: async ({ signal }) => (await request('/teacher/activities', mineSchema, { auth: true, signal })).activities,
    staleTime: 0,
  })

export const ownDetailQuery = (slug: string) =>
  queryOptions({
    queryKey: ['teaching', 'activity', slug],
    queryFn: ({ signal }) => request(`/teacher/activity/${encodeURIComponent(slug)}`, ownDetailSchema, { auth: true, signal }),
  })

/** For each question, how many students chose the right answer. */
export function questionResults({ activity, submissions }: OwnDetail) {
  return (activity.quiz?.questions ?? []).map((question, i) => ({
    title: question.title,
    right: submissions.filter(({ evidence }) => Array.isArray(evidence) && evidence[i]?.toUpperCase() === question.ans.trim().toUpperCase()).length,
  }))
}

/** Publishes once. If the reply is lost, look for the activity instead of guessing. */
export async function publishActivity(draft: Draft) {
  const body = toPayload(draft)
  try {
    await request('/teacher/activity', z.object({ slug: z.string() }), { method: 'POST', body, auth: true })
  } catch (error) {
    if (!(error instanceof ApiError) || !error.unreachable) throw error
    const found = await request(`/teacher/activity/${encodeURIComponent(body.slug)}`, ownDetailSchema, { auth: true }).catch((checkError) => {
      if (checkError instanceof ApiError && checkError.status === 404) return null
      throw new ApiError('The connection dropped, so we could not check whether this was published. Look in My activities before trying again.', 0)
    })
    if (found?.activity.title !== body.title) throw new ApiError('This did not reach the server. Your draft is safe, so try again.', 0)
  }
}

function useTeachingMutation<T>(run: (input: T) => Promise<unknown>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: run,
    // Also after an error: the server's own state is the only sure answer.
    onSettled: () => Promise.all(['teaching', 'activities', 'activity'].map((key) => client.invalidateQueries({ queryKey: [key] }))),
  })
}

export const usePublish = () => useTeachingMutation(publishActivity)

/** Saving the same edit twice is harmless, so a dropped connection only needs another try. */
export const useSaveEdit = (slug: string, questionsLocked: boolean) =>
  useTeachingMutation((draft: Draft) => {
    const { type: _type, slug: _slug, ...body } = toPayload(draft)
    if (questionsLocked) delete (body as { quiz?: unknown }).quiz
    return request(`/teacher/activity/${encodeURIComponent(slug)}`, z.object({ slug: z.string() }), { method: 'PUT', body, auth: true })
  })

const doneSchema = z.object({ message: z.string() })

export function useDeleteActivity(slug: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => request(`/teacher/activity/${encodeURIComponent(slug)}`, doneSchema, { method: 'DELETE', auth: true }),
    onSuccess: () => {
      client.removeQueries({ queryKey: ['teaching', 'activity', slug] })
      void client.invalidateQueries({ queryKey: ['activities'] })
    },
  })
}

export type Decision = { id: number; status: 'approved' | 'rejected'; feedback?: string }
export const useReview = () =>
  useTeachingMutation(({ id, ...body }: Decision) =>
    request(`/teacher/submission/${id}`, submissionSchema, { method: 'PATCH', body, auth: true }))
