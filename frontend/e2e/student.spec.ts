import AxeBuilder from '@axe-core/playwright'
import { expect, test as base, type Page } from '@playwright/test'

const ME = 's@x.in'
const jwt = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`

type Entry = { evidence_type: string; evidence: unknown; student_email?: string }
/** A stand-in backend with the same scoring and one-submission rule as StudentService.java. */
class Backend {
  points = 180
  streak = 3
  posts = 0
  /** 'lose-reply' saves the submission but drops the answer; 'drop' never receives it. */
  fault: 'none' | 'lose-reply' | 'drop' = 'none'
  activities = ['Learning', 'Challange', 'Learning', 'Challange'].map((type, i) => ({
    activity_id: i + 1, slug: `act-${i + 1}`, type, author: 'other@x.in', title: `${type === 'Learning' ? 'Water lesson' : 'Clean lunch'} ${i + 1}`,
    description: 'Short description', content: 'Full text', submissions: 0,
    quiz: type === 'Learning' ? { title: 'Quiz', duration: 5, questions: ['One?', 'Two?', 'Three?'].map((title) => ({ title, A: 'Apple', B: 'Ball', C: 'Cat', D: 'Dog', ans: 'B' })) } : null,
    evidences: (type === 'Learning' ? [] : [{ evidence_type: 'doc', evidence: 'Photo of your lunch' }]) as Entry[],
  }))

  async attach(page: Page) {
    await page.route('**/api/**', async (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname.slice(4)
      const json = (body: unknown, status = 200) => route.fulfill({ status, json: body })
      if (path === '/health') return json({ status: 'UP' })
      if (path.endsWith('/login') || path.endsWith('/refresh')) {
        return json({ access_token: jwt(path.startsWith('/student') ? { email: ME, scholar_no: 'A1' } : { email: 't@x.in' }) })
      }
      if (path === '/student/profile') return json({ email: ME, name: 'Asha Rao', scholar_no: 'A1', ecopoints: this.points, streak: this.streak })
      if (path === '/activity') {
        return json({ hasmore: false, cursor: null, activities: this.activities.map(({ content: _c, quiz: _q, evidences: _e, submissions: _s, ...summary }) => summary) })
      }
      const activity = this.activities.find(({ slug }) => path.endsWith(`/${slug}`))
      if (!activity) return json({ error: 'Activity not found.' }, 404)
      if (path.startsWith('/activity/')) return json(activity)

      this.posts++
      if (this.fault === 'drop') return route.abort()
      const entry = request.postDataJSON() as Entry
      if (activity.evidences.some((e) => e.student_email === ME)) return json({ error: 'Activity already submitted by this student.' }, 400)
      const right = activity.quiz ? (entry.evidence as string[]).filter((a) => a === 'B').length / activity.quiz.questions.length : 0
      this.points += activity.quiz ? (right >= 0.8 ? 30 : 10) : 50
      this.streak++
      activity.evidences.push({ ...entry, student_email: ME })
      return this.fault === 'lose-reply' ? route.abort() : json({ message: 'ok', ecopoints: this.points, streak: this.streak })
    })
  }
}

const test = base.extend<{ backend: Backend }>({
  backend: [async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const backend = new Backend()
    await backend.attach(page)
    await use(backend)
    expect(errors).toEqual([])
  }, { auto: true }],
})

async function logIn(page: Page, role = 'Student') {
  await page.goto('/login')
  await page.getByText(role, { exact: true }).click()
  await page.getByLabel('Email').fill(ME)
  await page.getByLabel('Password').fill('x')
  await page.getByRole('main').getByRole('button', { name: 'Log in' }).click()
  await page.getByRole('button', { name: 'Log out' }).waitFor()
}
async function answer(page: Page, options: string[]) {
  for (const [i, option] of options.entries()) {
    await page.getByRole('radio', { name: option }).check({ force: true })
    await page.getByRole('button', { name: i === options.length - 1 ? 'Check answers' : 'Next' }).click()
  }
}

test('a student lands on their island and sees what to do next', async ({ page }) => {
  await logIn(page)
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole('heading', { name: "Asha Rao's island" })).toBeVisible()
  await expect(page.getByText('20 more points to reach Green Explorer.')).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '90')
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(4)
})

test('a full lesson: read, answer, check, submit, level up, marked done', async ({ page, backend }) => {
  await logIn(page)
  await page.getByRole('link', { name: /Water lesson 1/ }).click()
  await page.getByRole('link', { name: 'Start the quiz' }).click()
  await answer(page, ['Ball', 'Ball', 'Ball'])
  await page.getByRole('button', { name: 'Submit quiz' }).click()
  await expect(page.getByRole('heading', { name: 'You are now a Green Explorer' })).toBeFocused()
  await expect(page.getByText('+30 points')).toBeVisible()
  await expect(page.getByText('You have 210 Eco Points and an activity streak of 4.')).toBeVisible()
  expect(backend.activities[0]!.evidences[0]).toMatchObject({ evidence_type: 'quiz', evidence: ['B', 'B', 'B'] })

  await page.getByRole('link', { name: 'See my island' }).click()
  await expect(page.getByText('210', { exact: true })).toBeVisible()
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(3)
  await page.getByRole('link', { name: 'See all activities' }).click()
  await expect(page.getByRole('link', { name: /Water lesson 1/ })).toContainText('Done')
  await page.getByRole('link', { name: /Water lesson 1/ }).click()
  await expect(page.getByText('You have finished this one.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Start the quiz' })).toHaveCount(0)
  await page.goto('/activities/act-1/quiz')
  await expect(page.getByRole('heading', { name: 'You have already taken this quiz' })).toBeVisible()
})

test('a low score earns the base points', async ({ page }) => {
  await logIn(page)
  await page.goto('/activities/act-1/quiz')
  await answer(page, ['Ball', 'Apple', 'Cat'])
  await page.getByRole('button', { name: 'Submit quiz' }).click()
  await expect(page.getByText('+10 points')).toBeVisible()
  await expect(page.getByText('Scoring 80% or more earns 30.')).toBeVisible()
})

test('missing answers block submitting, and answers survive a reload', async ({ page }) => {
  await logIn(page)
  await page.goto('/activities/act-1/quiz')
  await page.getByRole('radio', { name: 'Dog' }).check({ force: true })
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Check answers' }).click()
  await expect(page.getByText('2 questions still need answers.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Submit quiz' })).toBeDisabled()
  await page.reload()
  await expect(page.getByRole('radio', { name: 'Dog' })).toBeChecked()
})

test('the quiz works with only a keyboard', async ({ page }) => {
  await logIn(page)
  await page.goto('/activities/act-1/quiz')
  for (let i = 0; i < 3; i++) {
    await page.getByRole('radio', { name: 'Apple' }).focus()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('radio', { name: 'Ball' })).toBeChecked()
    await page.getByRole('button', { name: i < 2 ? 'Next' : 'Check answers' }).press('Enter')
  }
  await page.getByRole('button', { name: 'Submit quiz' }).press('Enter')
  await expect(page.getByText('+30 points')).toBeVisible()
})

test('a challenge is checked over before it is sent', async ({ page, backend }) => {
  await logIn(page)
  await page.getByRole('link', { name: /Clean lunch 2/ }).click()
  const proof = page.getByLabel('Paste a link to a photo, or describe what you did')
  await page.getByRole('button', { name: 'Check it over' }).click()
  await expect(page.getByText('Add a link or describe what you did.')).toBeVisible()
  await proof.fill('www.photos.com/lunch')
  await page.getByRole('button', { name: 'Check it over' }).click()
  await expect(page.getByText('That link is incomplete.')).toBeVisible()
  await proof.fill('<b>Steel tiffin</b>, no plastic')
  await page.getByRole('button', { name: 'Check it over' }).click()
  await expect(page.getByRole('heading', { name: 'Is this right?' })).toBeFocused()
  await page.getByRole('button', { name: 'Edit' }).click()
  await proof.fill('https://photos.com/lunch')
  await page.getByRole('button', { name: 'Check it over' }).click()
  await expect(page.getByRole('link', { name: 'https://photos.com/lunch' })).toHaveAttribute('rel', 'noopener noreferrer')
  expect(backend.posts).toBe(0)
  await page.getByRole('button', { name: 'Submit challenge' }).click()
  await expect(page.getByText('+50 points')).toBeVisible()
  expect(backend.posts).toBe(1)
})

test('when the reply is lost, the student still gets their result', async ({ page, backend }) => {
  backend.fault = 'lose-reply'
  await logIn(page)
  await page.goto('/activities/act-1/quiz')
  await answer(page, ['Ball', 'Ball', 'Ball'])
  await page.getByRole('button', { name: 'Submit quiz' }).click()
  await expect(page.getByText('+30 points')).toBeVisible()
  expect(backend.posts).toBe(1)
})

test('when it never arrives, the answers are kept and trying again works', async ({ page, backend }) => {
  backend.fault = 'drop'
  await logIn(page)
  await page.goto('/activities/act-1/quiz')
  await answer(page, ['Ball', 'Ball', 'Ball'])
  await page.getByRole('button', { name: 'Submit quiz' }).click()
  await expect(page.getByRole('alert')).toContainText('did not reach the server')
  backend.fault = 'none'
  await page.getByRole('button', { name: 'Submit quiz' }).click()
  await expect(page.getByText('+30 points')).toBeVisible()
})

test('submitting from a second tab is explained', async ({ page, backend }) => {
  await logIn(page)
  await page.goto('/activities/act-1/quiz')
  await answer(page, ['Ball', 'Ball', 'Ball'])
  backend.activities[0]!.evidences.push({ evidence_type: 'quiz', evidence: ['A'], student_email: ME })
  await page.getByRole('button', { name: 'Submit quiz' }).click()
  await expect(page.getByRole('heading', { name: 'You have already taken this quiz' })).toBeVisible()
})

test('finishing everything is celebrated, not left blank', async ({ page, backend }) => {
  for (const activity of backend.activities) activity.evidences.push({ evidence_type: 'x', evidence: 'x', student_email: ME })
  await logIn(page)
  await expect(page.getByText('You have finished every activity.')).toBeVisible()
})

test('student pages need a student', async ({ page }) => {
  await page.goto('/activities/act-1/quiz')
  await expect(page).toHaveURL(/\/login$/)
  await logIn(page, 'Teacher')
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: /Help the planet/ })).toBeVisible()
  await page.goto('/activities/act-1')
  await expect(page.getByText('Log in with a student account to take part.')).toBeVisible()
})

test('after logging in, a visitor returns to the quiz they opened', async ({ page }) => {
  await page.goto('/activities/act-1/quiz')
  await page.getByLabel('Email').fill(ME)
  await page.getByLabel('Password').fill('x')
  await page.getByRole('main').getByRole('button', { name: 'Log in' }).click()
  await expect(page).toHaveURL(/\/act-1\/quiz$/)
})

for (const width of [360, 1440]) {
  test(`student screens at ${width}px fit and pass axe`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 700 ? 740 : 900 })
    const look = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0)
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(violations.map((v) => `${name} ${v.id}: ${v.nodes[0]?.html}`)).toEqual([])
      await page.screenshot({ path: `test-results/shots/student-${width}-${name}.png`, fullPage: true })
    }
    await logIn(page)
    await page.getByRole('link', { name: /Water lesson 1/ }).waitFor()
    await look('dashboard')
    await page.goto('/activities/act-2')
    await page.getByRole('heading', { name: 'Show what you did' }).waitFor()
    await look('challenge')
    await page.goto('/activities/act-1/quiz')
    await page.getByRole('radio', { name: 'Ball' }).check({ force: true })
    await look('quiz')
    await page.getByRole('button', { name: 'Next' }).click()
    await answer(page, ['Ball', 'Ball'])
    await look('check')
    await page.getByRole('button', { name: 'Submit quiz' }).click()
    await page.getByText('+30 points').waitFor()
    await look('reward')
  })
}
