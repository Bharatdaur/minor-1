import { useInfiniteQuery } from '@tanstack/react-query'
import { useDeferredValue, useState } from 'react'
import * as z from 'zod/mini'
import { request } from '../../lib/api/client'
import { KIND_LABEL, ROLE_LABEL, type Kind } from './accounts'

const pageSchema = z.object({
  items: z.array(z.object({
    email: z.string(), name: z.string(),
    scholar_no: z.optional(z.string()), ecopoints: z.optional(z.number()), streak: z.optional(z.number()),
    role: z.optional(z.enum(['admin', 'hr', 'student_manager'])),
  })),
  total: z.number(),
  hasmore: z.boolean(),
})
export type Account = z.infer<typeof pageSchema>['items'][number]

export function AccountList({ kind, onPick }: { kind: Kind; onPick: (account: Account) => void }) {
  const [text, setText] = useState('')
  const query = useDeferredValue(text.trim())
  const { data, error, isPending, isFetching, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['accounts', kind, query],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      // A short pause, so fast typing sends one search instead of one per letter.
      if (query) await new Promise((resolve) => setTimeout(resolve, 250))
      signal.throwIfAborted()
      return request(`/admin/${kind}s?q=${encodeURIComponent(query)}&page=${pageParam}`, pageSchema, { auth: true, signal })
    },
    getNextPageParam: (page, pages) => (page.hasmore ? pages.length : null),
    staleTime: 0,
  })
  const accounts = data?.pages.flatMap((page) => page.items) ?? []
  const total = data?.pages[0]?.total ?? 0
  const what = KIND_LABEL[kind].toLowerCase()

  return (
    <section aria-labelledby="list" className="h-fit min-w-0 rounded-2xl bg-sky p-5 sm:p-6">
      <h2 id="list" className="text-2xl">All {what}s</h2>
      <label htmlFor="search" className="mt-3 block font-semibold">Search by name{kind === 'student' ? ', email or scholar number' : ' or email'}</label>
      <input id="search" type="search" value={text} onChange={(event) => setText(event.target.value)} autoComplete="off" className="field mt-1.5" />
      <p role="status" className="mt-2 min-h-6">
        {isPending || isFetching ? 'Loading…' : error ? '' : `${total} ${total === 1 ? what : `${what}s`}${query ? ' found' : ''}`}
      </p>
      {error && (
        <p role="alert" className="mt-2">{error.message} <button className="font-semibold underline" onClick={() => void refetch()}>Try again</button></p>
      )}
      <ul className="mt-2 border-t border-sky-deep">
        {accounts.map((account) => (
          <li key={account.email} className="flex items-center justify-between gap-4 border-b border-sky-deep py-3">
            <div className="min-w-0">
              <p className="font-semibold break-words">{account.name}</p>
              <p className="break-all">{account.email}</p>
              {account.scholar_no !== undefined && <p>{account.scholar_no}, {account.ecopoints} points</p>}
              {account.role && <p>{ROLE_LABEL[account.role]}</p>}
            </div>
            <button className="min-h-11 shrink-0 px-2 font-semibold underline underline-offset-4" onClick={() => onPick(account)}>
              Update<span className="sr-only"> {account.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {hasNextPage && <button className="btn-quiet mt-4" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>{isFetchingNextPage ? 'Loading…' : 'Show more'}</button>}
    </section>
  )
}
