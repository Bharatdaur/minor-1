import { expect, test } from 'vitest'
import { blankDraft, draftFrom, findProblems, slugify, toPayload, type Draft } from './draft'
import { ownDetailSchema, questionResults } from './queries'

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

const detail = {
  activity: {
    slug: 's', type: 'Learning' as const, title: 'T', description: 'D', content: 'C', submissions: 2, evidences: [],
    quiz: { duration: 5, questions: [{ title: 'one', A: '1', B: '2', C: '3', D: '4', ans: 'a' }, { title: 'two', A: '1', B: '2', C: '3', D: '4', ans: 'B' }] },
  },
  submissions: [['A', 'B'], ['A', 'C']].map((evidence, i) => ({
    submission_id: i, student_name: 'S', scholar_no: '1', evidence, correct: 2 - i, status: 'approved' as const, points_awarded: 30,
  })),
}

test('each question counts its right answers', () => {
  expect(questionResults(ownDetailSchema.parse(detail)).map((q) => q.right)).toEqual([2, 1])
})

test('editing starts from what was published and changes nothing by itself', () => {
  const draft = draftFrom(detail.activity)
  expect(findProblems(draft)).toEqual([])
  expect(toPayload(draft)).toMatchObject({ title: 'T', quiz: { duration: 5, questions: [{ title: 'one', ans: 'A' }, { title: 'two', ans: 'B' }] } })
  const challengeDraft = draftFrom({ ...detail.activity, type: 'Challange', quiz: null, evidences: [{ evidence: 'A photo' }, { evidence: 'A note' }] })
  expect(toPayload(challengeDraft)).toMatchObject({ evidences: [{ evidence: 'A photo' }, { evidence: 'A note' }] })
})
