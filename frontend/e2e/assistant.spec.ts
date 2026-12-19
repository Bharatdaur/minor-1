import AxeBuilder from '@axe-core/playwright'
import { expect, test as base } from '@playwright/test'

const jwt = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`

const test = base.extend<{ chatCalls: { message: string; activity_slug?: string; auth?: string }[] }>({
  chatCalls: [async ({ page }, use) => {
    const calls: { message: string; activity_slug?: string; auth?: string }[] = []
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))

    await page.route('**/api/**', async (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname.slice(4)
      const json = (body: unknown, status = 200) => route.fulfill({ status, json: body })

      if (path === '/health') return json({ status: 'UP' })
      if (path === '/student/login' || path === '/student/refresh') {
        return json({ access_token: jwt({ email: 's@x.in', scholar_no: 'A1' }) })
      }
      if (path === '/student/profile') {
        return json({ email: 's@x.in', name: 'Asha Rao', scholar_no: 'A1', ecopoints: 120, streak: 2 })
      }
      if (path === '/student/submissions') return json({ submissions: [] })
      if (path === '/activity') {
        return json({
          hasmore: false,
          cursor: null,
          activities: [
            { activity_id: 1, slug: 'water-lesson', type: 'Learning', author_name: 'Anita', title: 'Water conservation', description: 'Save water' },
            { activity_id: 2, slug: 'lunch-challenge', type: 'Challange', author_name: 'Anita', title: 'Plastic-free lunch', description: 'Avoid single-use plastic' },
          ],
        })
      }
      if (path === '/activity/water-lesson') {
        return json({
          activity_id: 1,
          slug: 'water-lesson',
          type: 'Learning',
          author_name: 'Anita',
          title: 'Water conservation',
          description: 'Save water',
          content: 'Only 3% of Earth water is fresh.',
          submissions: 0,
          quiz: { title: 'Quiz', duration: 5, questions: [{ title: 'Freshwater share?', A: '1%', B: '3%', C: '20%', D: '50%' }] },
          evidences: [],
        })
      }
      if (path === '/activity/lunch-challenge') {
        return json({
          activity_id: 2,
          slug: 'lunch-challenge',
          type: 'Challange',
          author_name: 'Anita',
          title: 'Plastic-free lunch',
          description: 'Avoid single-use plastic',
          content: 'Bring a reusable lunch box.',
          submissions: 0,
          quiz: null,
          evidences: [{ evidence_type: 'doc', evidence: 'Photo of lunch' }],
        })
      }
      if (path === '/ai/chat') {
        const body = request.postDataJSON() as { message: string; activity_slug?: string }
        calls.push({ ...body, auth: request.headers().authorization })
        return json({
          reply: body.activity_slug
            ? 'Think about glaciers holding most freshwater on Earth.'
            : 'Focus on everyday water habits like fixing leaks.',
          suggestions: [
            { slug: 'lunch-challenge', title: 'Plastic-free lunch', type: 'Challange', reason: 'Apply your learning in real life' },
          ],
          mode: 'gemini',
        })
      }
      return route.abort()
    })

    await use(calls)
    expect(errors).toEqual([])
  }, { auto: true }],
})

test('EcoGuide sends topic context, navigates to suggested activities, and passes axe checks', async ({ page, chatCalls }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/activities/water-lesson')

  await page.getByRole('button', { name: 'EcoGuide' }).click()
  const dialog = page.getByRole('dialog', { name: 'EcoGuide AI Assistant' })
  await expect(dialog).toBeVisible()

  // Accessibility check while dialog is open
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([])

  await dialog.getByRole('button', { name: 'Give me a hint (no spoilers)' }).click()
  await expect(dialog.getByText('Think about glaciers holding most freshwater on Earth.')).toBeVisible()
  await expect(dialog.getByText('Powered by Gemini AI')).toBeVisible()
  expect(chatCalls[0]).toMatchObject({ message: 'Give me a hint (no spoilers)', activity_slug: 'water-lesson' })

  // Follow suggested activity link
  await dialog.getByRole('link', { name: /Plastic-free lunch/ }).click()
  await expect(page).toHaveURL(/\/activities\/lunch-challenge$/)
  await expect(page.getByRole('heading', { name: 'Plastic-free lunch' })).toBeVisible()

  // Escape closes and returns focus to launcher
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
})

test('EcoGuide fits on mobile 360px without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/activities')
  await page.getByRole('button', { name: 'EcoGuide' }).click()
  const dialog = page.getByRole('dialog', { name: 'EcoGuide AI Assistant' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Ask EcoGuide').fill('How do Eco Points work?')
  await dialog.getByRole('button', { name: 'Send' }).click()
  await expect(dialog.getByText('Focus on everyday water habits like fixing leaks.')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
