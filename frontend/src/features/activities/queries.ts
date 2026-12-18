import { queryOptions, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { request } from '../../lib/api/client'
import { activityDetailSchema, activityPageSchema, type ActivityType } from '../../lib/api/schemas'
import { useSession } from '../auth/session-hooks'

export const TYPE_LABEL: Record<ActivityType, string> = { Learning: 'Lesson', Challange: 'Challenge' }

export const useActivities = () =>
  useInfiniteQuery({
    queryKey: ['activities'],
    initialPageParam: '',
    queryFn: ({ pageParam, signal }) =>
      request(`/activity${pageParam && `?cursor=${encodeURIComponent(pageParam)}`}`, activityPageSchema, { signal }),
    getNextPageParam: (page) => (page.hasmore ? page.cursor : null),
  })

export const activityQuery = (slug: string, viewer?: string) =>
  queryOptions({
    queryKey: ['activity', slug, viewer ?? null],
    queryFn: ({ signal }) => request(`/activity/${encodeURIComponent(slug)}`, activityDetailSchema(viewer), { signal }),
  })

export const useActivity = (slug: string) => useQuery(activityQuery(slug, useSession().session?.email))
