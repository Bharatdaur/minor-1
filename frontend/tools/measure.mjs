// Measures the production build in installed Chrome: node tools/measure.mjs
// Run it with nothing else busy, or the numbers are not reliable.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { cpus } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { chromium } from '@playwright/test'

// Waits up to 3 minutes for the computer to go quiet, because other work makes every number worse.
const usage = () => cpus().reduce(([busy, all], { times: t }) => {
  const total = t.user + t.nice + t.sys + t.idle + t.irq
  return [busy + total - t.idle, all + total]
}, [0, 0])
let quiet = 0
let load = 0
for (let i = 0, last = usage(); i < 90 && quiet < 3; i++) {
  await new Promise((resolve) => setTimeout(resolve, 2000))
  const now = usage()
  load = (now[0] - last[0]) / (now[1] - last[1])
  last = now
  quiet = load < 0.2 ? quiet + 1 : 0
}
console.log(quiet === 3 ? 'Computer is quiet.' : `COMPUTER IS BUSY (${Math.round(load * 100)}% CPU): treat these numbers as unconfirmed.`)

const dist = fileURLToPath(new URL('../dist', import.meta.url))
const results = fileURLToPath(new URL('../test-results', import.meta.url))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' }

// Serves dist compressed, as the real host does, with a stand-in for the health check.
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname
  if (path.startsWith('/api/')) {
    return res.writeHead(200, { 'content-type': 'application/json' }).end('{"status":"UP"}')
  }
  let file = normalize(join(dist, path))
  if (!file.startsWith(dist) || !extname(file) || !existsSync(file)) file = join(dist, 'index.html')
  const ext = extname(file)
  const body = readFileSync(file)
  const text = ['.html', '.js', '.css', '.svg'].includes(ext)
  res.writeHead(200, {
    'content-type': types[ext] ?? 'application/octet-stream',
    'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    ...(text && { 'content-encoding': 'gzip' }),
  }).end(text ? gzipSync(body) : body)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const url = `http://127.0.0.1:${server.address().port}/`

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu'] })
try {
  for (const [name, viewport, scale, throttle] of [
    ['laptop', { width: 1440, height: 900 }, 1.5, 1],
    ['phone-size, CPU slowed 4x', { width: 390, height: 844 }, 3, 4],
  ]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: scale })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle })
    await page.addInitScript(() => {
      window.vitals = { lcp: 0, cls: 0 }
      new PerformanceObserver((l) => { for (const e of l.getEntries()) vitals.lcp = e.startTime }).observe({ type: 'largest-contentful-paint', buffered: true })
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) vitals.cls += e.value }).observe({ type: 'layout-shift', buffered: true })
    })
    await page.goto(url)
    const live = await page.waitForSelector('[data-mode=live]', { timeout: 20_000 }).then(() => true, () => false)
    const gpu = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2')
      const info = gl?.getExtension('WEBGL_debug_renderer_info')
      return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'none'
    })
    console.log(`\n${name}: ${gpu}`)
    if (!live) {
      console.log('3D did not start; the still image is showing')
      await page.close()
      continue
    }
    const frames = (ms) => page.evaluate((length) => new Promise((resolve) => {
      const gaps = []
      let last = performance.now()
      const end = last + length
      requestAnimationFrame(function tick(now) {
        gaps.push(now - last)
        last = now
        if (now < end) return requestAnimationFrame(tick)
        gaps.sort((a, b) => a - b)
        const average = gaps.reduce((a, b) => a + b) / gaps.length
        resolve({ fps: +(1000 / average).toFixed(1), p95ms: +gaps[Math.floor(gaps.length * 0.95)].toFixed(1), worstMs: +gaps.at(-1).toFixed(1) })
      })
    }), ms)
    console.log('resting at the top   ', await frames(3000))
    // Scroll the whole day down and up at a steady pace while counting frames.
    await page.evaluate(() => {
      const root = document.querySelector('#tonight').parentElement
      const length = root.offsetHeight - innerHeight
      const start = performance.now()
      requestAnimationFrame(function step(now) {
        const t = Math.min(1, (now - start) / 12000)
        scrollTo({ top: length * (1 - Math.abs(1 - t * 2)), behavior: 'instant' })
        if (t < 1) requestAnimationFrame(step)
      })
    })
    console.log('scrolling the day    ', await frames(12000))
    await page.locator('nav a[href="#tonight"]').click()
    await page.waitForFunction(() => document.querySelector('nav [aria-current=step]')?.getAttribute('href') === '#tonight')
    console.log('night, full forest   ', await frames(4000))
    console.log(await page.evaluate(() => {
      const canvas = document.querySelector('canvas')
      return { ...vitals, mode: document.querySelector('[data-mode]').dataset.mode, pixelRatio: canvas && canvas.width / canvas.clientWidth, ...canvas?.dataset }
    }))
    await page.close()
  }
} finally {
  await browser.close()
}

// Runs only after the frame-rate browser has closed, so the two never compete.
mkdirSync(results, { recursive: true })
const runs = []
for (let run = 1; run <= 3; run++) {
  const report = join(results, `lighthouse-${run}.json`)
  rmSync(report, { force: true })
  await new Promise((resolve) => {
    spawn(`npx --yes lighthouse ${url} --quiet --output=json --output-path="${report}" --only-categories=performance,accessibility,best-practices --chrome-flags="--headless=new --use-angle=d3d11 --enable-gpu"`, { shell: true, stdio: 'inherit' }).on('exit', resolve)
  })
  if (existsSync(report)) runs.push(JSON.parse(readFileSync(report, 'utf8')))
}
server.close()
const score = (run) => run.categories.performance.score
console.log('\nmachine speed index, each run:', runs.map((run) => Math.round(run.environment.benchmarkIndex)).join(', '))
console.log('Lighthouse mobile performance, each run:', runs.map((run) => Math.round(score(run) * 100)).join(', '))
const { categories, audits } = runs.sort((a, b) => score(a) - score(b))[Math.floor(runs.length / 2)]
console.log('median run', Object.fromEntries(Object.values(categories).map((c) => [c.id, Math.round(c.score * 100)])))
for (const id of ['first-contentful-paint', 'largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift']) console.log(id, audits[id].displayValue)
console.log('long tasks', audits['long-tasks'].details.items.map((t) => `${Math.round(t.startTime)}:${Math.round(t.duration)}ms`).join(' '))
