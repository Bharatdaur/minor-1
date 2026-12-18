import AxeBuilder from '@axe-core/playwright'
import { expect, test as base, type Page } from '@playwright/test'

const ME = 't@x.in'
const jwt = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`
type Activity = Record<string, unknown> & { slug: string; author: string; title: string }

class Backend {
  role = 'admin'
  sent: { method: string; path: string; body: Record<string, unknown> }[] = []
  fault: 'none' | 'lose-reply' | 'drop' = 'none'
  emails = new Set(['taken@x.in'])
  activities: Activity[] = Array.from({ length: 13 }, (_, i) => ({
    activity_id: i + 1, slug: `act-${i + 1}`, type: i === 11 ? 'Learning' : 'Challange', author: i >= 11 ? ME : 'other@x.in',
    title: `Activity ${i + 1}`, description: 'About it', content: 'Text', submissions: i >= 11 ? 2 : 0,
    quiz: i === 11 ? { title: 'Q', questions: [{ title: 'First?', A: 'a', B: 'b', C: 'c', D: 'd', ans: 'B' }, { title: 'Second?', A: 'a', B: 'b', C: 'c', D: 'd', ans: 'C' }] } : null,
    evidences: i === 11
      ? [{ evidence_type: 'quiz', evidence: ['B', 'C'], student_email: 'asha@x.in' }, { evidence_type: 'quiz', evidence: ['B', 'A'], student_email: 'ravi@x.in' }]
      : i === 12 ? [{ evidence_type: 'doc', evidence: 'A photo' }, { evidence_type: 'doc', evidence: 'https://photos.com/a', student_email: 'asha@x.in' }, { evidence_type: 'doc', evidence: 'javascript:alert(1)', student_email: 'ravi@x.in' }]
      : [],
  }))

  async attach(page: Page) {
    await page.route('**/api/**', (route) => {
      const request = route.request()
      const url = new URL(request.url())
      const path = url.pathname.slice(4)
      const json = (body: unknown, status = 200) => route.fulfill({ status, json: body })
      if (path === '/health') return json({ status: 'UP' })
      if (/\/(login|refresh)$/.test(path)) return json({ access_token: jwt(path.startsWith('/admin') ? { email: 'a@x.in', role: this.role } : { email: ME }) })
      if (path === '/activity') {
        const from = Number(url.searchParams.get('cursor') ?? 0)
        const rest = this.activities.filter((a) => Number(a.activity_id) > from)
        const page1 = rest.slice(0, 10)
        return json({ hasmore: rest.length > 10, cursor: rest.length > 10 ? String(page1.at(-1)!.activity_id) : null, activities: page1 })
      }
      if (path.startsWith('/activity/')) {
        const found = this.activities.find((a) => a.slug === path.slice(10))
        return found ? json(found) : json({ error: 'Activity not found.' }, 404)
      }
      const body = request.postDataJSON()
      this.sent.push({ method: request.method(), path, body })
      if (this.fault === 'drop') return route.abort()
      if (path === '/teacher/activity') {
        if (this.activities.some((a) => a.slug === body.slug)) return json({ error: 'Activity with this slug already exists.' }, 409)
        const made = { ...body, activity_id: this.activities.length + 1, author: ME, submissions: 0, quiz: body.quiz ?? null }
        this.activities.push(made)
        return this.fault === 'lose-reply' ? route.abort() : json(made, 201)
      }
      const create = request.method() === 'POST'
      if (create && this.emails.has(body.email)) return json({ error: 'Student account with this email already exists.' }, 409)
      if (!create && !this.emails.has(body.email)) return json({ error: 'Student account not found.' }, 404)
      this.emails.add(body.email)
      return json({ message: 'ok', email: body.email, name: body.name ?? 'Existing Name' }, create ? 201 : 200)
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

test('a teacher sees only their own activities, from every page of the list', async ({ page }) => {
  await logIn(page, 'Teacher')
  const rows = page.getByRole('main').getByRole('listitem')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('Activity 13')
  await expect(rows.first()).toContainText('2 submissions')
})

test('quiz submissions show scores and the hard question', async ({ page }) => {
  await logIn(page, 'Teacher')
  await page.getByRole('link', { name: /Activity 12/ }).click()
  await expect(page.getByText('100% right')).toBeVisible()
  await expect(page.getByText('50% right')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'ravi@x.in' })).toContainText('1 of 2 right.')
})

test('challenge proof opens safely', async ({ page }) => {
  await logIn(page, 'Teacher')
  await page.getByRole('link', { name: /Activity 13/ }).click()
  await expect(page.getByRole('link', { name: 'https://photos.com/a' })).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(page.getByText('javascript:alert(1)')).toBeVisible()
  await expect(page.getByRole('link', { name: /javascript/ })).toHaveCount(0)
})

test("another teacher's submissions are not shown", async ({ page }) => {
  await logIn(page, 'Teacher')
  await page.goto('/teacher/activities/act-1')
  await expect(page.getByRole('heading', { name: 'This activity belongs to another teacher' })).toBeVisible()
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
  await expect(page.getByRole('main').getByRole('listitem').first()).toContainText("Let's save water")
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
  await writeLesson(page, 'Act 1')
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
  await page.getByLabel('Email').fill('new@x.in')
  await page.getByLabel('Full name').fill('Rahul Verma')
  await page.getByLabel('Scholar number').fill('0827CS241099')
  await page.getByLabel('Password', { exact: true }).fill('long enough')
  await page.getByRole('button', { name: 'Show password' }).click()
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Create student' }).click()
  await expect(page.getByText('Student created: Rahul Verma, new@x.in')).toBeVisible()
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('')

  await page.getByRole('button', { name: 'Update', exact: true }).click()
  await page.getByLabel('Email').fill('new@x.in')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Fill in at least one thing to change.')).toBeVisible()
  await page.getByLabel('New eco points').fill('100')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Student updated: Existing Name, new@x.in')).toBeVisible()
  expect(backend.sent.at(-1)).toEqual({ method: 'PUT', path: '/admin/create-student', body: { email: 'new@x.in', ecopoints: 100 } })
})

test('an email already in use keeps what was typed', async ({ page }) => {
  await logIn(page, 'Admin')
  await page.getByRole('button', { name: 'Teachers' }).click()
  await page.getByLabel('Email').fill('taken@x.in')
  await page.getByLabel('Full name').fill('Anita')
  await page.getByLabel('Password', { exact: true }).fill('long enough')
  await page.getByRole('button', { name: 'Create teacher' }).click()
  await expect(page.getByRole('alert')).toContainText('already exists')
  await expect(page.getByLabel('Full name')).toHaveValue('Anita')
})

test('a new admin needs a role', async ({ page, backend }) => {
  await logIn(page, 'Admin')
  await page.getByRole('button', { name: 'Admins' }).click()
  await page.getByLabel('Email').fill('hr2@x.in')
  await page.getByLabel('Full name').fill('Meera')
  await page.getByLabel('Password', { exact: true }).fill('long enough')
  await page.getByRole('button', { name: 'Create admin' }).click()
  await expect(page.getByText('Choose what they can manage.')).toBeVisible()
  await page.getByLabel('Can manage').selectOption('hr')
  await page.getByRole('button', { name: 'Create admin' }).click()
  await expect(page.getByText('Admin created: Meera, hr2@x.in')).toBeVisible()
  expect(backend.sent.at(-1)!.body).toMatchObject({ role: 'hr' })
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
    await page.getByRole('link', { name: /Activity 12/ }).waitFor()
    await look('activities')
    await page.getByRole('link', { name: /Activity 12/ }).click()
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
    await page.getByRole('button', { name: 'Create student' }).click()
    await look('admin-errors')
    await page.getByRole('button', { name: 'Update', exact: true }).click()
    await look('admin-update')
  })
}
