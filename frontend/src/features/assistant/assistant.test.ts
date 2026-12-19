import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { sessionStore } from '../../lib/api/session'
import { sendChatMessage } from './queries'

const jwt = (claims: object) => `h.${btoa(JSON.stringify(claims)).replace(/=+$/, '')}.s`
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  sessionStore.clear()
})

afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllGlobals()
  sessionStore.clear()
})

test('sends guest chat without Authorization header', async () => {
  fetchMock.mockResolvedValueOnce(
    reply({
      reply: 'Only about 3% of Earth water is fresh.',
      suggestions: [{ slug: 'water-quiz', title: 'Water Quiz', type: 'Learning', reason: 'Matches your question' }],
      mode: 'curated',
    }),
  )

  const res = await sendChatMessage({ message: 'Explain water conservation' })
  expect(res.mode).toBe('curated')
  expect(res.suggestions).toHaveLength(1)
  const [, init] = fetchMock.mock.calls[0]!
  expect((init.headers as Record<string, string>).Authorization).toBeUndefined()
})

test('refreshes an expiring student token before calling /ai/chat', async () => {
  const expired = jwt({ email: 's@x.in', scholar_no: 'A1', exp: Math.floor(Date.now() / 1000) - 60 })
  const fresh = jwt({ email: 's@x.in', scholar_no: 'A1', exp: Math.floor(Date.now() / 1000) + 900 })
  sessionStore.signIn(expired)

  fetchMock.mockImplementation(async (url) => {
    if (url === '/api/student/refresh') return reply({ access_token: fresh })
    if (url === '/api/ai/chat') {
      return reply({ reply: 'Hi! Try the challenge next.', suggestions: [], mode: 'gemini' })
    }
    throw new Error(`Unexpected ${url}`)
  })

  const res = await sendChatMessage({ message: 'How is my progress?', activity_slug: 'water-quiz' })
  expect(res.mode).toBe('gemini')
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/student/refresh', '/api/ai/chat'])
  const [, chatInit] = fetchMock.mock.calls[1]!
  expect((chatInit.headers as Record<string, string>).Authorization).toBe(`Bearer ${fresh}`)
})
