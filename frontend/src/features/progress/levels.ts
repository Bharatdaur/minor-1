export const LEVELS = [
  { id: 'beginner', name: 'Eco Beginner', min: 0, island: 'Bare soil with the first sprouts' },
  { id: 'explorer', name: 'Green Explorer', min: 200, island: 'Grass, butterflies, a schoolhouse and a running stream' },
  { id: 'warrior', name: 'Eco Warrior', min: 500, island: 'Young trees, a peacock and a solar panel' },
  { id: 'guardian', name: 'Planet Guardian', min: 1000, island: 'A full forest with a full waterfall and a wind turbine' },
] as const

export type Level = (typeof LEVELS)[number]

export function levelFor(points: number): Level {
  return LEVELS.findLast((level) => points >= level.min) ?? LEVELS[0]
}

export function nextLevel(points: number): { level: Level; pointsToGo: number } | null {
  const level = LEVELS.find((l) => l.min > points)
  return level ? { level, pointsToGo: level.min - points } : null
}

/** Rewards the backend applies today (StudentService.java). */
export const POINTS = { lesson: 10, lessonWithBonus: 30, challenge: 50, bonusThreshold: 80 } as const
