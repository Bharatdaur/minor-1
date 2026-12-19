import * as z from 'zod/mini'
import { ApiError, request } from '../../lib/api/client'
import type { AdminRole } from '../../lib/api/session'

export type Kind = 'student' | 'teacher' | 'admin'
export type Mode = 'create' | 'update'
export type AccountForm = { email: string; name: string; password: string; scholar_no: string; role: string; ecopoints: string; streak: string }

export const KIND_LABEL: Record<Kind, string> = { student: 'Student', teacher: 'Teacher', admin: 'Admin' }
export const ROLE_LABEL: Record<AdminRole, string> = { admin: 'Full admin', hr: 'HR', student_manager: 'Student manager' }

/** Matches the access rules in SecurityConfig.java, which the backend enforces. */
export const kindsFor = (role: AdminRole | undefined): Kind[] =>
  role === 'admin' ? ['student', 'teacher', 'admin'] : role === 'hr' ? ['teacher', 'admin'] : role === 'student_manager' ? ['student'] : []

export const blankAccount = (): AccountForm => ({ email: '', name: '', password: '', scholar_no: '', role: '', ecopoints: '', streak: '' })

export const fieldsFor = (kind: Kind, mode: Mode): (keyof AccountForm)[] => [
  'email', 'name',
  ...(kind === 'student' ? (['scholar_no'] as const) : []),
  ...(kind === 'admin' ? (['role'] as const) : []),
  'password',
  ...(kind === 'student' && mode === 'update' ? (['ecopoints', 'streak'] as const) : []),
]

const MISSING: Partial<Record<keyof AccountForm, string>> = {
  name: 'Add their name.', password: 'Add a password.', scholar_no: 'Add their scholar number.', role: 'Choose what they can manage.',
}

export function findAccountProblems(form: AccountForm, kind: Kind, mode: Mode) {
  const problems: Partial<Record<keyof AccountForm, string>> = {}
  const fields = fieldsFor(kind, mode)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) problems.email = 'Enter a valid email address.'
  if (form.password && form.password.length < 8) problems.password = 'Use at least 8 characters.'
  for (const field of ['ecopoints', 'streak'] as const) {
    if (fields.includes(field) && form[field].trim() && !/^\d{1,7}$/.test(form[field].trim())) problems[field] = 'Use a whole number, 0 or more.'
  }
  if (mode === 'create') {
    for (const field of fields) if (!form[field].trim() && MISSING[field]) problems[field] = MISSING[field]
  } else if (!problems.email && fields.every((field) => field === 'email' || !form[field].trim())) {
    problems.name = 'Fill in at least one thing to change.'
  }
  return problems
}

/** Empty fields are left out, which the backend treats as "keep the current value". */
export function toAccountBody(form: AccountForm, kind: Kind, mode: Mode) {
  return Object.fromEntries(fieldsFor(kind, mode).flatMap((field) => {
    // Spaces can be part of a password, so it is sent exactly as typed.
    const value = field === 'password' ? form.password : form[field].trim()
    if (!value.trim()) return []
    return [[field, field === 'ecopoints' || field === 'streak' ? Number(value) : value]]
  }))
}

const savedSchema = z.object({ email: z.string(), name: z.string() })

export async function saveAccount(form: AccountForm, kind: Kind, mode: Mode) {
  try {
    return await request(`/admin/create-${kind}`, savedSchema, {
      method: mode === 'create' ? 'POST' : 'PUT', body: toAccountBody(form, kind, mode), auth: true,
    })
  } catch (error) {
    if (!(error instanceof ApiError) || !error.unreachable) throw error
    throw new ApiError(
      mode === 'create'
        ? 'The connection dropped, so the account may or may not exist. Try again. If it says the email is already used, the account was created.'
        : 'The connection dropped, so the change may not be saved. It is safe to try again.',
      0,
    )
  }
}
