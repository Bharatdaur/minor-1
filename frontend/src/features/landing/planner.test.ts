import { expect, test } from 'vitest'
import { weeklyPoints, weeksToLevels } from './planner'

// Table IV of the EcoQuest paper.
test.each([
  [30, [7, 17, 34]],
  [55, [4, 10, 19]],
  [80, [3, 7, 13]],
])('%i points a week matches the paper', (points, weeks) => {
  expect(weeksToLevels(points).map((row) => row.weeks)).toEqual(weeks)
})

test('a weekly plan adds up', () => {
  expect(weeklyPoints(1, 0)).toBe(30)
  expect(weeklyPoints(1, 1)).toBe(80)
})

test('an empty plan never gets there', () => {
  expect(weeksToLevels(0).every((row) => row.weeks === null)).toBe(true)
})
