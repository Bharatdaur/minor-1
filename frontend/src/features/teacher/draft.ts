import type { ActivityType } from '../../lib/api/schemas'
import type { OwnActivity } from './queries'

export const LETTERS = ['A', 'B', 'C', 'D'] as const
export type Letter = (typeof LETTERS)[number]
export type Question = { title: string; ans: Letter | '' } & Record<Letter, string>
export type Draft = {
  type: ActivityType
  title: string
  description: string
  content: string
  slug: string
  duration: string
  questions: Question[]
  /** One thing to submit per line. */
  prompts: string
}

export const blankQuestion = (): Question => ({ title: '', A: '', B: '', C: '', D: '', ans: '' })
export const blankDraft = (): Draft => ({
  type: 'Learning', title: '', description: '', content: '', slug: '', duration: '', questions: [blankQuestion()], prompts: '',
})

/** An editable copy of a published activity. */
export const draftFrom = (activity: OwnActivity): Draft => ({
  ...blankDraft(),
  type: activity.type,
  title: activity.title,
  description: activity.description,
  content: activity.content,
  slug: activity.slug,
  duration: activity.quiz?.duration ? String(activity.quiz.duration) : '',
  ...(activity.quiz && {
    questions: activity.quiz.questions.map((question) => ({ ...question, ans: question.ans.trim().toUpperCase() as Letter })),
  }),
  prompts: activity.evidences.flatMap(({ evidence }) => (typeof evidence === 'string' ? [evidence] : [])).join('\n'),
})

const MAX_SLUG = 80
/** A link name from a title. Titles with no Latin letters give an empty one, which the teacher then fills in. */
export const slugify = (title: string) =>
  title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, MAX_SLUG).replace(/^-+|-+$/g, '')

export type Problems = { path: string; message: string }[]

/** The same rules as TeacherService.java, plus a safe link name, so mistakes show up before sending. */
export function findProblems(draft: Draft): Problems {
  const problems: Problems = []
  const need = (path: string, value: string, message: string) => { if (!value.trim()) problems.push({ path, message }) }

  need('title', draft.title, 'Add a title.')
  if (draft.title.trim().length > 200) problems.push({ path: 'title', message: 'Keep the title under 200 characters.' })
  if (!draft.slug.trim()) problems.push({ path: 'slug', message: 'Add a link name, such as saving-water.' })
  else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(draft.slug.trim())) problems.push({ path: 'slug', message: 'Use only small letters, numbers and single hyphens.' })
  else if (draft.slug.trim().length > MAX_SLUG) problems.push({ path: 'slug', message: `Keep it under ${MAX_SLUG} characters.` })
  need('description', draft.description, 'Add a short summary.')
  need('content', draft.content, draft.type === 'Learning' ? 'Add the lesson text.' : 'Say what students should do.')

  if (draft.type === 'Learning') {
    const minutes = draft.duration.trim()
    if (minutes && !(/^\d+$/.test(minutes) && Number(minutes) >= 1 && Number(minutes) <= 300)) {
      problems.push({ path: 'duration', message: 'Use a whole number from 1 to 300, or leave it empty.' })
    }
    draft.questions.forEach((question, i) => {
      need(`questions.${i}.title`, question.title, 'Write the question.')
      for (const letter of LETTERS) need(`questions.${i}.${letter}`, question[letter], `Write answer ${letter}.`)
      need(`questions.${i}.ans`, question.ans, 'Choose the right answer.')
    })
  }
  return problems
}

export const promptList = (draft: Draft) => draft.prompts.split('\n').map((line) => line.trim()).filter(Boolean)

/** The request body for POST /teacher/activity. The backend takes the author from the login. */
export function toPayload(draft: Draft) {
  const trim = (value: string) => value.trim()
  const shared = {
    type: draft.type,
    title: trim(draft.title),
    description: trim(draft.description),
    content: trim(draft.content),
    slug: trim(draft.slug),
  }
  if (draft.type === 'Challange') {
    return { ...shared, evidences: promptList(draft).map((evidence) => ({ evidence_type: 'doc', evidence })) }
  }
  return {
    ...shared,
    quiz: {
      title: shared.title,
      ...(draft.duration.trim() && { duration: Number(draft.duration) }),
      questions: draft.questions.map((q) => ({ title: trim(q.title), A: trim(q.A), B: trim(q.B), C: trim(q.C), D: trim(q.D), ans: q.ans })),
    },
    evidences: [],
  }
}
