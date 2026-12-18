// Checks the real 3D page in installed Chrome with the graphics card: node tools/check-3d.mjs
// Headless test browsers have no GPU, so the Playwright suite covers only the still-image version.
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

const STOPS = ['arrive', 'learn', 'act', 'grow', 'dig', 'tonight']
mkdirSync('test-results/shots', { recursive: true })
const server = await preview({ preview: { port: 4193, strictPort: true }, logLevel: 'error' })
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu'] })
let failed = 0
const check = (ok, text) => { console.log(ok ? 'ok  ' : 'FAIL', text); if (!ok) failed++ }

async function open(options) {
  const page = await browser.newPage(options)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { 
    // React Three Fiber itself still uses THREE.Clock.
    if (!m.text().includes('THREE.Clock') && (m.type() === 'error' || /THREE|WebGL/.test(m.text()))) errors.push(m.text())
  })
  await page.route('**/api/**', (r) => r.fulfill({ json: { status: 'UP' } }))
  await page.addInitScript(() => {
    window.draws = 0
    const proto = WebGL2RenderingContext.prototype
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const original = proto[name]
      proto[name] = function (...args) { window.draws++; return original.apply(this, args) }
    }
  })
  await page.goto('http://localhost:4193/')
  await page.waitForSelector('[data-mode=live]', { timeout: 30_000 })
  return { page, errors }
}
const trees = (page) => page.locator('[data-mode]').getAttribute('data-trees').then(Number)
const drawn = (page) => page.evaluate(async () => {
  const before = draws
  await new Promise((r) => setTimeout(r, 700))
  return draws - before
})
/** Repeats a look until it satisfies `good`, for up to 8 seconds, and returns the last one. */
async function until(look, good) {
  const end = Date.now() + 8000
  let seen = await look()
  while (!good(seen) && Date.now() < end) seen = await look()
  return seen
}
/** Finds water below `from` (a share of the canvas height) in two frames and reports how much of it changed. */
async function waterBelow(page, from) {
  const canvas = await page.locator('canvas').boundingBox()
  const clip = { x: 0, y: canvas.y + canvas.height * from, width: canvas.width, height: canvas.height * (0.93 - from) }
  const shots = []
  for (let i = 0; i < 2; i++) shots.push((await page.screenshot({ clip })).toString('base64'))
  return page.evaluate(async (images) => {
    const [a, b] = await Promise.all(images.map(async (data) => {
      const image = new Image()
      image.src = `data:image/png;base64,${data}`
      await image.decode()
      const c = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
      const draw = c.getContext('2d')
      draw.drawImage(image, 0, 0)
      return draw.getImageData(0, 0, c.width, c.height).data
    }))
    const water = (d, i) => d[i + 2] - d[i] > 60 && d[i + 1] > 120
    let pixels = 0, changed = 0
    for (let i = 0; i < a.length; i += 4) {
      if (!water(a, i) || !water(b, i)) continue
      pixels++
      if (Math.abs(a[i] - b[i]) > 8) changed++
    }
    return { pixels, changed: pixels ? Math.round((changed / pixels) * 100) : 0 }
  }, shots)
}
/** A white point in the sky that a tap can reach. It is a cloud: the sun is yellow and the birds are dark. */
async function findCloud(page) {
  const canvas = await page.locator('canvas').boundingBox()
  const clip = { x: 0, y: 0, width: canvas.width, height: canvas.height * 0.42 }
  const data = (await page.screenshot({ clip })).toString('base64')
  return page.evaluate(async ([png, top]) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const c = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
    const draw = c.getContext('2d')
    draw.drawImage(image, 0, 0)
    const { data: d, width, height } = draw.getImageData(0, 0, c.width, c.height)
    const white = (x, y) => { const i = (y * width + x) * 4; return d[i] > 243 && d[i + 1] > 243 && d[i + 2] > 243 }
    const ratio = width / innerWidth
    for (let y = 10; y < height - 10; y += 3) for (let x = 10; x < width - 10; x += 3) {
      if (white(x, y) && white(x - 8, y) && white(x + 8, y) && white(x, y - 5) && white(x, y + 5)) {
        const point = { x: x / ratio, y: top + y / ratio }
        if (document.elementFromPoint(point.x, point.y)?.closest('[data-mode]')) return point
      }
    }
    return null
  }, [data, clip.y])
}
async function goTo(page, stop) {
  await page.locator(`nav a[href="#${stop}"]`).click()
  await page.waitForFunction((s) => document.querySelector('nav [aria-current=step]')?.getAttribute('href') === `#${s}`, stop)
  // Wait for smooth scrolling to end, then for the eased camera and island to settle.
  await page.evaluate(() => new Promise((done) => {
    let last = -1, same = 0
    requestAnimationFrame(function tick() { same = scrollY === last ? same + 1 : 0; last = scrollY; same > 12 ? done() : requestAnimationFrame(tick) })
  }))
  await page.waitForTimeout(1500)
}

try {
  for (const [name, options] of [
    ['desktop', { viewport: { width: 1440, height: 900 } }],
    ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }],
  ]) {
    console.log(`\n${name}`)
    const { page, errors } = await open(options)
    const phone = name === 'phone'
    const box = await page.locator('canvas').boundingBox()
    const ground = { x: box.x + box.width * (phone ? 0.62 : 0.76), y: box.y + box.height * 0.5 }
    const tapAt = (x, y) => (phone ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))

    const fall = await until(() => waterBelow(page, 0.68), (w) => w.pixels > 150 && w.changed > 10)
    await page.screenshot({ path: `test-results/shots/3d-${name}-0-opening.png` })
    check(fall.pixels > 150 && fall.changed > 10, `the opening waterfall is there and moving (${fall.pixels} water pixels, ${fall.changed}% changed between frames)`)

    const showers = () => page.locator('[data-mode]').getAttribute('data-showers').then(Number)
    const cloud = await findCloud(page)
    check(cloud !== null, 'a cloud is in view')
    if (cloud) {
      await tapAt(cloud.x, cloud.y)
      await tapAt(cloud.x, cloud.y)
      check((await showers()) >= 1 && (await trees(page)) === 0, 'tapping a cloud brings rain and plants nothing')
      await page.waitForTimeout(2300)
      await page.screenshot({ path: `test-results/shots/3d-${name}-0-rain.png` })
      await page.waitForTimeout(3600)
      await page.screenshot({ path: `test-results/shots/3d-${name}-0-rainbow.png` })
    }
    const before = await showers()
    await page.getByRole('button', { name: 'Make it rain' }).press('Enter')
    check((await showers()) === before + 1, 'the rain button works from the keyboard')

    await tapAt(ground.x, ground.y)
    check((await until(() => trees(page), (n) => n === 1)) === 1, 'tapping the ground plants a tree')
    await tapAt(box.x + box.width * 0.97, box.y + box.height * 0.3)
    check((await trees(page)) === 1, 'tapping the sky plants nothing')
    if (!phone) {
      await page.mouse.move(ground.x, ground.y)
      await page.mouse.down()
      await page.mouse.move(ground.x + 120, ground.y, { steps: 6 })
      await page.mouse.up()
      check((await trees(page)) === 1, 'dragging turns the island without planting')
    }
    const button = page.getByRole('button', { name: 'Plant a tree' })
    for (let i = 0; i < 20 && (await button.isEnabled()); i++) await button.click()
    await tapAt(ground.x, ground.y)
    check((await trees(page)) === 12, 'planting stops at 12 trees')
    await page.waitForTimeout(1700)
    await page.screenshot({ path: `test-results/shots/3d-${name}-0-arrive.png` })

    await goTo(page, 'learn')
    const dry = await until(() => waterBelow(page, 0.8), (w) => w.pixels < 30)
    await page.screenshot({ path: `test-results/shots/3d-${name}-1-learn-dry.png` })
    check(dry.pixels < 30, `the fall dries up at Learn (${dry.pixels} water pixels left)`)
    await page.getByRole('button', { name: 'About 3%', exact: true }).click()
    const back = await until(() => waterBelow(page, 0.8), (w) => w.pixels > 60)
    await page.screenshot({ path: `test-results/shots/3d-${name}-1-learn.png` })
    check(back.pixels > 60, `the right answer brings the waterfall back (${back.pixels} water pixels)`)
    await goTo(page, 'act')
    await page.screenshot({ path: `test-results/shots/3d-${name}-2-act.png` })
    for (const deed of [/lunch/, /sapling/, /Switch off/]) await page.getByRole('button', { name: deed }).click()
    await page.waitForTimeout(1800)
    await page.screenshot({ path: `test-results/shots/3d-${name}-2-act-done.png` })
    await goTo(page, 'grow')
    await page.screenshot({ path: `test-results/shots/3d-${name}-3-grow.png` })
    await goTo(page, 'dig')
    await page.getByRole('button', { name: /Complete a challenge/ }).click()
    await page.waitForTimeout(900)
    await page.screenshot({ path: `test-results/shots/3d-${name}-4-dig.png` })
    await goTo(page, 'tonight')
    await page.screenshot({ path: `test-results/shots/3d-${name}-5-tonight.png` })

    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Save a postcard' }).click()
    const card = `test-results/shots/3d-${name}-postcard.png`
    await (await download).saveAs(card)
    check(readFileSync(card).length > 150_000, `the postcard downloads (${Math.round(readFileSync(card).length / 1024)} KB)`)
    await page.waitForTimeout(300)
    check((await page.locator('canvas').evaluate((c) => c.width / c.clientWidth)) <= 1.5, 'the island returns to its normal size afterwards')

    const stats = await page.locator('canvas').evaluate((c) => ({ ...c.dataset, ratio: c.width / c.clientWidth }))
    check(Number(stats.drawCalls) <= 50 && Number(stats.triangles) <= 60_000, `${stats.drawCalls} draw calls, ${stats.triangles} triangles, pixel ratio ${stats.ratio}`)
    check((await drawn(page)) > 0, 'the island animates while visible')
    await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }))
    const visible = await page.locator('[data-mode]').evaluate((el) => el.getBoundingClientRect().bottom > 0)
    if (visible) console.log('note the island is still partly visible at the end of the page')
    else {
      await page.waitForTimeout(200)
      check((await drawn(page)) === 0, 'drawing stops when the island is off-screen')
    }

    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
    await page.getByRole('link', { name: 'Browse activities' }).click()
    await page.getByRole('heading', { name: 'Activities' }).waitFor()
    check((await page.locator('canvas').count()) === 0, 'leaving the page removes the 3D')
    await page.goBack()
    await page.waitForSelector('[data-mode=live]', { timeout: 30_000 })
    await goTo(page, 'grow')
    check(true, 'coming back starts it again')
    check(errors.length === 0, `no errors${errors.length ? `: ${errors.slice(0, 4).join(' | ')}` : ''}`)
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}
process.exitCode = failed ? 1 : 0
