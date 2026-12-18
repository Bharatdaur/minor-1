import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, request } from '../../lib/api/client'
import { activityDetailSchema, profileSchema, submitSchema, type ActivitySummary } from '../../lib/api/schemas'
import { activityQuery } from '../activities/queries'
import { useSession } from '../auth/session-hooks'

export type Evidence = { evidence_type: 'quiz'; evidence: string[] } | { evidence_type: 'doc'; evidence: string }
export type Outcome = { before: number; total: number; earned: number; streak: number }

const fetchProfile = (signal?: AbortSignal) => request('/student/profile', profileSchema, { auth: true, signal })

export function useProfile() {
  const { session } = useSession()
  return useQuery({
    queryKey: ['profile', session?.email],
    queryFn: ({ signal }) => fetchProfile(signal),
    enabled: session?.accountType === 'student',
  })
}

/**
 * Submits once. The reply holds the new total, so points earned come from the profile just before.
 * If the connection drops, ask the server whether the submission arrived instead of guessing.
 */
export async function submitActivity(slug: string, email: string, evidence: Evidence): Promise<Outcome> {
  const path = encodeURIComponent(slug)
  const before = await fetchProfile()
  let after: { ecopoints: number; streak: number }
  try {
    after = await request(`/student/activity-submit/${path}`, submitSchema, { method: 'POST', body: evidence, auth: true })
  } catch (error) {
    if (!(error instanceof ApiError) || !error.unreachable) throw error
    const arrived = await request(`/activity/${path}`, activityDetailSchema(email)).then(
      (activity) => activity.submitted,
      () => { throw new ApiError('The connection dropped, so we could not check whether this arrived. Try again. It can only count once.', 0) },
    )
    if (!arrived) throw new ApiError('This did not reach the server. Nothing was lost, so try again.', 0)
    after = await fetchProfile()
  }
  return { before: before.ecopoints, total: after.ecopoints, earned: after.ecopoints - before.ecopoints, streak: after.streak }
}

export const isDuplicate = (error: unknown) => error instanceof ApiError && /already submitted/i.test(error.message)

export function useSubmit(slug: string) {
  const { session } = useSession()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (evidence: Evidence) => submitActivity(slug, session?.email ?? '', evidence),
    onSettled: (_outcome, error) => {
      if (error && !isDuplicate(error)) return
      void client.invalidateQueries({ queryKey: ['profile'] })
      void client.invalidateQueries({ queryKey: ['activity', slug] })
    },
  })
}

/**
 * Which of these activities the student has finished. The backend has no history endpoint yet,
 * so this reads each activity's details. Replace with GET /student/submissions when it exists.
 */
export function useFinished(activities: ActivitySummary[]) {
  const { session } = useSession()
  const student = session?.accountType === 'student'
  return useQueries({
    queries: activities.map(({ slug }) => ({ ...activityQuery(slug, session?.email), enabled: student, staleTime: 5 * 60_000 })),
    combine: (results) => ({
      checking: student && results.some((result) => result.isPending),
      finished: new Set(activities.filter((_, i) => results[i]?.data?.submitted).map((activity) => activity.slug)),
    }),
  })
}
