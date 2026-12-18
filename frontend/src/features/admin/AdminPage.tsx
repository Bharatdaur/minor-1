import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm, type FieldErrors } from 'react-hook-form'
import { Field } from '../../components/Field'
import { useSession } from '../auth/session-hooks'
import { blankAccount, fieldsFor, findAccountProblems, KIND_LABEL, kindsFor, ROLE_LABEL, saveAccount, type AccountForm, type Kind, type Mode } from './accounts'

type Saved = { id: number; text: string }

export default function AdminPage() {
  const { session } = useSession()
  const kinds = kindsFor(session?.role)
  const [chosen, setKind] = useState<Kind | null>(null)
  const [mode, setMode] = useState<Mode>('create')
  const [saved, setSaved] = useState<Saved[]>([])
  const kind = chosen && kinds.includes(chosen) ? chosen : kinds[0]

  if (!kind) return <p className="wrap py-16 text-lg">This admin account has no permissions yet. Ask a full admin to set its role.</p>
  const tab = 'min-h-11 rounded-lg px-4 font-semibold not-aria-pressed:hover:bg-sky aria-pressed:bg-ink aria-pressed:text-white'
  return (
    <div className="wrap grid gap-12 py-10 lg:grid-cols-[minmax(0,38rem)_1fr] lg:gap-20 lg:py-16">
      <div>
        <h1 className="text-[clamp(2.5rem,6vw,4rem)]">Accounts</h1>
        {kinds.length > 1 && (
          <div role="group" aria-label="Account type" className="mt-7 flex flex-wrap gap-2">
            {kinds.map((item) => (
              <button key={item} aria-pressed={item === kind} className={tab} onClick={() => setKind(item)}>{KIND_LABEL[item]}s</button>
            ))}
          </div>
        )}
        <div role="group" aria-label="Action" className="mt-3 flex flex-wrap gap-2">
          <button aria-pressed={mode === 'create'} className={tab} onClick={() => setMode('create')}>Create</button>
          <button aria-pressed={mode === 'update'} className={tab} onClick={() => setMode('update')}>Update</button>
        </div>
        <AccountEditor key={`${kind}-${mode}`} kind={kind} mode={mode} onSaved={(text) => setSaved((now) => [{ id: now.length, text }, ...now])} />
      </div>
      <section aria-labelledby="done" className="h-fit rounded-2xl bg-sky p-6">
        <h2 id="done" className="text-2xl">Done just now</h2>
        {saved.length ? (
          <ul className="mt-3 grid gap-2">{saved.map((item) => <li key={item.id} className="break-words">{item.text}</li>)}</ul>
        ) : <p className="mt-3">Accounts you create or change on this visit are listed here. The server has no full list yet.</p>}
      </section>
    </div>
  )
}

const LABELS: Record<keyof AccountForm, string> = {
  email: 'Email', name: 'Full name', password: 'Password', scholar_no: 'Scholar number', role: 'Can manage', ecopoints: 'Eco Points', streak: 'Activity streak',
}

function AccountEditor({ kind, mode, onSaved }: { kind: Kind; mode: Mode; onSaved: (text: string) => void }) {
  const [visible, setVisible] = useState(false)
  const { register, handleSubmit, reset, setFocus, formState: { errors } } = useForm<AccountForm>({
    defaultValues: blankAccount(),
    resolver: (values) => {
      const problems = findAccountProblems(values, kind, mode)
      const list = Object.entries(problems)
      if (!list.length) return { values, errors: {} }
      return { values: {}, errors: Object.fromEntries(list.map(([field, message]) => [field, { type: 'invalid', message }])) as FieldErrors<AccountForm> }
    },
  })
  const save = useMutation({
    mutationFn: (form: AccountForm) => saveAccount(form, kind, mode),
    onSuccess: (account) => {
      onSaved(`${KIND_LABEL[kind]} ${mode === 'create' ? 'created' : 'updated'}: ${account.name}, ${account.email}`)
      reset()
      setVisible(false)
      setFocus('email')
    },
  })
  const create = mode === 'create'
  const what = KIND_LABEL[kind].toLowerCase()

  return (
    <form noValidate className="mt-8 grid gap-4" onSubmit={handleSubmit((form) => save.mutate(form))}>
      <h2 className="text-3xl">{create ? `Create ${kind === 'admin' ? 'an' : 'a'} ${what}` : `Update ${kind === 'admin' ? 'an' : 'a'} ${what}`}</h2>
      {!create && <p className="text-lg">Enter the account's email, then only the things you want to change.</p>}
      {fieldsFor(kind, mode).map((field) => (
        <Field
          key={field}
          id={`account-${field}`}
          label={field === 'email' ? 'Email' : create ? LABELS[field] : `New ${LABELS[field].toLowerCase()}`}
          error={errors[field]?.message}
          hint={field === 'password' && create ? 'At least 8 characters. Share it with them privately, because it cannot be shown again.' : undefined}
        >
          {(input) => field === 'role' ? (
            <select {...input} {...register('role')}>
              <option value="">{create ? 'Choose one' : 'Keep the same'}</option>
              <option value="admin">{ROLE_LABEL.admin}: everyone</option>
              <option value="hr">{ROLE_LABEL.hr}: teachers and admins</option>
              <option value="student_manager">{ROLE_LABEL.student_manager}: students</option>
            </select>
          ) : field === 'password' ? (
            <span className="relative block">
              <input {...input} type={visible ? 'text' : 'password'} autoComplete="new-password" className={`${input.className} pr-20`} {...register('password')} />
              <button type="button" aria-pressed={visible} className="absolute inset-y-0 right-0 px-4 font-semibold underline underline-offset-4" onClick={() => setVisible(!visible)}>
                {visible ? 'Hide' : 'Show'}<span className="sr-only"> password</span>
              </button>
            </span>
          ) : (
            <input
              {...input}
              type={field === 'email' ? 'email' : 'text'}
              inputMode={field === 'ecopoints' || field === 'streak' ? 'numeric' : undefined}
              autoComplete="off"
              {...register(field)}
            />
          )}
        </Field>
      ))}
      {save.error && <p role="alert" className="border-l-4 border-danger bg-white p-3">{save.error.message}</p>}
      {save.isSuccess && <p role="status" className="border-l-4 border-leaf-deep bg-white p-3">{KIND_LABEL[kind]} {create ? 'created' : 'updated'}: {save.data.name}</p>}
      <button type="submit" className="btn w-fit" disabled={save.isPending}>{save.isPending ? 'Saving…' : create ? `Create ${what}` : 'Save changes'}</button>
    </form>
  )
}
