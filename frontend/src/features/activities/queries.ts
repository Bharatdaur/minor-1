import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { request } from '../../lib/api/client'
import { activityDetailSchema, activityPageSchema, type ActivityType } from '../../lib/api/schemas'

export const TYPE_LABEL: Record<ActivityType, string> = { Learning: 'Lesson', Challange: 'Challenge' }

export const useActivities = () =>
  useInfiniteQuery({
    queryKey: ['activities'],
    initialPageParam: '',
    queryFn: ({ pageParam, signal }) =>
      request(`/activity${pageParam && `?cursor=${encodeURIComponent(pageParam)}`}`, activityPageSchema, { signal }),
    getNextPageParam: (page) => (page.hasmore ? page.cursor : null),
  })

export const useActivity = (slug: string) =>
  useQuery({
    queryKey: ['activity', slug],
    queryFn: ({ signal }) => request(`/activity/${encodeURIComponent(slug)}`, activityDetailSchema, { signal }),
  })
