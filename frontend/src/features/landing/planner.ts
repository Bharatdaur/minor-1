import { LEVELS, POINTS } from '../progress/levels'

export const weeklyPoints = (lessons: number, challenges: number) =>
  lessons * POINTS.lessonWithBonus + challenges * POINTS.challenge

/** Weeks to reach each level above the first, or null if nothing is planned. */
export function weeksToLevels(pointsPerWeek: number) {
  return LEVELS.slice(1).map((level) => ({
    level,
    weeks: pointsPerWeek > 0 ? Math.ceil(level.min / pointsPerWeek) : null,
  }))
}
