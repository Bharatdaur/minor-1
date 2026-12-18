import { expect, test } from 'vitest'
import { cssColor, dayAt, hexToRgb, progressAt, STOPS } from './journey'

test('each stop has exactly its own sky and camera', () => {
  STOPS.forEach((stop, i) => {
    const day = dayAt(i)
    expect(cssColor(day.sky)).toBe(cssColor(hexToRgb(stop.sky)))
    expect(day.az).toBeCloseTo(stop.az)
    expect(day.shift).toBeCloseTo(stop.shift)
    expect(day.night).toBeCloseTo(stop.night)
  })
})

test('out-of-range progress stays on the path', () => {
  expect(dayAt(-3)).toEqual(dayAt(0))
  expect(dayAt(99)).toEqual(dayAt(STOPS.length - 1))
})

test('progress rests at stops, only moves forward, and covers the whole path', () => {
  const targets = [0, 1000, 2000, 3000]
  expect(targets.map((t) => progressAt(targets, t))).toEqual([0, 1, 2, 3])
  expect(progressAt(targets, 200)).toBe(0)
  expect(progressAt(targets, 900)).toBe(1)
  expect(progressAt(targets, 9999)).toBe(3)
  let last = 0
  for (let s = 0; s <= 3000; s += 25) {
    const p = progressAt(targets, s)
    expect(p).toBeGreaterThanOrEqual(last)
    last = p
  }
})

test('progress is safe before the page is measured', () => {
  expect(progressAt([], 500)).toBe(0)
})
