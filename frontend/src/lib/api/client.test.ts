import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import * as z from 'zod/mini'
import { finishLogout, login, logout, refreshSession, request } from './client'
import { sessionStore } from './session'

const jwt = (claims: object) => `h.${btoa(JSON.stringify(claims)).replace(/=+$/, '')}.s`
const student = (n: number) => jwt({ email: 's@x.in', scholar_no: 'A1', n })
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const any = z.unknown()
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()

beforeEach(() => { vi.stubGlobal('fetch', fetchMock); sessionStore.clear() })
afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals() })

test('several 401s share one refresh and are retried with the new token', async () => {
  sessionStore.signIn(student(1))
  const fresh = student(2)
  fetchMock.mockImplementation(async (url, init) => {
    if (url === '/api/student/refresh') return reply(200, { access_token: fresh })
    const sent = (init.headers as Record<string, string>).Authorization
    return sent === `Bearer ${fresh}` ? reply(200, { ok: true }) : reply(401, { error: 'expired' })
  })
  await Promise.all([1, 2, 3].map((n) => request(`/x/${n}`, any, { auth: true })))
  expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/refresh'))).toHaveLength(1)
})

test('a rejected refresh signs out', async () => {
  sessionStore.signIn(student(1))
  fetchMock.mockImplementation(async () => reply(401, { error: 'no' }))
  await expect(request('/x', any, { auth: true })).rejects.toMatchObject({ status: 401 })
  expect(sessionStore.get()).toBeNull()
  expect(sessionStore.rememberedType()).toBeNull()
})

test('an unreachable server does not sign out', async () => {
  sessionStore.signIn(student(1))
  fetchMock.mockRejectedValue(new TypeError('network'))
  await expect(refreshSession()).rejects.toMatchObject({ unreachable: true })
  expect(sessionStore.get()?.email).toBe('s@x.in')
})

test('signing out during a refresh stays signed out', async () => {
  sessionStore.signIn(student(1))
  let answer!: (r: Response) => void
  fetchMock.mockReturnValue(new Promise((resolve) => { answer = resolve }))
  const pending = refreshSession()
  sessionStore.clear()
  answer(reply(200, { access_token: student(2) }))
  await expect(pending).rejects.toThrow()
  expect(sessionStore.get()).toBeNull()
})

test.each([
  ['student', { email: 'a', scholar_no: '1' }, { accountType: 'student' }],
  ['teacher', { email: 'a' }, { accountType: 'teacher' }],
  ['admin', { email: 'a', role: 'hr' }, { accountType: 'admin', role: 'hr' }],
] as const)('login identifies a %s', async (type, claims, expected) => {
  fetchMock.mockResolvedValue(reply(200, { access_token: jwt(claims) }))
  await login(type, { email: 'a', password: 'b' })
  expect(sessionStore.get()).toMatchObject(expected)
})

test('a wrong password shows the backend message without trying a refresh', async () => {
  fetchMock.mockResolvedValue(reply(401, { error: 'Invalid email or password.' }))
  await expect(login('student', { email: 'a', password: 'b' })).rejects.toThrow('Invalid email or password.')
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('logging out ends the session on the server', async () => {
  sessionStore.signIn(student(1))
  fetchMock.mockResolvedValue(reply(200, { message: 'Logged out' }))
  const done = logout()
  expect(sessionStore.get()).toBeNull()
  await done
  expect(fetchMock.mock.calls.map(([url, init]) => `${init.method} ${url}`)).toEqual(['POST /api/logout'])
  await finishLogout()
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('a logout that could not reach the server is repeated before the next login', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('network'))
  await logout()
  fetchMock.mockImplementation(async (url) => (url.endsWith('/logout') ? reply(200, { message: 'ok' }) : reply(200, { access_token: student(1) })))
  await login('student', { email: 'a', password: 'b' })
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/logout', '/api/logout', '/api/student/login'])
  expect(sessionStore.get()?.email).toBe('s@x.in')
})
