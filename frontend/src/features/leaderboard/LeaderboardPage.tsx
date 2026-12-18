import { useQuery } from '@tanstack/react-query'
import * as z from 'zod/mini'
import { ErrorNotice } from '../../components/ErrorNotice'
import { request } from '../../lib/api/client'
import { useSession } from '../auth/session-hooks'
import { levelFor } from '../progress/levels'

const entrySchema = z.object({ rank: z.number(), name: z.string(), ecopoints: z.number(), is_me: z.boolean() })
const boardSchema = z.object({ entries: z.array(entrySchema), me: z.nullable(entrySchema) })
type Entry = z.infer<typeof entrySchema>

export default function LeaderboardPage() {
  const { session } = useSession()
  const { data, error, refetch } = useQuery({
    queryKey: ['leaderboard', session?.email],
    queryFn: ({ signal }) => request('/leaderboard', boardSchema, { auth: true, signal }),
    staleTime: 0,
  })
  const top = data?.entries[0]?.ecopoints ?? 1
  const meBelow = data?.me && !data.entries.some((entry) => entry.is_me) ? data.me : null

  return (
    <div className="wrap max-w-4xl! py-10 lg:py-16">
      <h1 className="text-[clamp(2.5rem,6vw,4rem)]">Leaderboard</h1>
      <p className="mt-3 max-w-xl text-lg text-ink-soft">The 20 students with the most Eco Points. Last names are shortened for privacy.</p>
      <div className="mt-8">
        {error && !data ? <ErrorNotice error={error} onRetry={() => void refetch()} />
          : !data ? <div role="status"><span className="sr-only">Loading the leaderboard…</span>{[0, 1, 2].map((i) => <div key={i} className="skeleton mb-3 h-16" />)}</div>
          : data.entries.length === 0 ? <p className="text-lg">Nobody has Eco Points yet. The first lesson or challenge puts someone here.</p>
          : (
            <ol className="grid gap-2">
              {data.entries.map((entry, i) => <Row key={i} entry={entry} top={top} />)}
            </ol>
          )}
        {meBelow && (
          <div className="mt-8">
            <h2 className="mb-3 text-2xl">Your place</h2>
            <ol><Row entry={meBelow} top={top} /></ol>
          </div>
        )}
      </div>
    </div>
  )
}

function Row({ entry, top }: { entry: Entry; top: number }) {
  return (
    <li className={`grid grid-cols-[2.5rem_1fr_auto] items-center gap-x-4 rounded-xl px-4 py-3 ${entry.is_me ? 'bg-ink text-white' : 'bg-white'}`}>
      <span className="font-display text-2xl font-bold tabular-nums">{entry.rank}</span>
      <span className="min-w-0">
        <span className="font-semibold break-words">{entry.name}{entry.is_me && ' (you)'}</span>{' '}
        <span className={entry.is_me ? '' : 'text-ink-soft'}>{levelFor(entry.ecopoints).name}</span>
        <span aria-hidden="true" className={`mt-1 block h-2 rounded-full ${entry.is_me ? 'bg-white/20' : 'bg-line'}`}>
          <span className={`block h-full rounded-full ${entry.is_me ? 'bg-marigold' : 'bg-leaf-deep'}`} style={{ width: `${Math.max(2, (entry.ecopoints / top) * 100)}%` }} />
        </span>
      </span>
      <span className="font-display text-xl font-bold tabular-nums">{entry.ecopoints}<span className="sr-only"> points</span></span>
    </li>
  )
}
