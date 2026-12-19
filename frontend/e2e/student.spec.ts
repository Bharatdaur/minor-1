import AxeBuilder from '@axe-core/playwright'
import { expect, test as base, type Page } from '@playwright/test'

const ME = 's@x.in'
const jwt = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`

type Work = { submission_id: number; slug: string; title: string; type: string; status: 'pending' | 'approved' | 'rejected'; feedback: string | null; points_awarded: number; evidence: unknown }
/** A stand-in backend with the same rules as StudentService.java. */
class Backend {
  points = 180
  streak = 3
  posts = 0
  /** 'lose-reply' saves the submission but drops the answer; 'drop' never receives it. */
  fault: 'none' | 'lose-reply' | 'drop' = 'none'
  work: Work[] = []
  activities = ['Learning', 'Challange', 'Learning', 'Challange'].map((type, i) => ({
    activity_id: i + 1, slug: `act-${i + 1}`, type, author_name: 'Anita Sharma', title: `${type === 'Learning' ? 'Water lesson' : 'Clean lunch'} ${i + 1}`,
    description: 'Short description', content: 'Full text', submissions: 0,
    quiz: type === 'Learning' ? { title: 'Quiz', duration: 5, questions: ['One?', 'Two?', 'Three?'].map((title) => ({ title, A: 'Apple', B: 'Ball', C: 'Cat', D: 'Dog' })) } : null,
    evidences: type === 'Learning' ? [] : [{ evidence_type: 'doc', evidence: 'Photo of your lunch' }],
  }))

  record(slug: string, status: Work['status'], points_awarded = 0, feedback: string | null = null, evidence: unknown = null) {
    const { title, type } = this.activities.find((activity) => activity.slug === slug)!
    this.work = [{ submission_id: this.work.length + 1, slug, title, type, status, feedback, points_awarded, evidence }, ...this.work.filter((item) => item.slug !== slug)]
  }

  async attach(page: Page) {
    await page.route('**/api/**', async (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname.slice(4)
      const json = (body: unknown, status = 200) => route.fulfill({ status, json: body })
      if (path === '/health') return json({ status: 'UP' })
      if (path === '/logout') return json({ message: 'Logged out' })
      if (path.endsWith('/login') || path.endsWith('/refresh')) {
        return json({ access_token: jwt(path.startsWith('/student') ? { email: ME, scholar_no: 'A1' } : { email: 't@x.in' }) })
      }
      if (path === '/student/profile') return json({ email: ME, name: 'Asha Rao', scholar_no: 'A1', ecopoints: this.points, streak: this.streak })
      if (path === '/student/submissions') return json({ submissions: this.work })
      if (path === '/teacher/activities') return json({ activities: [] })
      if (path === '/leaderboard') {
        const me = { rank: 23, name: 'Asha R.', ecopoints: this.points, is_me: true }
        return json({ entries: [{ rank: 1, name: 'Ravi K.', ecopoints: 640, is_me: false }, { rank: 1, name: 'Meera', ecopoints: 640, is_me: false }], me: path && this.points ? me : null })
      }
      if (path === '/activity') {
        return json({ hasmore: false, cursor: null, activities: this.activities.map(({ content: _c, quiz: _q, evidences: _e, submissions: _s, ...summary }) => summary) })
      }
      const activity = this.activities.find(({ slug }) => path.endsWith(`/${slug}`))
      if (!activity) return json({ error: 'Activity not found.' }, 404)
      if (path.startsWith('/activity/')) return json(activity)

      this.posts++
      if (this.fault === 'drop') return route.abort()
      const { evidence } = request.postDataJSON() as { evidence: string | string[] }
      const earlier = this.work.find((item) => item.slug === activity.slug)
      if (earlier && earlier.status !== 'rejected') return json({ error: 'Activity already submitted by this student.' }, 400)
      const correct = activity.quiz ? (evidence as string[]).filter((a) => a === 'B').length : null
      const points = correct === null ? 0 : correct / 3 >= 0.8 ? 30 : 10
      this.points += points
      if (activity.quiz) this.streak++
      const status = activity.quiz ? 'approved' : 'pending'
      this.record(activity.slug, status, points, null, evidence)
      return this.fault === 'lose-reply' ? route.abort()
        : json({ message: 'ok', status, points_awarded: points, correct, questions: activity.quiz ? 3 : null, ecopoints: this.points, streak: this.streak })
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
  await expect(page.getByText('You got 3 of 3 right.')).toBeVisible()
  expect(backend.work[0]).toMatchObject({ slug: 'act-1', evidence: ['B', 'B', 'B'] })

  await page.getByRole('link', { name: 'See my island' }).click()
  await expect(page.getByText('210', { exact: true })).toBeVisible()
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(3)
  await page.getByRole('link', { name: 'See all activities' }).click()
  await expect(page.getByRole('link', { name: /Water lesson 1/ })).toContainText('Done')
  await page.getByRole('link', { name: /Water lesson 1/ }).click()
  await expect(page.getByText('You have finished this one, for 30 points.')).toBeVisible()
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
  await expect(page.getByRole('heading', { name: 'Sent to your teacher' })).toBeFocused()
  await expect(page.getByText(/^\+/)).toHaveCount(0)
  expect(backend.posts).toBe(1)
  await page.getByRole('link', { name: 'See my island' }).click()
  await expect(page.getByText('Waiting to be checked.')).toBeVisible()
  await page.goto('/activities/act-2')
  await expect(page.getByText('Your teacher is checking this one.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Show what you did' })).toHaveCount(0)
})

test('a challenge sent back shows why, and can be sent again', async ({ page, backend }) => {
  backend.record('act-2', 'rejected', 0, 'Please add a photo.')
  await logIn(page)
  await expect(page.getByText('Please add a photo.')).toBeVisible()
  await page.getByRole('link', { name: 'Try again with Clean lunch 2' }).click()
  await expect(page.getByRole('heading', { name: 'Your teacher asked for a change' })).toBeVisible()
  await page.getByLabel(/Paste a link/).fill('https://photos.com/lunch')
  await page.getByRole('button', { name: 'Check it over' }).click()
  await page.getByRole('button', { name: 'Submit challenge' }).click()
  await expect(page.getByRole('heading', { name: 'Sent to your teacher' })).toBeVisible()
  expect(backend.work[0]).toMatchObject({ slug: 'act-2', status: 'pending' })
})

test('the list shows where each activity stands', async ({ page, backend }) => {
  backend.record('act-1', 'approved', 30)
  backend.record('act-2', 'pending')
  backend.record('act-4', 'rejected', 0, 'More detail')
  await logIn(page)
  await page.goto('/activities')
  await expect(page.getByRole('link', { name: /Water lesson 1/ })).toContainText('Done')
  await expect(page.getByRole('link', { name: /Clean lunch 2/ })).toContainText('With your teacher')
  await expect(page.getByRole('link', { name: /Clean lunch 4/ })).toContainText('Needs a change')
  await expect(page.getByRole('link', { name: /Water lesson 3/ })).toContainText('30')
})

test('the leaderboard shows the top and the student\'s own place', async ({ page }) => {
  await page.goto('/leaderboard')
  await expect(page).toHaveURL(/\/login$/)
  await logIn(page)
  await expect(page.getByRole('heading', { name: 'Leaderboard' })).toBeVisible()
  await page.goto('/dashboard')
  await page.getByRole('link', { name: 'See the leaderboard' }).click()
  await expect(page.getByRole('listitem')).toHaveCount(3)
  await expect(page.getByRole('listitem').last()).toContainText('Asha R. (you)')
  await expect(page.getByRole('listitem').last()).toContainText('23')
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
  backend.record('act-1', 'approved', 10)
  await page.getByRole('button', { name: 'Submit quiz' }).click()
  await expect(page.getByRole('heading', { name: 'You have already taken this quiz' })).toBeVisible()
})

test('finishing everything is celebrated, not left blank', async ({ page, backend }) => {
  for (const activity of backend.activities) backend.record(activity.slug, 'approved', 10)
  await logIn(page)
  await expect(page.getByText('You have done every activity.')).toBeVisible()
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
  test(`student screens at ${width}px fit and pass axe`, async ({ page, backend }) => {
    await page.setViewportSize({ width, height: width < 700 ? 740 : 900 })
    const look = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0)
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(violations.map((v) => `${name} ${v.id}: ${v.nodes[0]?.html}`)).toEqual([])
      await page.screenshot({ path: `test-results/shots/student-${width}-${name}.png`, fullPage: true })
    }
    backend.record('act-4', 'rejected', 0, 'Please add a photo.')
    backend.record('act-3', 'pending')
    await logIn(page)
    await page.getByRole('link', { name: /Water lesson 1/ }).waitFor()
    await page.getByText('Please add a photo.').waitFor()
    await look('dashboard')
    await page.goto('/leaderboard')
    await page.getByText('Asha R. (you)').waitFor()
    await look('leaderboard')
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
