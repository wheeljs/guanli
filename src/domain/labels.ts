import { ENUM_LABEL_MAX_LENGTH } from './constants'

/**
 * 枚举 / 艺人名称归一化（ensure 判重前的唯一入口）：
 * 全角字母 / 数字 / 空格转半角（保留中文全角标点原样，如“（）”），
 * 连续空白压成一个空格、去首尾空白。
 */
export function normalizeLabel(raw: string): string {
  return raw
    .replace(/[\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
    )
    .replace(/[\u3000\s]+/g, ' ')
    .trim()
}

export function isValidLabelLength(label: string): boolean {
  return label.length > 0 && label.length <= ENUM_LABEL_MAX_LENGTH
}
