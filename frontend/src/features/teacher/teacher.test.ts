import { expect, test } from 'vitest'
import { blankDraft, findProblems, slugify, toPayload, type Draft } from './draft'
import { submissionsSchema } from './queries'

const lesson: Draft = {
  ...blankDraft(), title: ' Saving water ', slug: 'saving-water', description: 'D', content: 'C', duration: '5',
  questions: [{ title: 'Q ', A: '1', B: '2', C: '3', D: '4', ans: 'B' }],
}
const challenge: Draft = { ...lesson, type: 'Challange', prompts: 'A photo\n\n  A short note ' }

test.each([
  ["Let's save Water!", 'lets-save-water'], ['  --Réduce, reuse--  ', 'reduce-reuse'], ['पानी बचाओ', ''], ['a'.repeat(200), 'a'.repeat(80)],
])('%s becomes %s', (title, slug) => expect(slugify(title)).toBe(slug))

test('a complete lesson or challenge has no problems', () => {
  expect(findProblems(lesson)).toEqual([])
  expect(findProblems(challenge)).toEqual([])
})

test('an empty lesson names everything that is missing', () => {
  expect(findProblems(blankDraft()).map((p) => p.path)).toEqual([
    'title', 'slug', 'description', 'content', 'questions.0.title', 'questions.0.A', 'questions.0.B', 'questions.0.C', 'questions.0.D', 'questions.0.ans',
  ])
})

test('a challenge ignores unfinished quiz questions', () => {
  expect(findProblems({ ...challenge, questions: blankDraft().questions, duration: 'x' })).toEqual([])
})

test.each(['Save Water', 'a--b', '-a', 'a/b', 'पानी'])('link name %s is refused', (slug) => {
  expect(findProblems({ ...lesson, slug }).map((p) => p.path)).toEqual(['slug'])
})
test.each(['0', '1.5', '-3', 'ten', '999'])('duration %s is refused', (duration) => {
  expect(findProblems({ ...lesson, duration }).map((p) => p.path)).toEqual(['duration'])
})

test('request bodies match the backend', () => {
  expect(toPayload(lesson)).toEqual({
    type: 'Learning', title: 'Saving water', slug: 'saving-water', description: 'D', content: 'C', evidences: [],
    quiz: { title: 'Saving water', duration: 5, questions: [{ title: 'Q', A: '1', B: '2', C: '3', D: '4', ans: 'B' }] },
  })
  expect(toPayload({ ...lesson, duration: '' })).not.toHaveProperty('quiz.duration')
  expect(toPayload(challenge)).toEqual({
    type: 'Challange', title: 'Saving water', slug: 'saving-water', description: 'D', content: 'C',
    evidences: [{ evidence_type: 'doc', evidence: 'A photo' }, { evidence_type: 'doc', evidence: 'A short note' }],
  })
})

const raw = { activity_id: 1, slug: 's', type: 'Learning', author: 't', title: 'T', description: 'D', submissions: 2 }
test('quiz submissions are scored', () => {
  const result = submissionsSchema.parse({
    ...raw,
    quiz: { questions: [{ title: 'one', ans: 'a' }, { title: 'two', ans: 'B' }] },
    evidences: [{ evidence: ['A', 'B'], student_email: 'x' }, { evidence: ['a', 'C'], student_email: 'y' }],
  })
  expect(result.entries.map((e) => e.correct)).toEqual([2, 1])
  expect(result.questions.map((q) => q.right)).toEqual([2, 1])
})

test('if the backend hides answers, scores are unknown rather than wrong', () => {
  const result = submissionsSchema.parse({ ...raw, quiz: { questions: [{ title: 'one' }] }, evidences: [{ evidence: ['A'], student_email: 'x' }] })
  expect(result.entries[0]!.correct).toBeNull()
  expect(result.questions[0]!.right).toBeNull()
})

test('teacher prompts are not counted as submissions', () => {
  const result = submissionsSchema.parse({ ...raw, type: 'Challange', quiz: null, evidences: [{ evidence: 'A photo' }, { evidence: 'link', student_email: 'x' }] })
  expect(result.entries).toEqual([{ student: 'x', proof: 'link', answers: null, correct: null }])
})
