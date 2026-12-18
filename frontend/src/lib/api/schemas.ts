import * as z from 'zod/mini'

export const loginSchema = z.object({ access_token: z.string() })

export const profileSchema = z.object({
  email: z.string(),
  name: z.string(),
  scholar_no: z.string(),
  ecopoints: z.number(),
  streak: z.number(),
})

/** `ecopoints` is the new total, not the points earned. */
export const submitSchema = z.object({ ecopoints: z.number(), streak: z.number() })

/** The backend spells this "Challange"; keep it in API code only. */
const activityType = z.enum(['Learning', 'Challange'])
export type ActivityType = z.infer<typeof activityType>

export const activitySummarySchema = z.object({
  activity_id: z.number(),
  slug: z.string(),
  type: activityType,
  author: z.string(),
  title: z.string(),
  description: z.string(),
})
export type ActivitySummary = z.infer<typeof activitySummarySchema>

export const activityPageSchema = z.object({
  hasmore: z.boolean(),
  cursor: z.nullable(z.string()),
  activities: z.array(activitySummarySchema),
})

/**
 * The public endpoint also returns quiz answers and other students' submissions.
 * Keep only what a reader needs so neither reaches the UI or the query cache. `viewer` is the reader's own email.
 */
export const activityDetailSchema = (viewer?: string) => z.pipe(
  z.object({
    ...activitySummarySchema.shape,
    content: z.string(),
    submissions: z.number(),
    quiz: z.nullish(
      z.object({
        title: z.string(),
        duration: z.nullish(z.number()),
        questions: z.array(
          z.object({ title: z.string(), A: z.string(), B: z.string(), C: z.string(), D: z.string() }),
        ),
      }),
    ),
    evidences: z.nullish(
      z.array(z.object({ evidence: z.unknown(), student_email: z.nullish(z.string()) })),
    ),
  }),
  z.transform(({ evidences, ...activity }) => ({
    ...activity,
    submitted: !!viewer && (evidences ?? []).some((e) => e.student_email?.toLowerCase() === viewer.toLowerCase()),
    prompts: (evidences ?? [])
      .filter((e) => !e.student_email && typeof e.evidence === 'string')
      .map((e) => e.evidence as string),
  })),
)
export type ActivityDetail = z.infer<ReturnType<typeof activityDetailSchema>>
