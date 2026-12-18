import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, useSyncExternalStore } from 'react'
import * as z from 'zod/mini'
import { finishLogout, refreshSession, request } from '../../lib/api/client'
import { sessionStore, type Session } from '../../lib/api/session'

const healthSchema = z.object({ status: z.string() })
let restore: Promise<void> | null = null
let restored = false

/** After a reload the token is gone, but the refresh cookie can bring the session back. */
function restoreSession() {
  restore ??= (sessionStore.rememberedType() ? refreshSession().catch(() => {}) : finishLogout())
    .then(() => { restored = true })
  return restore
}

export function useSession() {
  const session = useSyncExternalStore(sessionStore.subscribe, sessionStore.get)
  const [done, setDone] = useState(restored)
  useEffect(() => { void restoreSession().then(() => setDone(true)) }, [])
  return { session, restoring: !done && !session && sessionStore.rememberedType() !== null }
}

/** Where each kind of account starts. */
export const HOME = {
  student: { path: '/dashboard', label: 'My island' },
  teacher: { path: '/teacher', label: 'My activities' },
  admin: { path: '/admin', label: 'Accounts' },
} as const
export const homeFor = (session: Session) => HOME[session.accountType].path

/** Pings the free-tier backend so it starts waking before anyone needs it. */
export function useBackendStatus() {
  const { isSuccess, isError, refetch } = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => request('/health', healthSchema, { signal, timeout: 60_000 }),
    retry: 4,
    retryDelay: 3000,
    staleTime: 5 * 60_000,
  })
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (isSuccess) return
    const timer = setTimeout(() => setSlow(true), 2500)
    return () => clearTimeout(timer)
  }, [isSuccess])
  return { status: isSuccess ? 'awake' : isError ? 'down' : slow ? 'waking' : 'checking', retry: refetch } as const
}
