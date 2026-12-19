import * as z from 'zod/mini'

export const loginSchema = z.object({ access_token: z.string() })

export const profileSchema = z.object({
  email: z.string(),
  name: z.string(),
  scholar_no: z.string(),
  ecopoints: z.number(),
  streak: z.number(),
})

/** Quizzes are approved at once; challenges wait for a teacher. */
export const statusSchema = z.enum(['pending', 'approved', 'rejected'])
export type Status = z.infer<typeof statusSchema>

/** `ecopoints` is the new total; `points_awarded` is what this submission earned so far. */
export const submitSchema = z.object({
  status: statusSchema, points_awarded: z.number(), ecopoints: z.number(), streak: z.number(),
  correct: z.nullish(z.number()), questions: z.nullish(z.number()),
})

/** The backend spells this "Challange"; keep it in API code only. */
export const activityTypeSchema = z.enum(['Learning', 'Challange'])
export type ActivityType = z.infer<typeof activityTypeSchema>

export const activitySummarySchema = z.object({
  activity_id: z.number(),
  slug: z.string(),
  type: activityTypeSchema,
  author_name: z.nullish(z.string()),
  title: z.string(),
  description: z.string(),
})
export type ActivitySummary = z.infer<typeof activitySummarySchema>

export const activityPageSchema = z.object({
  hasmore: z.boolean(),
  cursor: z.nullable(z.string()),
  activities: z.array(activitySummarySchema),
})

export const activityDetailSchema = z.pipe(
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
    evidences: z.nullish(z.array(z.object({ evidence: z.unknown() }))),
  }),
  z.transform(({ evidences, ...activity }) => ({
    ...activity,
    /** What the teacher asks students to submit. */
    prompts: (evidences ?? []).flatMap(({ evidence }) => (typeof evidence === 'string' ? [evidence] : [])),
  })),
)
export type ActivityDetail = z.infer<typeof activityDetailSchema>

export const historySchema = z.object({
  submissions: z.array(z.object({
    slug: z.string(),
    title: z.string(),
    type: activityTypeSchema,
    status: statusSchema,
    feedback: z.nullish(z.string()),
    points_awarded: z.number(),
  })),
})
export type HistoryItem = z.infer<typeof historySchema>['submissions'][number]

export const chatSuggestionSchema = z.object({
  slug: z.string(),
  title: z.string(),
  type: activityTypeSchema,
  reason: z.string(),
})
export type ChatSuggestion = z.infer<typeof chatSuggestionSchema>

export const chatResponseSchema = z.object({
  reply: z.string(),
  suggestions: z.array(chatSuggestionSchema),
  mode: z.enum(['gemini', 'curated']),
})
export type ChatResponse = z.infer<typeof chatResponseSchema>
