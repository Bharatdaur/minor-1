import { expect, test } from 'vitest'
import { blankAccount, findAccountProblems, kindsFor, toAccountBody } from './accounts'

const form = { ...blankAccount(), email: ' r@x.in ', name: 'Rahul', password: ' pass word ', scholar_no: 'A1', role: 'hr', ecopoints: '0', streak: '3' }

test('each admin role sees only what the backend lets it manage', () => {
  expect(kindsFor('admin')).toEqual(['student', 'teacher', 'admin'])
  expect(kindsFor('hr')).toEqual(['teacher', 'admin'])
  expect(kindsFor('student_manager')).toEqual(['student'])
  expect(kindsFor(undefined)).toEqual([])
})

test('request bodies hold only the fields that belong', () => {
  expect(toAccountBody(form, 'student', 'create')).toEqual({ email: 'r@x.in', name: 'Rahul', scholar_no: 'A1', password: ' pass word ' })
  expect(toAccountBody(form, 'teacher', 'create')).toEqual({ email: 'r@x.in', name: 'Rahul', password: ' pass word ' })
  expect(toAccountBody(form, 'admin', 'create')).toEqual({ email: 'r@x.in', name: 'Rahul', role: 'hr', password: ' pass word ' })
  expect(toAccountBody({ ...blankAccount(), email: 'r@x.in', ecopoints: '0' }, 'student', 'update')).toEqual({ email: 'r@x.in', ecopoints: 0 })
})

test('creating needs everything, updating needs one change', () => {
  expect(Object.keys(findAccountProblems(blankAccount(), 'student', 'create')).sort()).toEqual(['email', 'name', 'password', 'scholar_no'])
  expect(findAccountProblems(form, 'admin', 'create')).toEqual({})
  expect(findAccountProblems({ ...blankAccount(), email: 'r@x.in' }, 'teacher', 'update')).toEqual({ name: 'Fill in at least one thing to change.' })
  expect(findAccountProblems({ ...blankAccount(), email: 'r@x.in', name: 'R' }, 'teacher', 'update')).toEqual({})
})

test('weak passwords and odd numbers are stopped', () => {
  expect(findAccountProblems({ ...form, password: 'short' }, 'student', 'update')).toHaveProperty('password')
  expect(findAccountProblems({ ...form, ecopoints: '-5', streak: '1.5' }, 'student', 'update')).toMatchObject({ ecopoints: expect.any(String), streak: expect.any(String) })
})
