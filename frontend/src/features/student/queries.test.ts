import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { sessionStore } from '../../lib/api/session'
import { submitActivity } from './queries'

const ME = 's@x.in'
const token = `h.${btoa(JSON.stringify({ email: ME, scholar_no: 'A1' }))}.s`
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const profile = (ecopoints: number) => reply({ email: ME, name: 'S', scholar_no: 'A1', ecopoints, streak: 1 })
const activity = (submitters: string[]) => reply({
  activity_id: 1, slug: 'a', type: 'Challange', author: 't@x.in', title: 'T', description: 'D', content: 'C', submissions: 1, quiz: null,
  evidences: submitters.map((student_email) => ({ evidence_type: 'doc', evidence: 'x', student_email })),
})
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
const submit = () => submitActivity('a', ME, { evidence_type: 'doc', evidence: 'done' })

beforeEach(() => { vi.stubGlobal('fetch', fetchMock); sessionStore.signIn(token) })
afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals(); sessionStore.clear() })

/** Answers each route in turn; an Error stands for a dropped connection. */
function server(routes: Record<string, (Response | Error)[]>) {
  fetchMock.mockImplementation(async (url) => {
    const next = routes[url.replace('/api', '')]?.shift()
    if (!next) throw new Error(`unexpected ${url}`)
    if (next instanceof Error) throw next
    return next
  })
}

test('points earned are the difference between totals', async () => {
  server({ '/student/profile': [profile(180)], '/student/activity-submit/a': [reply({ message: 'ok', ecopoints: 230, streak: 4 })] })
  expect(await submit()).toEqual({ before: 180, total: 230, earned: 50, streak: 4 })
})

test('a reply lost on the way back still counts as submitted', async () => {
  server({
    '/student/profile': [profile(180), profile(230)],
    '/student/activity-submit/a': [new TypeError('network')],
    '/activity/a': [activity(['other@x.in', 'S@X.in'])],
  })
  expect(await submit()).toMatchObject({ earned: 50, total: 230 })
})

test('a submission that never arrived says so', async () => {
  server({ '/student/profile': [profile(180)], '/student/activity-submit/a': [new TypeError('network')], '/activity/a': [activity(['other@x.in'])] })
  await expect(submit()).rejects.toThrow('did not reach the server')
})

test('when even the check fails, the student is told it is safe to retry', async () => {
  server({ '/student/profile': [profile(180)], '/student/activity-submit/a': [new TypeError('network')], '/activity/a': [new TypeError('network')] })
  await expect(submit()).rejects.toThrow('can only count once')
})

test('a rejection from the backend is passed on and not retried', async () => {
  server({ '/student/profile': [profile(180)], '/student/activity-submit/a': [reply({ error: 'Activity already submitted by this student.' }, 400)] })
  await expect(submit()).rejects.toThrow('already submitted')
  expect(fetchMock).toHaveBeenCalledTimes(2)
})
