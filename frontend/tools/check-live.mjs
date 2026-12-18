// Checks the production build against the live backend without changing any data:
//   ECOQUEST_DEMO_PASSWORD=... node tools/check-live.mjs
// It opens activities, logs in to the demo accounts, reloads, and reads the student profile.
import { chromium } from '@playwright/test'
import { preview } from 'vite'

const password = process.env.ECOQUEST_DEMO_PASSWORD
if (!password) throw new Error('Set ECOQUEST_DEMO_PASSWORD')
const ACCOUNTS = [
  ['Student', 'student@test.com'], ['Teacher', 'teacher@test.com'],
  ['Admin', 'admin@test.com'], ['Admin', 'hr@test.com'], ['Admin', 'sm@test.com'],
]

const server = await preview({ preview: { port: 4192, strictPort: true }, logLevel: 'error' })
const browser = await chromium.launch()
const base = 'http://localhost:4192'
let failed = 0
const report = (ok, text) => { console.log(ok ? 'ok  ' : 'FAIL', text); if (!ok) failed++ }
try {
  for (const [role, email] of ACCOUNTS) {
    const context = await browser.newContext()
    const page = await context.newPage()
    page.setDefaultTimeout(120_000)
    // Logging in is the only write this script may send.
    await page.route('**/api/**', (route) => {
      const { method, url } = { method: route.request().method(), url: route.request().url() }
      return method === 'GET' || url.endsWith('/login') ? route.continue() : route.abort()
    })
    try {
      await page.goto(`${base}/login`)
      await page.getByText(role, { exact: true }).click()
      await page.getByLabel('Email').fill(email)
      await page.getByLabel('Password').fill(password)
      const reply = page.waitForResponse((r) => r.url().endsWith('/login') && r.request().method() === 'POST')
      await page.getByRole('main').getByRole('button', { name: 'Log in' }).click()
      const login = await reply
      report(login.ok(), `${email} logs in (${login.status()})`)
      if (!login.ok()) continue
      const { access_token } = await login.json()
      await page.getByRole('button', { name: 'Log out' }).waitFor()
      const refresh = page.waitForResponse((r) => r.url().endsWith('/refresh'))
      await page.reload()
      report((await refresh).ok(), `${email} stays logged in after a reload`)
      await page.getByRole('button', { name: 'Log out' }).waitFor()
      if (role === 'Teacher') {
        await page.getByText(/You have not created anything yet|waiting for you/).first().waitFor()
        report(true, 'the teacher screen opens')
      }
      if (role === 'Admin') {
        await page.getByRole('heading', { name: /^Create/ }).waitFor()
        const tabs = await page.getByRole('group', { name: 'Account type' }).getByRole('button').allTextContents()
        report(true, `${email} can manage: ${tabs.join(', ') || 'Students'}`)
      }
      if (role === 'Student') {
        await page.getByRole('heading', { name: /island$/ }).waitFor()
        report(true, 'the student dashboard opens')
        const profile = await context.request.get(`${base}/api/student/profile`, { headers: { Authorization: `Bearer ${access_token}` } })
        const body = await profile.json()
        report(profile.ok() && typeof body.ecopoints === 'number', `student profile loads with ${body.ecopoints} points`)
        await page.goto(`${base}/activities`)
        const rows = page.getByRole('main').getByRole('listitem')
        await rows.first().waitFor()
        report(true, `${await rows.count()} activities load`)
        await rows.first().getByRole('link').click()
        await page.getByText('so far').waitFor()
        report(!/@/.test(await page.getByRole('main').innerText()), 'an activity opens and shows no email address')
      }
    } catch (error) {
      report(false, `${email}: ${error.message.split('\n')[0]}`)
    } finally {
      await context.close()
    }
  }
} finally {
  await browser.close()
  await server.close()
}
process.exitCode = failed ? 1 : 0
