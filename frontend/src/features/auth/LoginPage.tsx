import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Navigate, useLocation } from 'react-router'
import * as z from 'zod/mini'
import { ApiError, login } from '../../lib/api/client'
import type { AccountType } from '../../lib/api/session'
import { homeFor, useBackendStatus, useSession } from './session-hooks'

const ROLES: { type: AccountType; label: string }[] = [
  { type: 'student', label: 'Student' },
  { type: 'teacher', label: 'Teacher' },
  { type: 'admin', label: 'Admin' },
]
const formSchema = z.object({
  email: z.string().check(z.trim(), z.email('Enter a valid email address.')),
  password: z.string().check(z.minLength(1, 'Enter your password.')),
})

export default function LoginPage() {
  const { session } = useSession()
  const location = useLocation()
  const { status, retry } = useBackendStatus()
  const [type, setType] = useState<AccountType>('student')
  const [failure, setFailure] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(formSchema),
    defaultValues: { email: '', password: '' },
  })

  if (session) {
    // Return to the page that asked for a login, unless it belongs to another kind of account.
    const { from, type: wanted } = (location.state ?? {}) as { from?: string; type?: AccountType }
    return <Navigate to={from && (!wanted || wanted === session.accountType) ? from : homeFor(session)} replace />
  }

  const onSubmit = handleSubmit(async (values) => {
    setFailure('')
    try {
      await login(type, values)
    } catch (error) {
      setFailure(
        error instanceof ApiError && error.unreachable
          ? 'The server did not answer. It may still be waking up, so wait a moment and log in again.'
          : error instanceof Error ? error.message : 'Login failed. Try again.',
      )
    }
  })

  return (
    <div className="flex flex-1 items-start justify-center bg-sky px-5 py-10 sm:py-16">
      <form noValidate onSubmit={onSubmit} className="w-full max-w-md rounded-2xl bg-paper p-6 sm:p-9">
        <h1 className="text-4xl">Log in</h1>
        <p className="mt-2 text-ink-soft">Your school or college creates your account.</p>

        <fieldset className="mt-7">
          <legend className="font-semibold">I am a</legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {ROLES.map((role) => (
              <label
                key={role.type}
                className="relative rounded-lg border-2 border-line py-2.5 text-center font-semibold has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink"
              >
                <input
                  type="radio"
                  name="role"
                  className="sr-only"
                  checked={type === role.type}
                  onChange={() => { setType(role.type); setFailure('') }}
                />
                {role.label}
              </label>
            ))}
          </div>
        </fieldset>

        <label htmlFor="email" className="mt-6 block font-semibold">Email</label>
        <input id="email" type="email" autoComplete="username" className="field mt-1.5" aria-invalid={!!errors.email} aria-describedby="email-error" {...register('email')} />
        <p id="email-error" className="mt-1 text-sm text-danger">{errors.email?.message}</p>

        <label htmlFor="password" className="mt-4 block font-semibold">Password</label>
        <input id="password" type="password" autoComplete="current-password" className="field mt-1.5" aria-invalid={!!errors.password} aria-describedby="password-error" {...register('password')} />
        <p id="password-error" className="mt-1 text-sm text-danger">{errors.password?.message}</p>

        {failure && <p role="alert" className="mt-5 border-l-4 border-danger bg-white p-3">{failure}</p>}
        <button type="submit" className="btn mt-6 w-full" disabled={isSubmitting}>{isSubmitting ? 'Logging in…' : 'Log in'}</button>

        <div role="status" className="mt-4 min-h-12 text-sm text-ink-soft">
          {status === 'waking' && 'The server is waking up. This can take a minute or two after a quiet spell.'}
          {status === 'awake' && 'The server is ready.'}
          {status === 'down' && (
            <>The server is not answering. <button type="button" className="font-semibold text-ink underline" onClick={() => void retry()}>Check again</button></>
          )}
        </div>
      </form>
    </div>
  )
}
