import { ENUM_LABEL_MAX_LENGTH } from './constants'

/**
 * 枚举 / 艺人名称归一化（ensure 判重前的唯一入口）：
 * NFKC 全半角统一（全角字母数字转半角）、连续空白压成一个空格、去首尾空白。
 */
export function normalizeLabel(raw: string): string {
  return raw.normalize('NFKC').replace(/\s+/g, ' ').trim()
}

export function isValidLabelLength(label: string): boolean {
  return label.length > 0 && label.length <= ENUM_LABEL_MAX_LENGTH
}
