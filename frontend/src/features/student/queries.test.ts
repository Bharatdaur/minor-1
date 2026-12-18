import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { sessionStore } from '../../lib/api/session'
import { submitActivity } from './queries'

const token = `h.${btoa(JSON.stringify({ email: 's@x.in', scholar_no: 'A1' }))}.s`
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const profile = (ecopoints: number) => reply({ email: 's@x.in', name: 'S', scholar_no: 'A1', ecopoints, streak: 1 })
const history = (...items: [string, string, number][]) => reply({
  submissions: items.map(([slug, status, points_awarded], i) => ({ submission_id: i, slug, title: 'T', type: 'Challange', status, points_awarded, feedback: null })),
})
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
const submit = () => submitActivity('a', { evidence_type: 'doc', evidence: 'done' })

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
const SUBMIT = '/student/activity-submit/a'
const HISTORY = '/student/submissions'

test('the result comes from the reply', async () => {
  server({ [SUBMIT]: [reply({ status: 'approved', points_awarded: 30, correct: 4, questions: 5, ecopoints: 230, streak: 4 })] })
  expect(await submit()).toEqual({ status: 'approved', earned: 30, total: 230, streak: 4, correct: 4, questions: 5 })
})

test('a reply lost on the way back still counts as submitted', async () => {
  server({ [SUBMIT]: [new TypeError('network')], [HISTORY]: [history(['b', 'approved', 50], ['a', 'pending', 0])], '/student/profile': [profile(180)] })
  expect(await submit()).toMatchObject({ status: 'pending', earned: 0, total: 180 })
})

test.each([
  ['nothing arrived', history(['b', 'approved', 50])],
  ['only the earlier, rejected try is there', history(['a', 'rejected', 0])],
])('when %s, the student can try again', async (_name, answer) => {
  server({ [SUBMIT]: [new TypeError('network')], [HISTORY]: [answer] })
  await expect(submit()).rejects.toThrow('did not reach the server')
})

test('when even the check fails, the student is told it is safe to retry', async () => {
  server({ [SUBMIT]: [new TypeError('network')], [HISTORY]: [new TypeError('network')] })
  await expect(submit()).rejects.toThrow('can only count once')
})

test('a rejection from the backend is passed on and not retried', async () => {
  server({ [SUBMIT]: [reply({ error: 'Activity already submitted by this student.' }, 400)] })
  await expect(submit()).rejects.toThrow('already submitted')
  expect(fetchMock).toHaveBeenCalledTimes(1)
})
