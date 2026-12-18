import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, request } from '../../lib/api/client'
import { historySchema, profileSchema, submitSchema, type HistoryItem, type Status } from '../../lib/api/schemas'
import { useSession } from '../auth/session-hooks'

export type Evidence = { evidence_type: 'quiz'; evidence: string[] } | { evidence_type: 'doc'; evidence: string }
export type Outcome = { status: Status; earned: number; total: number; streak: number; correct: number | null; questions: number | null }

const fetchProfile = (signal?: AbortSignal) => request('/student/profile', profileSchema, { auth: true, signal })
const fetchHistory = async (signal?: AbortSignal) =>
  (await request('/student/submissions', historySchema, { auth: true, signal })).submissions

export function useProfile() {
  const { session } = useSession()
  return useQuery({
    queryKey: ['profile', session?.email],
    queryFn: ({ signal }) => fetchProfile(signal),
    enabled: session?.accountType === 'student',
  })
}

/** Everything the student has submitted. Teachers decide at any time, so it is re-read whenever a page opens. */
export function useHistory() {
  const { session } = useSession()
  return useQuery({
    queryKey: ['history', session?.email],
    queryFn: ({ signal }) => fetchHistory(signal),
    enabled: session?.accountType === 'student',
    staleTime: 0,
  })
}

export const bySlug = (history: HistoryItem[] | undefined): ReadonlyMap<string, HistoryItem> =>
  new Map(history?.map((item) => [item.slug, item]))

/** Submits once. If the connection drops, ask the server whether it arrived instead of guessing. */
export async function submitActivity(slug: string, evidence: Evidence): Promise<Outcome> {
  try {
    const reply = await request(`/student/activity-submit/${encodeURIComponent(slug)}`, submitSchema, { method: 'POST', body: evidence, auth: true })
    return {
      status: reply.status, earned: reply.points_awarded, total: reply.ecopoints, streak: reply.streak,
      correct: reply.correct ?? null, questions: reply.questions ?? null,
    }
  } catch (error) {
    if (!(error instanceof ApiError) || !error.unreachable) throw error
    const found = await fetchHistory().then(
      (history) => history.find((item) => item.slug === slug && item.status !== 'rejected'),
      () => { throw new ApiError('The connection dropped, so we could not check whether this arrived. Try again. It can only count once.', 0) },
    )
    if (!found) throw new ApiError('This did not reach the server. Nothing was lost, so try again.', 0)
    const profile = await fetchProfile()
    return { status: found.status, earned: found.points_awarded, total: profile.ecopoints, streak: profile.streak, correct: null, questions: null }
  }
}

export const isDuplicate = (error: unknown) => error instanceof ApiError && /already submitted/i.test(error.message)

export function useSubmit(slug: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (evidence: Evidence) => submitActivity(slug, evidence),
    onSettled: (_outcome, error) => {
      if (error && !isDuplicate(error)) return
      for (const key of ['profile', 'history', 'leaderboard']) void client.invalidateQueries({ queryKey: [key] })
      void client.invalidateQueries({ queryKey: ['activity', slug] })
    },
  })
}
