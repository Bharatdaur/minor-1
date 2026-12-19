import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { ErrorNotice } from '../../components/ErrorNotice'
import { ActivityEditor } from './ActivityEditor'
import { draftFrom } from './draft'
import { ownDetailQuery } from './queries'

export default function EditActivityPage() {
  const { slug = '' } = useParams()
  // Read fresh before editing, so an older copy cannot overwrite newer text.
  const { data, error, isFetching, refetch } = useQuery({ ...ownDetailQuery(slug), staleTime: 0, refetchOnReconnect: false })
  if (error && !isFetching) return <div className="wrap py-16"><ErrorNotice error={error} onRetry={() => void refetch()} /></div>
  if (!data) return <p role="status" className="wrap py-16">Loading the activity…</p>
  return <ActivityEditor key={slug} start={draftFrom(data.activity)} editing={{ slug, questionsLocked: data.activity.submissions > 0 }} />
}
