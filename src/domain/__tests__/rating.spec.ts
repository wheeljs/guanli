import { describe, expect, it } from 'vitest'

import {
  RATING_MAX_HALF_STARS,
  formatHalfStars,
  halfStarsToStars,
  isValidHalfStars,
  starsToHalfStars,
} from '../rating'

describe('rating', () => {
  it('半星与星级互转', () => {
    expect(RATING_MAX_HALF_STARS).toBe(10)
    expect(halfStarsToStars(0)).toBe(0)
    expect(halfStarsToStars(9)).toBe(4.5)
    expect(halfStarsToStars(10)).toBe(5)
    expect(starsToHalfStars(4.5)).toBe(9)
    expect(starsToHalfStars(0)).toBe(0)
    expect(starsToHalfStars(5)).toBe(10)
    expect(starsToHalfStars(4.26)).toBe(9)
    expect(starsToHalfStars(4.24)).toBe(8)
    expect(starsToHalfStars(-0.5)).toBeNull()
    expect(starsToHalfStars(5.1)).toBeNull()
    expect(starsToHalfStars(Number.NaN)).toBeNull()
  })

  it('格式化与合法性', () => {
    expect(formatHalfStars(9)).toBe('4.5')
    expect(formatHalfStars(10)).toBe('5')
    expect(formatHalfStars(null)).toBe('')
    expect(formatHalfStars(undefined)).toBe('')
    expect(isValidHalfStars(0)).toBe(true)
    expect(isValidHalfStars(10)).toBe(true)
    expect(isValidHalfStars(11)).toBe(false)
    expect(isValidHalfStars(-1)).toBe(false)
    expect(isValidHalfStars(4.5)).toBe(false)
  })
})
