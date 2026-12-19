import AxeBuilder from '@axe-core/playwright'
import { expect, test as base, type Page } from '@playwright/test'

const ME = 't@x.in'
const jwt = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`
type Status = 'pending' | 'approved' | 'rejected'
type Activity = { slug: string; title: string; type: string; description: string; content: string; quiz: null | { duration?: number; questions: Record<string, string>[] }; evidences: { evidence: string }[] }
type Work = { submission_id: number; slug: string; student_name: string; scholar_no: string; evidence: string | string[]; correct: number | null; status: Status; feedback: string | null; points_awarded: number; submitted_at: string | null }

class Backend {
  role = 'admin'
  sent: { method: string; path: string; body: Record<string, unknown> }[] = []
  logouts = 0
  fault: 'none' | 'lose-reply' | 'drop' = 'none'
  accounts = [{ email: 'taken@x.in', name: 'Anita Sharma', scholar_no: 'S1', ecopoints: 80, streak: 2 }, ...Array.from({ length: 24 }, (_, i) => ({ email: `p${i}@x.in`, name: `Pupil ${i}`, scholar_no: `S${i + 2}`, ecopoints: 0, streak: 0 }))]
  activities: Activity[] = [
    { slug: 'empty', title: 'Unused lesson', type: 'Learning', description: 'About it', content: 'Text', quiz: { questions: [{ title: 'Q?', A: 'a', B: 'b', C: 'c', D: 'd', ans: 'A' }] }, evidences: [] },
    { slug: 'lunch', title: 'Clean lunch', type: 'Challange', description: 'About it', content: 'Text', quiz: null, evidences: [{ evidence: 'A photo' }] },
    { slug: 'water', title: 'Water lesson', type: 'Learning', description: 'About it', content: 'Text', evidences: [], quiz: { duration: 5, questions: [{ title: 'First?', A: 'a', B: 'b', C: 'c', D: 'd', ans: 'B' }, { title: 'Second?', A: 'a', B: 'b', C: 'c', D: 'd', ans: 'C' }] } },
  ]
  work: Work[] = [
    this.entry(1, 'lunch', 'Asha Rao', 'https://photos.com/a', 'pending'),
    this.entry(2, 'lunch', 'Ravi Kumar', 'javascript:alert(1)', 'pending'),
    this.entry(3, 'water', 'Asha Rao', ['B', 'C'], 'approved', 2),
    this.entry(4, 'water', 'Ravi Kumar', ['B', 'A'], 'approved', 1),
  ]

  entry(submission_id: number, slug: string, student_name: string, evidence: string | string[], status: Status, correct: number | null = null): Work {
    return { submission_id, slug, student_name, scholar_no: `S${submission_id}`, evidence, correct, status, feedback: null, points_awarded: 0, submitted_at: '2026-12-18T10:00:00Z' }
  }
  full(activity: Activity) {
    return { ...activity, activity_id: 1, submissions: this.work.filter((w) => w.slug === activity.slug).length }
  }

  async attach(page: Page) {
    await page.route('**/api/**', (route) => {
      const request = route.request()
      const url = new URL(request.url())
      const path = url.pathname.slice(4)
      const method = request.method()
      const json = (body: unknown, status = 200) => route.fulfill({ status, json: body })
      if (path === '/health') return json({ status: 'UP' })
      if (path === '/logout') { this.logouts++; return json({ message: 'Logged out' }) }
      if (/\/(login|refresh)$/.test(path)) return json({ access_token: jwt(path.startsWith('/admin') ? { email: 'a@x.in', role: this.role } : { email: ME }) })
      if (path === '/activity') return json({ hasmore: false, cursor: null, activities: this.activities.map((a, i) => ({ ...a, activity_id: i })) })
      if (path === '/teacher/activities') {
        return json({ activities: this.activities.map((a, i) => ({ ...this.full(a), activity_id: i, pending: this.work.filter((w) => w.slug === a.slug && w.status === 'pending').length })) })
      }
      const list = /^\/admin\/(student|teacher|admin)s$/.exec(path)
      if (list) {
        const q = url.searchParams.get('q') ?? ''
        const page = Number(url.searchParams.get('page'))
        const found = this.accounts.filter((a) => `${a.name} ${a.email} ${a.scholar_no}`.toLowerCase().includes(q.toLowerCase()))
        return json({ items: found.slice(page * 20, page * 20 + 20), total: found.length, hasmore: found.length > (page + 1) * 20 })
      }
      const one = this.activities.find((a) => path === `/teacher/activity/${a.slug}`)
      if (method === 'GET') {
        return one ? json({ activity: this.full(one), submissions: this.work.filter((w) => w.slug === one.slug) }) : json({ error: 'Activity not found.' }, 404)
      }

      const body = request.postDataJSON()
      this.sent.push({ method, path, body })
      if (this.fault === 'drop') return route.abort()
      if (one && method === 'PUT') { Object.assign(one, body); return json(this.full(one)) }
      if (one && method === 'DELETE') { this.activities = this.activities.filter((a) => a !== one); return json({ message: 'ok' }) }
      if (path.startsWith('/teacher/submission/')) {
        const work = this.work.find((w) => w.submission_id === Number(path.split('/').at(-1)))!
        if (work.status !== 'pending') return json({ error: 'This submission has already been reviewed.' }, 409)
        Object.assign(work, { status: body.status, feedback: body.feedback ?? null, points_awarded: body.status === 'approved' ? 50 : 0 })
        return json(work)
      }
      if (path === '/teacher/activity') {
        if (this.activities.some((a) => a.slug === body.slug)) return json({ error: 'Activity with this slug already exists.' }, 409)
        this.activities.unshift({ ...body, quiz: body.quiz ?? null })
        return this.fault === 'lose-reply' ? route.abort() : json(this.full(this.activities[0]!), 201)
      }
      const account = this.accounts.find((a) => a.email === body.email)
      if (method === 'POST' && account) return json({ error: 'Student account with this email already exists.' }, 409)
      if (method === 'PUT' && !account) return json({ error: 'Student account not found.' }, 404)
      if (!account) this.accounts.push({ scholar_no: '', ecopoints: 0, streak: 0, ...body })
      else Object.assign(account, body)
      return json({ message: 'ok', email: body.email, name: body.name ?? account?.name }, account ? 200 : 201)
    })
  }
}

const test = base.extend<{ backend: Backend }>({
  backend: [async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const backend = new Backend()
    await backend.attach(page)
    await use(backend)
    expect(errors).toEqual([])
  }, { auto: true }],
})

async function logIn(page: Page, role: 'Teacher' | 'Admin') {
  await page.goto('/login')
  await page.getByText(role, { exact: true }).click()
  await page.getByLabel('Email').fill('x@x.in')
  await page.getByLabel('Password').fill('x')
  await page.getByRole('main').getByRole('button', { name: 'Log in' }).click()
  await expect(page).toHaveURL(role === 'Teacher' ? /\/teacher$/ : /\/admin$/)
}
async function writeLesson(page: Page, title: string) {
  await page.getByLabel('Title').fill(title)
  await page.getByLabel('Short summary').fill('Why every drop counts')
  await page.getByLabel('Lesson text').fill('Read this.\n\nThen take the quiz.')
  await writeQuestion(page, 0, 'C')
}
async function writeQuestion(page: Page, i: number, right: string) {
  const box = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: `Question ${i + 1}` }) })
  await box.getByLabel('Question', { exact: true }).fill(`What is ${i}?`)
  for (const letter of ['A', 'B', 'C', 'D']) await box.getByLabel(`Answer ${letter}`).fill(`${letter} answer`)
  await box.getByLabel(`${right} is right`).check()
}

test('work waiting for review comes first', async ({ page }) => {
  await logIn(page, 'Teacher')
  const rows = page.getByRole('main').getByRole('listitem')
  await expect(page.getByText('2 submissions are waiting for you.')).toBeVisible()
  await expect(rows).toHaveCount(3)
  await expect(rows.first()).toContainText('Clean lunch')
  await expect(rows.first()).toContainText('2 to review')
})

test('quiz submissions show scores and the hard question', async ({ page }) => {
  await logIn(page, 'Teacher')
  await page.getByRole('link', { name: /Water lesson/ }).click()
  await expect(page.getByText('100% right')).toBeVisible()
  await expect(page.getByText('50% right')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Ravi Kumar' })).toContainText('1 of 2 right.')
  await expect(page.getByRole('button', { name: /Approve/ })).toHaveCount(0)
})

test('a teacher approves one challenge and sends another back', async ({ page, backend }) => {
  await logIn(page, 'Teacher')
  await page.getByRole('link', { name: /Clean lunch/ }).click()
  await expect(page.getByRole('link', { name: 'https://photos.com/a' })).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(page.getByRole('link', { name: /javascript/ })).toHaveCount(0)

  await page.getByRole('button', { name: "Approve Asha Rao's work" }).click()
  await expect(page.getByText('Approved. Asha Rao gets 50 points.')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Asha Rao' })).toContainText('Approved, 50 points')

  await page.getByRole('button', { name: "Send back Ravi Kumar's work" }).click()
  const feedback = page.getByLabel('What should Ravi Kumar change?')
  await expect(feedback).toBeFocused()
  await page.getByRole('button', { name: 'Send back', exact: true }).click()
  await expect(page.getByText('Write what to change first.')).toBeVisible()
  await feedback.fill('Please send a real link.')
  await page.getByRole('button', { name: 'Send back', exact: true }).click()
  await expect(page.getByText('You wrote: Please send a real link.')).toBeVisible()
  expect(backend.sent).toEqual([
    { method: 'PATCH', path: '/teacher/submission/1', body: { status: 'approved' } },
    { method: 'PATCH', path: '/teacher/submission/2', body: { status: 'rejected', feedback: 'Please send a real link.' } },
  ])
})

test('work already reviewed in another tab shows the real decision', async ({ page, backend }) => {
  await logIn(page, 'Teacher')
  await page.getByRole('link', { name: /Clean lunch/ }).click()
  await page.getByRole('button', { name: "Approve Asha Rao's work" }).waitFor()
  Object.assign(backend.work[0]!, { status: 'rejected', feedback: 'From the other tab' })
  await page.getByRole('button', { name: "Approve Asha Rao's work" }).click()
  await expect(page.getByText('You wrote: From the other tab')).toBeVisible()
})

test("another teacher's activity is not shown", async ({ page }) => {
  await logIn(page, 'Teacher')
  await page.goto('/teacher/activities/someone-elses')
  await expect(page.getByRole('heading', { name: 'This is not one of your activities' })).toBeVisible()
})

test('an answered quiz keeps its questions, but the text can change', async ({ page, backend }) => {
  await logIn(page, 'Teacher')
  await page.goto('/teacher/activities/water')
  await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Edit' }).click()
  await expect(page.getByText('Students have already answered these questions')).toBeVisible()
  await expect(page.getByLabel('Question', { exact: true }).first()).toBeDisabled()
  await expect(page.getByLabel('Link name')).toHaveCount(0)
  await page.getByLabel('Title').fill('Water at home')
  await page.getByRole('button', { name: 'Preview' }).click()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Your changes are saved.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Water at home' })).toBeVisible()
  expect(backend.sent[0]).toEqual({ method: 'PUT', path: '/teacher/activity/water', body: { title: 'Water at home', description: 'About it', content: 'Text', evidences: [] } })
})

test('an unused activity can be edited fully, then deleted after confirming', async ({ page, backend }) => {
  await logIn(page, 'Teacher')
  await page.goto('/teacher/activities/empty/edit')
  await page.getByLabel('B is right').check()
  await page.getByRole('button', { name: 'Preview' }).click()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Your changes are saved.')).toBeVisible()
  expect(backend.sent[0]!.body).toMatchObject({ quiz: { questions: [{ ans: 'B' }] } })
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Keep it' }).click()
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Yes, delete it' }).click()
  await expect(page.getByText('“Unused lesson” is deleted.')).toBeVisible()
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(2)
})

test('a lesson is written, previewed and published', async ({ page, backend }) => {
  await logIn(page, 'Teacher')
  await page.getByRole('link', { name: 'Create an activity' }).click()
  await writeLesson(page, "Let's save water")
  await expect(page.getByLabel('Link name')).toHaveValue('lets-save-water')
  await page.getByRole('button', { name: 'Add a question' }).click()
  await expect(page.getByLabel('Question', { exact: true }).nth(1)).toBeFocused()
  await writeQuestion(page, 1, 'A')
  await page.getByLabel(/Minutes it should take/).fill('5')
  await page.getByRole('button', { name: 'Preview' }).click()
  await expect(page.getByRole('heading', { name: 'Ready to publish?' })).toBeFocused()
  await expect(page.getByText('C. C answer (right answer)')).toBeVisible()
  expect(backend.sent).toHaveLength(0)
  await page.getByRole('button', { name: 'Publish' }).click()
  await expect(page.getByText("“Let's save water” is published.")).toBeVisible()
  await expect(page.getByRole('main').getByRole('link', { name: /Let's save water/ })).toBeVisible()
  expect(backend.sent[0]!.body).toMatchObject({ type: 'Learning', slug: 'lets-save-water', quiz: { duration: 5, questions: [{ ans: 'C' }, { ans: 'A' }] } })
  await page.getByRole('link', { name: 'Create an activity' }).click()
  await expect(page.getByLabel('Title')).toHaveValue('')
})

test('a challenge is published with what to submit', async ({ page, backend }) => {
  await logIn(page, 'Teacher')
  await page.goto('/teacher/new')
  await page.getByText('Challenge', { exact: true }).click()
  await page.getByLabel('Title').fill('Clean lunch')
  await page.getByLabel('Short summary').fill('No plastic')
  await page.getByLabel('What students should do').fill('Pack a lunch.')
  await page.getByLabel(/What students should submit/).fill('A photo\nA note')
  await page.getByRole('button', { name: 'Preview' }).click()
  await page.getByRole('button', { name: 'Publish' }).click()
  await expect(page.getByText('“Clean lunch” is published.')).toBeVisible()
  expect(backend.sent[0]!.body).toEqual({
    type: 'Challange', title: 'Clean lunch', description: 'No plastic', content: 'Pack a lunch.', slug: 'clean-lunch',
    evidences: [{ evidence_type: 'doc', evidence: 'A photo' }, { evidence_type: 'doc', evidence: 'A note' }],
  })
})

test('missing parts are explained, and the first one gets focus', async ({ page, backend }) => {
  await logIn(page, 'Teacher')
  await page.goto('/teacher/new')
  await page.getByRole('button', { name: 'Preview' }).click()
  await expect(page.getByText('10 things still need fixing.')).toBeVisible()
  await expect(page.getByText('Choose the right answer.')).toBeVisible()
  await expect(page.getByLabel('Title')).toBeFocused()
  expect(backend.sent).toHaveLength(0)
})

test('a draft survives a reload, and a chosen link name is kept', async ({ page }) => {
  await logIn(page, 'Teacher')
  await page.goto('/teacher/new')
  await writeLesson(page, 'First title')
  await page.getByLabel('Link name').fill('my-link')
  await page.reload()
  await expect(page.getByLabel('Title')).toHaveValue('First title')
  await expect(page.getByLabel('C is right')).toBeChecked()
  await page.getByLabel('Title').fill('Second title')
  await expect(page.getByLabel('Link name')).toHaveValue('my-link')
})

test('a link name in use sends the teacher back to fix it', async ({ page }) => {
  await logIn(page, 'Teacher')
  await page.goto('/teacher/new')
  await writeLesson(page, 'Water')
  await page.getByRole('button', { name: 'Preview' }).click()
  await page.getByRole('button', { name: 'Publish' }).click()
  await expect(page.getByText('Another activity already uses this link name.')).toBeVisible()
  await expect(page.getByLabel('Link name')).toBeFocused()
  await expect(page.getByLabel('Lesson text')).toHaveValue(/Read this/)
})

for (const [fault, outcome] of [['lose-reply', 'is published.'], ['drop', 'did not reach the server']] as const) {
  test(`publishing with a bad connection (${fault}) tells the truth`, async ({ page, backend }) => {
    backend.fault = fault
    await logIn(page, 'Teacher')
    await page.goto('/teacher/new')
    await writeLesson(page, 'Wobbly wifi')
    await page.getByRole('button', { name: 'Preview' }).click()
    await page.getByRole('button', { name: 'Publish' }).click()
    await expect(page.getByText(outcome)).toBeVisible()
    expect(backend.sent).toHaveLength(1)
  })
}

for (const [role, tabs] of [['admin', ['Students', 'Teachers', 'Admins']], ['hr', ['Teachers', 'Admins']], ['student_manager', []]] as const) {
  test(`${role} sees the right account types`, async ({ page, backend }) => {
    backend.role = role
    await logIn(page, 'Admin')
    await expect(page.getByRole('heading', { name: /^Create/ })).toBeVisible()
    expect(await page.getByRole('group', { name: 'Account type' }).getByRole('button').allTextContents()).toEqual([...tabs])
  })
}

test('an admin creates a student, then changes their points', async ({ page, backend }) => {
  await logIn(page, 'Admin')
  await page.getByLabel('Email', { exact: true }).fill('new@x.in')
  await page.getByLabel('Full name').fill('Rahul Verma')
  await page.getByLabel('Scholar number', { exact: true }).fill('0827CS241099')
  await page.getByLabel('Password', { exact: true }).fill('long enough')
  await page.getByRole('button', { name: 'Show password' }).click()
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Create student' }).click()
  await expect(page.getByText('Student created: Rahul Verma, new@x.in')).toBeVisible()
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('')

  await page.getByRole('button', { name: 'Update', exact: true }).click()
  await page.getByLabel('Email', { exact: true }).fill('new@x.in')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Fill in at least one thing to change.')).toBeVisible()
  await page.getByLabel('New eco points').fill('100')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Student updated: Rahul Verma, new@x.in')).toBeVisible()
  expect(backend.sent.at(-1)).toEqual({ method: 'PUT', path: '/admin/create-student', body: { email: 'new@x.in', ecopoints: 100 } })
})

test('an email already in use keeps what was typed', async ({ page }) => {
  await logIn(page, 'Admin')
  await page.getByRole('button', { name: 'Teachers' }).click()
  await page.getByLabel('Email', { exact: true }).fill('taken@x.in')
  await page.getByLabel('Full name').fill('Anita')
  await page.getByLabel('Password', { exact: true }).fill('long enough')
  await page.getByRole('button', { name: 'Create teacher' }).click()
  await expect(page.getByRole('alert')).toContainText('already exists')
  await expect(page.getByLabel('Full name')).toHaveValue('Anita')
})

test('a new admin needs a role', async ({ page, backend }) => {
  await logIn(page, 'Admin')
  await page.getByRole('button', { name: 'Admins' }).click()
  await page.getByLabel('Email', { exact: true }).fill('hr2@x.in')
  await page.getByLabel('Full name').fill('Meera')
  await page.getByLabel('Password', { exact: true }).fill('long enough')
  await page.getByRole('button', { name: 'Create admin' }).click()
  await expect(page.getByText('Choose what they can manage.')).toBeVisible()
  await page.getByLabel('Can manage').selectOption('hr')
  await page.getByRole('button', { name: 'Create admin' }).click()
  await expect(page.getByText('Admin created: Meera, hr2@x.in')).toBeVisible()
  expect(backend.sent.at(-1)!.body).toMatchObject({ role: 'hr' })
})

test('an admin finds an account and updates it from the list', async ({ page, backend }) => {
  await logIn(page, 'Admin')
  await expect(page.getByText('25 students')).toBeVisible()
  await page.getByRole('button', { name: 'Show more' }).click()
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(25)
  await page.getByLabel(/^Search/).fill('anita')
  await expect(page.getByText('1 student found')).toBeVisible()
  await page.getByRole('button', { name: 'Update Anita Sharma' }).click()
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue('taken@x.in')
  await expect(page.getByLabel('New full name')).toBeFocused()
  await page.getByLabel('New full name').fill('Anita S')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('main').getByRole('listitem')).toContainText(['Anita S'])
  expect(backend.sent[0]!.body).toEqual({ email: 'taken@x.in', name: 'Anita S' })
})

test('logging out tells the server', async ({ page, backend }) => {
  await logIn(page, 'Teacher')
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect.poll(() => backend.logouts).toBe(1)
})

test('staff pages need the right account', async ({ page }) => {
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/login$/)
  await logIn(page, 'Teacher')
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: /Help the planet/ })).toBeVisible()
})

for (const width of [360, 1440]) {
  test(`staff screens at ${width}px fit and pass axe`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 700 ? 740 : 900 })
    const look = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0)
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(violations.map((v) => `${name} ${v.id}: ${v.nodes[0]?.html}`)).toEqual([])
      await page.screenshot({ path: `test-results/shots/staff-${width}-${name}.png`, fullPage: true })
    }
    await logIn(page, 'Teacher')
    await page.getByRole('link', { name: /Clean lunch/ }).waitFor()
    await look('activities')
    await page.goto('/teacher/activities/lunch')
    await page.getByRole('button', { name: "Send back Ravi Kumar's work" }).click()
    await look('review')
    await page.goto('/teacher/activities/water/edit')
    await page.getByText('Students have already answered these questions').waitFor()
    await look('edit-locked')
    await page.goto('/teacher/activities/water')
    await page.getByText('50% right').waitFor()
    await look('submissions')
    await page.goto('/teacher/new')
    await page.getByRole('button', { name: 'Preview' }).click()
    await look('new-errors')
    await writeLesson(page, 'Save water')
    await look('new')
    await page.getByRole('button', { name: 'Preview' }).click()
    await look('preview')
    await page.getByRole('button', { name: 'Log out' }).click()
    await logIn(page, 'Admin')
    await page.getByText('25 students').waitFor()
    await page.getByRole('button', { name: 'Create student' }).click()
    await look('admin-errors')
    await page.getByRole('button', { name: 'Update', exact: true }).click()
    await look('admin-update')
  })
}
