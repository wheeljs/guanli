import { getColor } from 'colorthief'

const HEX_RE = /^#[0-9a-f]{6}$/

export function normalizeHexColor(value: string): string | null {
  const normalized = value.trim().toLowerCase()
  if (HEX_RE.test(normalized)) {
    return normalized
  }
  if (/^[0-9a-f]{6}$/.test(normalized)) {
    return `#${normalized}`
  }
  return null
}

function parseHex(hex: string): { r: number; g: number; b: number } {
  const normalized = normalizeHexColor(hex) ?? '#000000'
  return {
    r: Number.parseInt(normalized.slice(1, 3), 16),
    g: Number.parseInt(normalized.slice(3, 5), 16),
    b: Number.parseInt(normalized.slice(5, 7), 16),
  }
}

function channelHex(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, '0')
}

function relativeLuminance(hex: string): number {
  const { r, g, b } = parseHex(hex)
  const linear = (channel: number): number => {
    const s = channel / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

/** 根据主色生成渐变结束色：深色略微提亮，其他颜色略微压暗 */
export function gradientEndColor(hex: string): string {
  const { r, g, b } = parseHex(hex)
  const factor = relativeLuminance(hex) < 0.12 ? 1.22 : 0.82
  return `#${channelHex(r * factor)}${channelHex(g * factor)}${channelHex(b * factor)}`
}

/** 按 WCAG 对比度选择可读的字体色（白 / 深色） */
export function readableTextColor(hex: string): '#ffffff' | '#1a1a1e' {
  const background = relativeLuminance(hex)
  const whiteContrast = 1.05 / (background + 0.05)
  const darkContrast = (background + 0.05) / (relativeLuminance('#1a1a1e') + 0.05)
  return whiteContrast >= darkContrast ? '#ffffff' : '#1a1a1e'
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('封面图片加载失败'))
    image.src = url
  })
}

/** 读取封面图片的主要背景色（基于 Color Thief 主色提取） */
export async function extractCoverPrimaryColor(blob: Blob): Promise<string> {
  const url = URL.createObjectURL(blob)
  try {
    const image = await loadImage(url)
    const color = await getColor(image)
    const hex = color ? normalizeHexColor(color.hex()) : null
    if (!hex) {
      throw new Error('未能识别封面主色')
    }
    return hex
  } finally {
    URL.revokeObjectURL(url)
  }
}
