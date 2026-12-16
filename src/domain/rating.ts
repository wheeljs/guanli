/** 评分：0–5 星、0.5 星步进，存储为 0..10 的整数半星 */
export const RATING_MAX_HALF_STARS = 10

export function halfStarsToStars(halfStars: number): number {
  return halfStars / 2
}

/** 星级（0–5）转半星整数（四舍五入到最近的 0.5 星），越界返回 null */
export function starsToHalfStars(stars: number): number | null {
  if (!Number.isFinite(stars) || stars < 0 || stars > 5) {
    return null
  }
  return Math.round(stars * 2)
}

/** 展示文本：“4.5”，空值返回空串 */
export function formatHalfStars(halfStars: number | null | undefined): string {
  if (halfStars === null || halfStars === undefined) {
    return ''
  }
  if (!Number.isFinite(halfStars)) {
    return ''
  }
  return String(halfStars / 2)
}

export function isValidHalfStars(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= RATING_MAX_HALF_STARS
}
