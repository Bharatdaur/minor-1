import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useForm, type FieldErrors } from 'react-hook-form'
import { Field } from '../../components/Field'
import { useSession } from '../auth/session-hooks'
import { AccountList } from './AccountList'
import { blankAccount, fieldsFor, findAccountProblems, KIND_LABEL, kindsFor, ROLE_LABEL, saveAccount, type AccountForm, type Kind, type Mode } from './accounts'

export default function AdminPage() {
  const { session } = useSession()
  const kinds = kindsFor(session?.role)
  const [chosen, setKind] = useState<Kind | null>(null)
  const [mode, setMode] = useState<Mode>('create')
  const [picked, setPicked] = useState('')
  const editor = useRef<HTMLDivElement>(null)
  const kind = chosen && kinds.includes(chosen) ? chosen : kinds[0]

  if (!kind) return <p className="wrap py-16 text-lg">This admin account has no permissions yet. Ask a full admin to set its role.</p>
  const tab = 'min-h-11 rounded-lg px-4 font-semibold not-aria-pressed:hover:bg-sky aria-pressed:bg-ink aria-pressed:text-white'
  return (
    <div className="wrap grid gap-12 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] lg:gap-16 lg:py-16">
      <div>
        <h1 className="text-[clamp(2.5rem,6vw,4rem)]">Accounts</h1>
        {kinds.length > 1 && (
          <div role="group" aria-label="Account type" className="mt-7 flex flex-wrap gap-2">
            {kinds.map((item) => (
              <button key={item} aria-pressed={item === kind} className={tab} onClick={() => { setKind(item); setPicked('') }}>{KIND_LABEL[item]}s</button>
            ))}
          </div>
        )}
        <div role="group" aria-label="Action" className="mt-3 flex flex-wrap gap-2">
          <button aria-pressed={mode === 'create'} className={tab} onClick={() => { setMode('create'); setPicked('') }}>Create</button>
          <button aria-pressed={mode === 'update'} className={tab} onClick={() => setMode('update')}>Update</button>
        </div>
        <div ref={editor} className="scroll-mt-4">
          <AccountEditor key={`${kind}-${mode}-${picked}`} kind={kind} mode={mode} email={picked} />
        </div>
      </div>
      <AccountList
        key={kind}
        kind={kind}
        onPick={(account) => {
          setMode('update')
          setPicked(account.email)
          editor.current?.scrollIntoView({ block: 'start' })
        }}
      />
    </div>
  )
}

const LABELS: Record<keyof AccountForm, string> = {
  email: 'Email', name: 'Full name', password: 'Password', scholar_no: 'Scholar number', role: 'Can manage', ecopoints: 'Eco Points', streak: 'Activity streak',
}

function AccountEditor({ kind, mode, email }: { kind: Kind; mode: Mode; email: string }) {
  const client = useQueryClient()
  const [visible, setVisible] = useState(false)
  const { register, handleSubmit, reset, setFocus, formState: { errors } } = useForm<AccountForm>({
    defaultValues: { ...blankAccount(), email },
    resolver: (values) => {
      const problems = findAccountProblems(values, kind, mode)
      const list = Object.entries(problems)
      if (!list.length) return { values, errors: {} }
      return { values: {}, errors: Object.fromEntries(list.map(([field, message]) => [field, { type: 'invalid', message }])) as FieldErrors<AccountForm> }
    },
  })
  const save = useMutation({
    mutationFn: (form: AccountForm) => saveAccount(form, kind, mode),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['accounts', kind] })
      reset(blankAccount())
      setVisible(false)
      setFocus('email')
    },
  })
  // Chosen from the list: the email is filled in, so start at the first thing to change.
  useEffect(() => { if (email) setFocus('name') }, [email, setFocus])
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
      {save.isSuccess && <p role="status" className="border-l-4 border-leaf-deep bg-white p-3">{KIND_LABEL[kind]} {create ? 'created' : 'updated'}: {save.data.name}, {save.data.email}</p>}
      <button type="submit" className="btn w-fit" disabled={save.isPending}>{save.isPending ? 'Saving…' : create ? `Create ${what}` : 'Save changes'}</button>
    </form>
  )
}
