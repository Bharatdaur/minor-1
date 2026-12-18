import { expect, test } from 'vitest'
import { activityDetailSchema } from './schemas'

const base = { activity_id: 1, slug: 's', author: 't@x.in', title: 'T', description: 'D', content: 'C', submissions: 1 }

test('answers and student submissions are dropped from activity details', () => {
  const lesson = activityDetailSchema().parse({
    ...base,
    type: 'Learning',
    quiz: { title: 'Q', duration: 15, questions: [{ title: 'q', A: '1', B: '2', C: '3', D: '4', ans: 'B' }] },
    evidences: [{ evidence_type: 'quiz', evidence: ['B'], student_email: 'kid@x.in' }],
  })
  expect(JSON.stringify(lesson)).not.toMatch(/ans|kid@x\.in/)
})

test('teacher evidence prompts are kept', () => {
  const challenge = activityDetailSchema().parse({
    ...base,
    type: 'Challange',
    quiz: null,
    evidences: [
      { evidence_type: 'doc', evidence: 'Photo of lunch' },
      { evidence_type: 'doc', evidence: 'https://private', student_email: 'kid@x.in' },
    ],
  })
  expect(challenge.prompts).toEqual(['Photo of lunch'])
})

test('an unknown activity type is rejected', () => {
  expect(activityDetailSchema().safeParse({ ...base, type: 'Challenge' }).success).toBe(false)
})

test('a reader learns only whether they submitted', () => {
  const raw = { ...base, type: 'Challange', quiz: null, evidences: [{ evidence: 'x', student_email: 'kid@x.in' }] }
  expect(activityDetailSchema('Kid@x.in').parse(raw).submitted).toBe(true)
  expect(activityDetailSchema('other@x.in').parse(raw).submitted).toBe(false)
  expect(activityDetailSchema().parse(raw).submitted).toBe(false)
})
