export type AccountType = 'student' | 'teacher' | 'admin'
export type AdminRole = 'admin' | 'hr' | 'student_manager'
export type Session = { accountType: AccountType; email: string; scholarNo?: string; role?: AdminRole; exp?: number }

const STORAGE_KEY = 'ecoquest_account_type'
const ACCOUNT_TYPES: readonly string[] = ['student', 'teacher', 'admin']

function readStorage(): string | null {
  try { return localStorage.getItem(STORAGE_KEY) } catch { return null }
}
function writeStorage(value: string | null) {
  try {
    if (value) localStorage.setItem(STORAGE_KEY, value)
    else localStorage.removeItem(STORAGE_KEY)
  } catch { /* storage blocked: the session just won't survive a reload */ }
}

export function sessionFromToken(token: string): Session {
  const payload = token.split('.')[1]
  if (!payload) throw new Error('Malformed token')
  const binary = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  const claims = JSON.parse(new TextDecoder().decode(bytes))
  if (typeof claims.email !== 'string') throw new Error('Malformed token')
  const exp = typeof claims.exp === 'number' ? claims.exp : undefined
  if (claims.scholar_no) return { accountType: 'student', email: claims.email, scholarNo: claims.scholar_no, ...(exp !== undefined && { exp }) }
  if (claims.role) return { accountType: 'admin', email: claims.email, role: claims.role, ...(exp !== undefined && { exp }) }
  return { accountType: 'teacher', email: claims.email, ...(exp !== undefined && { exp }) }
}

// The access token lives in memory only. Storage holds just the account type, to know which refresh route to use.
let token: string | null = null
let session: Session | null = null
let epoch = 0
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

export const sessionStore = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  get: () => session,
  token: () => token,
  /** Changes on every sign-in or sign-out, so late refresh replies can be ignored. */
  epoch: () => epoch,
  rememberedType(): AccountType | null {
    const value = readStorage()
    return value && ACCOUNT_TYPES.includes(value) ? (value as AccountType) : null
  },
  signIn(newToken: string) {
    session = sessionFromToken(newToken)
    token = newToken
    epoch++
    writeStorage(session.accountType)
    notify()
  },
  renew(newToken: string) {
    session = sessionFromToken(newToken)
    token = newToken
    notify()
  },
  clear() {
    token = null
    session = null
    epoch++
    writeStorage(null)
    notify()
  },
}
