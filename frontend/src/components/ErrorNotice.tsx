import { ApiError } from '../lib/api/client'

export function ErrorNotice({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const asleep = error instanceof ApiError && error.unreachable
  return (
    <div role="alert" className="max-w-xl border-l-4 border-soil bg-white p-6">
      <h2 className="text-xl">{asleep ? 'The server is not answering yet' : 'This could not be loaded'}</h2>
      <p className="mt-2">
        {asleep
          ? 'It goes to sleep when nobody is using EcoQuest and can take a minute or two to start. Try again shortly.'
          : error instanceof Error ? error.message : 'Try again.'}
      </p>
      <button className="btn mt-4" onClick={onRetry}>Try again</button>
    </div>
  )
}
