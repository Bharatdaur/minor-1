import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import type { AccountType } from '../../lib/api/session'
import { useSession } from './session-hooks'

/** Screen guard only; leave out `type` to allow any account. The backend enforces the real permissions. */
export function RequireRole({ type, children }: { type?: AccountType; children: ReactNode }) {
  const { session, restoring } = useSession()
  const { pathname } = useLocation()
  if (restoring) return <p role="status" className="wrap py-16">Signing you back in…</p>
  if (!session) return <Navigate to="/login" replace state={{ from: pathname, type }} />
  if (type && session.accountType !== type) return <Navigate to="/" replace />
  return children
}
