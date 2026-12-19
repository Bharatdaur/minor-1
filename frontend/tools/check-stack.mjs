// node tools/check-stack.mjs – the built website against the real backend and a fresh, temporary database.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { startStack } from './stack.mjs'

const port = 4198
const base = `http://localhost:${port}`
const folder = mkdtempSync(join(tmpdir(), 'ecoquest-check-'))
const stack = await startStack({ folder, databasePort: 54331, apiPort: 8098, origin: base })
process.env.ECOQUEST_API = stack.api
const { preview } = await import('vite')
const server = await preview({ preview: { port, strictPort: true }, logLevel: 'error' })
const browser = await chromium.launch()
let failed = 0
const check = (ok, text) => { console.log(ok ? 'ok  ' : 'FAIL', text); if (!ok) failed++ }
const errors = []

async function open(role, email, password = 'Test@1234') {
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  page.on('pageerror', (e) => errors.push(`${email}: ${e.message}`))
  await page.goto(`${base}/login`)
  await page.getByText(role, { exact: true }).click()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('main').getByRole('button', { name: 'Log in' }).click()
  await page.getByRole('button', { name: 'Log out' }).waitFor()
  return page
}
const see = async (page, text) => check(await page.getByText(text).first().waitFor().then(() => true, () => false), `sees "${text}"`)

try {
  console.log('\nAdmin')
  const admin = await open('Admin', 'admin@test.com')
  await admin.getByRole('button', { name: 'Students' }).click()
  await admin.getByLabel('Email', { exact: true }).fill('asha@school.in')
  await admin.getByLabel('Full name').fill('Asha Rao')
  await admin.getByLabel('Scholar number', { exact: true }).fill('S-100')
  await admin.getByLabel('Password', { exact: true }).fill('long enough')
  await admin.getByRole('button', { name: 'Create student' }).click()
  await see(admin, 'Student created: Asha Rao')
  await admin.getByLabel(/^Search/).fill('s-100')
  await see(admin, '1 student found')

  console.log('\nTeacher publishes')
  const teacher = await open('Teacher', 'teacher@test.com')
  await teacher.goto(`${base}/teacher/new`)
  await teacher.getByLabel('Title').fill('Saving water')
  await teacher.getByLabel('Short summary').fill('Small habits')
  await teacher.getByLabel('Lesson text').fill('Turn off the tap.')
  await teacher.getByLabel('Question', { exact: true }).fill('What saves water?')
  for (const letter of ['A', 'B', 'C', 'D']) await teacher.getByLabel(`Answer ${letter}`).fill(`Choice ${letter}`)
  await teacher.getByLabel('C is right').check()
  await teacher.getByRole('button', { name: 'Preview' }).click()
  await teacher.getByRole('button', { name: 'Publish', exact: true }).click()
  await see(teacher, '“Saving water” is published.')
  await teacher.goto(`${base}/teacher/new`)
  await teacher.getByText('Challenge', { exact: true }).click()
  await teacher.getByLabel('Title').fill('Clean lunch')
  await teacher.getByLabel('Short summary').fill('No plastic')
  await teacher.getByLabel('What students should do').fill('Pack a lunch.')
  await teacher.getByLabel(/What students should submit/).fill('A photo')
  await teacher.getByRole('button', { name: 'Preview' }).click()
  await teacher.getByRole('button', { name: 'Publish', exact: true }).click()
  await see(teacher, '“Clean lunch” is published.')

  console.log('\nStudent takes part')
  const student = await open('Student', 'asha@school.in', 'long enough')
  await student.goto(`${base}/activities/saving-water/quiz`)
  await student.getByRole('radio', { name: 'Choice C' }).check({ force: true })
  await student.getByRole('button', { name: 'Check answers' }).click()
  await student.getByRole('button', { name: 'Submit quiz' }).click()
  await see(student, '+30 points')
  await see(student, 'You got 1 of 1 right.')
  const send = async (text) => {
    await student.goto(`${base}/activities/clean-lunch`)
    await student.getByLabel(/Paste a link/).fill(text)
    await student.getByRole('button', { name: 'Check it over' }).click()
    await student.getByRole('button', { name: 'Submit challenge' }).click()
    await see(student, 'Sent to your teacher')
  }
  await send('Steel tiffin')

  console.log('\nTeacher reviews')
  await teacher.goto(`${base}/teacher`)
  await see(teacher, '1 submission is waiting for you.')
  await teacher.goto(`${base}/teacher/activities/clean-lunch`)
  await teacher.getByRole('button', { name: /^Send back/ }).click()
  await teacher.getByLabel(/What should Asha Rao change/).fill('Please add a photo link.')
  await teacher.getByRole('button', { name: 'Send back', exact: true }).click()
  await see(teacher, 'Sent back to Asha Rao')
  await student.goto(`${base}/dashboard`)
  await see(student, 'Please add a photo link.')
  await send('https://photos.example/lunch')
  await teacher.reload()
  await teacher.getByRole('button', { name: /^Approve/ }).click()
  await see(teacher, 'Approved. Asha Rao gets 50 points.')
  await student.goto(`${base}/dashboard`)
  await see(student, /^80$/)

  console.log('\nLeaderboard, editing and deleting')
  await student.goto(`${base}/leaderboard`)
  await see(student, 'Asha R. (you)')
  await teacher.goto(`${base}/teacher/activities/saving-water/edit`)
  await see(teacher, 'Students have already answered')
  await teacher.getByLabel('Title').fill('Saving water at home')
  await teacher.getByRole('button', { name: 'Preview' }).click()
  await teacher.getByRole('button', { name: 'Save changes' }).click()
  await see(teacher, 'Your changes are saved.')
  await student.goto(`${base}/activities/saving-water`)
  await see(student, 'Saving water at home')

  console.log('\nPrivacy and sessions')
  const open1 = await (await fetch(`${stack.api}/activity/saving-water`)).text()
  check(!/"ans"|asha@|teacher@/.test(open1), 'the public API shows no answers or emails')
  const stolen = (await student.context().cookies()).find((c) => c.name === 'refresh_token')
  const done = student.waitForResponse((r) => r.url().endsWith('/logout'))
  await student.getByRole('button', { name: 'Log out' }).click()
  check((await done).ok(), 'logging out reaches the server')
  check(!(await student.context().cookies()).some((c) => c.name === 'refresh_token'), 'the cookie is gone')
  const reuse = await fetch(`${stack.api}/student/refresh`, { headers: { cookie: `refresh_token=${stolen.value}` } })
  check(reuse.status === 401, 'a copied cookie no longer works')
  await admin.reload()
  await admin.getByRole('button', { name: 'Log out' }).waitFor()
  check(true, 'other people stay logged in after a reload')
  check(errors.length === 0, `no page errors ${errors.join(' | ')}`)
} catch (error) {
  check(false, error.message.split('\n').slice(0, 3).join(' '))
} finally {
  await browser.close()
  await server.close()
  stack.stop()
  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
process.exit(failed ? 1 : 0)
