import { stat } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'
import { expect, test as base, type Page } from '@playwright/test'

const STOPS = ['arrive', 'learn', 'act', 'grow', 'dig', 'tonight']

const test = base.extend<{ quiet: void }>({
  quiet: [async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/api/**', (route) => route.fulfill({ json: { status: 'UP' } }))
    await use()
    expect(errors).toEqual([])
  }, { auto: true }],
})

const current = (page: Page) => page.locator('nav [aria-current=step]')
async function goTo(page: Page, stop: string) {
  await page.locator(`nav a[href="#${stop}"]`).click()
  await expect(current(page)).toHaveAttribute('href', `#${stop}`)
}

test('every stop can be reached forwards and backwards', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  for (const stop of [...STOPS.slice(1), ...STOPS.toReversed().slice(1)]) await goTo(page, stop)
})

test('plain wheel scrolling moves through the day and back', async ({ page }) => {
  await page.goto('/')
  const seen = new Set<string | null>()
  const roll = async (delta: number, end: string) => {
    for (let i = 0; i < 80; i++) {
      seen.add(await current(page).getAttribute('href'))
      if ((await current(page).getAttribute('href')) === end) return
      await page.mouse.wheel(0, delta)
      await page.evaluate(() => new Promise(requestAnimationFrame))
    }
    throw new Error(`never reached ${end}`)
  }
  await page.mouse.move(400, 300)
  await roll(200, '#tonight')
  expect([...seen]).toEqual(STOPS.map((s) => `#${s}`))
  await roll(-200, '#arrive')
})

test('the sample question explains a wrong answer, then fills the stream', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await goTo(page, 'learn')
  const island = page.locator('[data-mode]')
  await page.getByRole('button', { name: 'About 30%' }).click()
  await expect(page.getByText('Not quite. It is about 3%')).toBeVisible()
  await expect(island.locator('img')).toHaveAttribute('src', '/island/learn-dry.webp')
  await page.getByRole('button', { name: 'About 3%', exact: true }).click()
  await expect(page.getByText('the stream is flowing again')).toBeVisible()
  await expect(island.locator('img')).toHaveAttribute('src', '/island/learn.webp')
})

test('challenges, slider, layers and planner work from the keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await goTo(page, 'act')
  const lunch = page.getByRole('button', { name: /plastic-free lunch/ })
  await lunch.focus()
  await page.keyboard.press('Enter')
  await expect(lunch).toHaveAttribute('aria-pressed', 'true')
  await expect(lunch).toContainText('The litter is gone')
  await page.keyboard.press('Space')
  await expect(lunch).toHaveAttribute('aria-pressed', 'false')

  await goTo(page, 'grow')
  await page.getByRole('slider').focus()
  await page.keyboard.press('End')
  await expect(page.getByRole('slider')).toHaveAttribute('aria-valuetext', '1200 points, Planet Guardian')
  await expect(page.locator('[data-mode] img')).toHaveAttribute('src', '/island/guardian.webp')

  await goTo(page, 'dig')
  const layer = page.getByRole('button', { name: /Complete a challenge/ })
  await layer.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('You get the points when your teacher approves it.')).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.getByText('You get the points when your teacher approves it.')).toBeHidden()

  await goTo(page, 'tonight')
  await expect(page.getByText('13 weeks')).toBeVisible()
  await page.getByRole('button', { name: 'Fewer challenges a week' }).press('Enter')
  await expect(page.getByText('34 weeks')).toBeVisible()
  await page.getByRole('button', { name: 'Fewer lessons a week' }).press('Enter')
  await expect(page.getByText('Not yet')).toHaveCount(3)
  await page.getByRole('link', { name: 'Start your island' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
})

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  test('a phone can answer, act and plan by tapping, with the island in view', async ({ page }) => {
    await page.goto('/')
    await page.locator('nav a[href="#learn"]').tap()
    await page.getByRole('button', { name: 'About 3%', exact: true }).tap()
    await expect(page.getByText('the stream is flowing again')).toBeVisible()
    await expect(page.locator('[data-mode]')).toBeInViewport({ ratio: 1 })
    await page.locator('nav a[href="#act"]').tap()
    await page.getByRole('button', { name: /Plant a sapling/ }).tap()
    await expect(page.getByText('New trees are up')).toBeVisible()
    await page.locator('nav a[href="#tonight"]').tap()
    await page.getByRole('button', { name: 'More lessons a week' }).tap()
    await expect(page.getByText('That is 110 points a week')).toBeVisible()
  })
})

test('a postcard that cannot be made says so', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => { HTMLCanvasElement.prototype.toBlob = (done) => done(null) })
  await page.goto('/')
  await goTo(page, 'tonight')
  await page.getByRole('button', { name: 'Save a postcard' }).click()
  await expect(page.getByText('The postcard could not be made')).toBeVisible()
})

test('leaving for another page and coming back works', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Browse activities' }).click()
  await expect(page).toHaveURL(/\/activities$/)
  await page.goBack()
  await goTo(page, 'act')
})

test('a reload part-way keeps the place', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await goTo(page, 'dig')
  await page.reload()
  await expect(current(page)).toHaveAttribute('href', '#dig')
})

for (const [name, setup] of [
  ['without WebGL', (page: Page) => page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext as (...args: unknown[]) => unknown
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      return String(args[0]).startsWith('webgl') ? null : original.apply(this, args)
    } as typeof HTMLCanvasElement.prototype.getContext
  })],
  ['when the 3D file cannot load', (page: Page) => page.route('**/IslandCanvas*', (route) => route.abort())],
] as const) {
  test(`${name}, still images follow the visitor`, async ({ page }) => {
    await setup(page)
    await page.goto('/')
    await goTo(page, 'grow')
    await page.getByRole('button', { name: /Eco Beginner/ }).click()
    const island = page.locator('[data-mode]')
    await expect(island).toHaveAttribute('data-mode', 'still')
    await expect(island.locator('img')).toHaveAttribute('src', '/island/beginner.webp')
    await expect(page.getByRole('button', { name: /Plant a tree|Make it rain/ })).toHaveCount(0)
    await goTo(page, 'tonight')
    await expect(island.locator('img')).toHaveAttribute('src', '/island/tonight.webp')
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Save a postcard' }).click()
    const file = await download
    expect(file.suggestedFilename()).toBe('my-ecoquest-island.png')
    expect((await stat(await file.path())).size).toBeGreaterThan(150_000)
    await expect(page.getByText('Postcard saved.')).toBeVisible()
  })
}

for (const [width, height] of [[360, 740], [768, 1024], [1024, 768], [1366, 650], [1440, 900]] as const) {
  test(`${width}x${height}: every stop fits and passes axe`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await page.evaluate(() => document.fonts.ready)
    const lines = await page.locator('h1').evaluate((h) => h.clientHeight / parseFloat(getComputedStyle(h).lineHeight))
    expect(Math.round(lines)).toBe(2)
    for (const [i, stop] of STOPS.entries()) {
      await goTo(page, stop)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
      const axe = new AxeBuilder({ page })
      // Later on, earlier stops are off-screen against a sky they never appear on, so check what is in view.
      if (i > 0) axe.include(`#${stop}`).include('nav[aria-label="Stops of the day"]')
      const { violations } = await axe.analyze()
      expect(violations.map((v) => `${stop} ${v.id}: ${v.nodes[0]?.html}`)).toEqual([])
      await page.screenshot({ path: `test-results/shots/day-${width}-${i}-${stop}.png` })
    }
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    const end = await new AxeBuilder({ page }).include('[aria-labelledby=roles]').analyze()
    expect(end.violations.map((v) => v.id)).toEqual([])
    await page.screenshot({ path: `test-results/shots/day-${width}-6-end.png` })
  })
}
