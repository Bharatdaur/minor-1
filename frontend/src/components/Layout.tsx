import { useQueryClient } from '@tanstack/react-query'
import { Suspense, useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { HOME, useSession } from '../features/auth/session-hooks'
import { EcoAssistant } from '../features/assistant/EcoAssistant'
import { logout } from '../lib/api/client'

export function Layout() {
  const { session, restoring } = useSession()
  const navigate = useNavigate()
  const client = useQueryClient()
  const home = session && HOME[session.accountType]
  const { pathname } = useLocation()
  const shown = useRef(pathname)
  useEffect(() => {
    // Not on the first page, so a reload can keep its place.
    if (shown.current !== pathname) window.scrollTo({ top: 0, behavior: 'instant' })
    shown.current = pathname
  }, [pathname])
  const header = pathname === '/' ? 'pointer-events-none absolute inset-x-0 top-0 z-30 *:*:pointer-events-auto' : pathname === '/login' ? 'bg-sky' : 'border-b border-line'

  return (
    <div className="relative flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:bg-white focus:p-3">Skip to content</a>
      <header className={header}>
        <nav aria-label="Main" className="wrap flex min-h-18 flex-wrap items-center gap-x-3 gap-y-1 sm:gap-x-8">
          <Link to="/" className="mr-auto flex items-center gap-2 font-display text-xl font-bold tracking-tight">
            <img src="/favicon.svg" alt="" width={30} height={30} />
            <span className={home ? 'max-sm:sr-only' : ''}>EcoQuest</span>
          </Link>
          {home && (
            <NavLink end to={home.path} className="py-2 font-semibold underline-offset-8 hover:underline aria-[current=page]:underline">
              {home.label}
            </NavLink>
          )}
          <NavLink to="/activities" className="py-2 font-semibold underline-offset-8 hover:underline aria-[current=page]:underline">
            Activities
          </NavLink>
          {session && (
            <NavLink to="/leaderboard" className="py-2 font-semibold underline-offset-8 hover:underline aria-[current=page]:underline max-sm:hidden">
              Leaderboard
            </NavLink>
          )}
          <EcoAssistant />
          {session ? (
            <button
              className="py-2 font-semibold underline-offset-8 hover:underline"
              onClick={() => { void logout(); client.clear(); navigate('/') }}
            >
              Log out
            </button>
          ) : (
            <Link to="/login" className={`py-2 font-semibold underline-offset-8 hover:underline ${restoring ? 'invisible' : ''}`}>
              Log in
            </Link>
          )}
        </nav>
      </header>
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        <Suspense fallback={<p role="status" className="wrap py-16">Loading…</p>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
