import type { ZodMiniType } from 'zod/mini'
import * as z from 'zod/mini'
import { loginSchema } from './schemas'
import { sessionFromToken, sessionStore, type AccountType } from './session'

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
  /** No usable answer from the backend: offline, asleep or restarting. */
  get unreachable() {
    return this.status === 0 || this.status >= 502
  }
}

type Options = { method?: string; body?: unknown; auth?: boolean; timeout?: number; signal?: AbortSignal }

async function send(path: string, { method = 'GET', body, auth, timeout = 90_000, signal }: Options) {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const token = sessionStore.token()
  if (auth && token) headers.Authorization = `Bearer ${token}`
  const limit = AbortSignal.timeout(timeout)
  try {
    const response = await fetch(`/api${path}`, {
      method,
      headers,
      credentials: 'include',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
    })
    const data: unknown = await response.json().catch((error) => {
      if (signal?.aborted || limit.aborted) throw error
      return null
    })
    return { response, data }
  } catch (error) {
    if (signal?.aborted) throw error
    throw new ApiError('The EcoQuest server did not respond. Check your connection and try again.', 0)
  }
}

function unwrap<T>({ response, data }: Awaited<ReturnType<typeof send>>, schema: ZodMiniType<T>): T {
  if (!response.ok) {
    const message = (data as { error?: unknown } | null)?.error
    throw new ApiError(
      typeof message === 'string' ? message : `The server returned an error (${response.status}).`,
      response.status,
    )
  }
  const parsed = schema.safeParse(data)
  if (!parsed.success) throw new ApiError('The server sent a reply this page does not understand.', 500)
  return parsed.data
}

let refreshing: Promise<void> | null = null

/** Refresh tokens rotate on use, so every caller shares one request. */
export function refreshSession(): Promise<void> {
  refreshing ??= runRefresh().finally(() => { refreshing = null })
  return refreshing
}

async function runRefresh() {
  const accountType = sessionStore.get()?.accountType ?? sessionStore.rememberedType()
  if (!accountType) throw new ApiError('Log in to continue.', 401)
  const epoch = sessionStore.epoch()
  try {
    const { access_token } = unwrap(await send(`/${accountType}/refresh`, {}), loginSchema)
    if (sessionStore.epoch() !== epoch) throw new ApiError('Your session changed. Try again.', 401)
    if (sessionFromToken(access_token).accountType !== accountType) {
      throw new ApiError('Your session has ended. Log in again.', 401)
    }
    sessionStore.renew(access_token)
  } catch (error) {
    // A sleeping server must not sign anyone out; only a real rejection does.
    const rejected = error instanceof ApiError && (error.status === 401 || error.status === 403)
    if (rejected && sessionStore.epoch() === epoch) sessionStore.clear()
    throw error
  }
}

export async function request<T>(path: string, schema: ZodMiniType<T>, options: Options = {}): Promise<T> {
  let result = await send(path, options)
  if (options.auth && result.response.status === 401) {
    await refreshSession()
    result = await send(path, options)
  }
  return unwrap(result, schema)
}

const PENDING_LOGOUT = 'ecoquest_logout'
const flag = {
  get: () => { try { return localStorage.getItem(PENDING_LOGOUT) !== null } catch { return false } },
  set: (on: boolean) => {
    try {
      if (on) localStorage.setItem(PENDING_LOGOUT, '1')
      else localStorage.removeItem(PENDING_LOGOUT)
    } catch { /* storage blocked: an offline logout is then not repeated */ }
  },
}
let ending: Promise<void> | null = null

function endServerSession() {
  ending ??= request('/logout', z.object({ message: z.string() }), { method: 'POST', timeout: 20_000 })
    .then(() => flag.set(false), () => { /* offline or asleep: repeated on the next visit */ })
    .finally(() => { ending = null })
  return ending
}

/** Signs out here at once, and ends the session on the server so the cookie stops working. */
export function logout() {
  sessionStore.clear()
  flag.set(true)
  return endServerSession()
}

/** Repeats a logout that could not reach the server last time. */
export const finishLogout = () => (flag.get() ? endServerSession() : Promise.resolve())

export async function login(accountType: AccountType, credentials: { email: string; password: string }) {
  // A late logout reply would remove the cookie this login is about to receive.
  await finishLogout()
  const { access_token } = await request(`/${accountType}/login`, loginSchema, { method: 'POST', body: credentials })
  flag.set(false)
  sessionStore.signIn(access_token)
}
