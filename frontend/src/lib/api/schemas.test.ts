import { expect, test } from 'vitest'
import { activityDetailSchema } from './schemas'

const base = { activity_id: 1, slug: 's', author_name: 'Anita', title: 'T', description: 'D', content: 'C', submissions: 1 }

test('teacher prompts are kept', () => {
  const challenge = activityDetailSchema.parse({ ...base, type: 'Challange', quiz: null, evidences: [{ evidence_type: 'doc', evidence: 'Photo of lunch' }] })
  expect(challenge.prompts).toEqual(['Photo of lunch'])
})

test('quiz answers never reach the page, even if a server sends them', () => {
  const lesson = activityDetailSchema.parse({
    ...base, type: 'Learning', evidences: [],
    quiz: { title: 'Q', duration: 15, questions: [{ title: 'q', A: '1', B: '2', C: '3', D: '4', ans: 'B' }] },
  })
  expect(JSON.stringify(lesson)).not.toContain('ans')
})

test('an unknown activity type is rejected', () => {
  expect(activityDetailSchema.safeParse({ ...base, type: 'Challenge' }).success).toBe(false)
})
