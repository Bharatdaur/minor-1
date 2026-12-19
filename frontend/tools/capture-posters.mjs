// Re-creates public/island/*.webp after the 3D scene changes: node tools/capture-posters.mjs
import { writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const SIZE = 800
const SHOTS = {
  // Levels, in the plain morning view.
  beginner: [0, { points: 60 }],
  explorer: [0, { points: 350 }],
  warrior: [0, { points: 750 }],
  guardian: [0, { points: 1200 }],
  // Stops of the landing page.
  arrive: [0, {}],
  'learn-dry': [1, { stream: false }],
  learn: [1, { stream: true }],
  act: [2, { stream: true, litter: true }],
  'act-done': [2, { stream: true, points: 900, lit: true }],
  dig: [4, {}],
  tonight: [5, { points: 1200, lit: true }],
}

const server = await createServer({ server: { port: 5199, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 })
  page.on('pageerror', (error) => { console.error('page error:', error.message); process.exitCode = 1 })
  page.on('console', (m) => { if (m.type() === 'error') { console.error('console:', m.text()); process.exitCode = 1 } })
  for (const [name, [stop, world]] of Object.entries(SHOTS)) {
    await page.goto(`http://localhost:5199/poster.html?stop=${stop}&world=${encodeURIComponent(JSON.stringify(world))}`)
    await page.waitForFunction(() => document.title === 'ready', null, { timeout: 60_000 })
    const png = await page.screenshot({ omitBackground: true })
    const webp = await page.evaluate(async ([data, size]) => {
      const image = new Image()
      image.src = `data:image/png;base64,${data}`
      await image.decode()
      const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size })
      canvas.getContext('2d').drawImage(image, 0, 0)
      return canvas.toDataURL('image/webp', 0.8).split(',')[1]
    }, [png.toString('base64'), SIZE])
    const file = Buffer.from(webp, 'base64')
    await writeFile(new URL(`../public/island/${name}.webp`, import.meta.url), file)
    const { drawCalls, triangles } = await page.evaluate(() => ({ ...document.querySelector('canvas').dataset }))
    console.log(name.padEnd(10), `${(file.length / 1024).toFixed(0)} KB`, `${drawCalls} draw calls`, `${triangles} triangles`)
  }
  // One sheet of every image on its own sky, for a quick look.
  const skies = { tonight: '#16324A', dig: '#8FB0BA' }
  await page.setViewportSize({ width: 1600, height: 1200 })
  await page.goto('http://localhost:5199/favicon.svg')
  await page.goto('http://localhost:5199/poster.html')
  await page.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(4,400px)">${Object.keys(SHOTS).map((n) =>
    `<img src="/island/${n}.webp?${Date.now()}" style="width:400px;background:${skies[n] ?? '#CFE6EA'}">`).join('')}</body>`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: 'tools/.sheet.png' })
} finally {
  await browser.close()
  await server.close()
}
