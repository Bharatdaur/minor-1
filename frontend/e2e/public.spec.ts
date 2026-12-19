import AxeBuilder from '@axe-core/playwright'
import { expect, test as base, type Page } from '@playwright/test'

const jwt = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`
const TOKENS = {
  student: jwt({ email: 's@x.in', scholar_no: 'A1' }),
  teacher: jwt({ email: 't@x.in' }),
  admin: jwt({ email: 'a@x.in', role: 'hr' }),
}
const activities = Array.from({ length: 12 }, (_, i) => ({
  activity_id: i + 1,
  slug: `act-${i + 1}`,
  type: i % 2 ? 'Challange' : 'Learning',
  author_name: 'Anita Sharma',
  title: i % 2 ? `Plastic-free lunch ${i + 1}` : `Water lesson ${i + 1}`,
  description: 'A short description',
}))

const test = base.extend<{ api: void }>({
  api: [async ({ page }, use) => {
    const pageErrors: string[] = []
    page.on('pageerror', (e) => pageErrors.push(e.message))
    await page.route('**/api/**', (route) => {
      const url = new URL(route.request().url())
      const path = url.pathname.slice(4)
      const json = (body: unknown, status = 200) => route.fulfill({ status, json: body })
      if (path === '/health') return json({ status: 'UP' })
      if (path === '/logout') return json({ message: 'Logged out' })
      if (path === '/student/submissions') return json({ submissions: [] })
      if (path === '/teacher/activities') return json({ activities: [] })
      if (path.startsWith('/admin/') && route.request().method() === 'GET' && !path.endsWith('/refresh')) return json({ items: [], total: 0, hasmore: false })
      if (path === '/student/profile') return json({ email: 's@x.in', name: 'Asha', scholar_no: 'A1', ecopoints: 0, streak: 0 })
      if (path === '/activity') {
        return url.searchParams.get('cursor')
          ? json({ hasmore: false, cursor: null, activities: activities.slice(10) })
          : json({ hasmore: true, cursor: '10', activities: activities.slice(0, 10) })
      }
      if (path === '/activity/act-1') {
        return json({
          ...activities[0],
          content: 'Lesson text',
          submissions: 1,
          quiz: { title: 'Q', duration: 15, questions: [{ title: 'q', A: '1', B: '2', C: '3', D: '4' }] },
          evidences: [],
        })
      }
      if (path.startsWith('/activity/')) return json({ error: 'Activity not found.' }, 404)
      const role = path.split('/')[1] as keyof typeof TOKENS
      if (path.endsWith('/login')) {
        return route.request().postDataJSON().password === 'right'
          ? json({ access_token: TOKENS[role] })
          : json({ error: 'Invalid email or password.' }, 401)
      }
      if (path.endsWith('/refresh')) return json({ access_token: TOKENS[role] })
      return route.abort()
    })
    await use()
    expect(pageErrors).toEqual([])
  }, { auto: true }],
})

async function logIn(page: Page, role: string, password = 'right') {
  await page.goto('/login')
  await page.getByText(role, { exact: true }).click()
  await page.getByLabel('Email').fill('a@x.in')
  await page.getByLabel('Password').fill(password)
  await page.getByRole('main').getByRole('button', { name: 'Log in' }).click()
}

for (const role of ['Student', 'Teacher', 'Admin']) {
  test(`${role} logs in, stays in after a reload, and logs out`, async ({ page }) => {
    await logIn(page, role)
    await expect(page).toHaveURL({ Student: /\/dashboard$/, Teacher: /\/teacher$/, Admin: /\/admin$/ }[role]!)
    await page.reload()
    await page.getByRole('button', { name: 'Log out' }).click()
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Log in' })).toBeVisible()
  })
  test(`${role} sees why a login failed`, async ({ page }) => {
    await logIn(page, role, 'wrong')
    await expect(page.getByRole('alert')).toHaveText('Invalid email or password.')
  })
}

test('empty login fields are explained', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('main').getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByText('Enter a valid email address.')).toBeVisible()
  await expect(page.getByText('Enter your password.')).toBeVisible()
})

test('a sleeping backend shows the waking message', async ({ page }) => {
  await page.route('**/api/health', () => {})
  await page.goto('/login')
  await expect(page.getByText('The server is waking up.')).toBeVisible()
})

test('activities can be filtered, extended and opened', async ({ page }) => {
  await page.goto('/activities')
  const rows = page.getByRole('main').getByRole('listitem')
  await expect(rows).toHaveCount(10)
  await page.getByRole('button', { name: 'Show more' }).click()
  await expect(rows).toHaveCount(12)
  await page.getByRole('button', { name: 'Challenges' }).click()
  await expect(rows).toHaveCount(6)
  await page.getByRole('button', { name: 'Lessons' }).click()
  await page.getByRole('link', { name: /Water lesson 1\b/ }).click()
  await expect(page.getByRole('heading', { name: 'Water lesson 1' })).toBeVisible()
  await expect(page.getByText('By Anita Sharma')).toBeVisible()
})

test('an unknown activity is explained', async ({ page }) => {
  await page.goto('/activities/nope')
  await expect(page.getByRole('heading', { name: 'This activity does not exist' })).toBeVisible()
})

for (const width of [360, 768, 1024, 1440]) {
  for (const path of ['/activities', '/activities/act-1', '/login']) {
    test(`${path} at ${width}px fits and passes axe`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.setViewportSize({ width, height: width < 700 ? 740 : 900 })
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      if (path === '/activities') await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(10)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([])
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: `test-results/shots/${path.replace(/\//g, '_')}-${width}.png`, fullPage: true })
    })
  }
}
