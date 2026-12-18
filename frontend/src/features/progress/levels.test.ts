import { expect, test } from 'vitest'
import { levelFor, nextLevel } from './levels'

test.each([
  [-5, 'beginner'], [0, 'beginner'], [199, 'beginner'], [200, 'explorer'], [499, 'explorer'],
  [500, 'warrior'], [999, 'warrior'], [1000, 'guardian'], [5000, 'guardian'],
])('%i points is %s', (points, id) => expect(levelFor(points).id).toBe(id))

test('next level and points to go', () => {
  expect(nextLevel(199)).toMatchObject({ pointsToGo: 1, level: { id: 'explorer' } })
  expect(nextLevel(200)).toMatchObject({ pointsToGo: 300 })
  expect(nextLevel(1000)).toBeNull()
})
