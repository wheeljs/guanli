import { AppError } from '@/data/ports/errors'
import type { MediaKind } from '@/data/ports/media'

export interface CompressedImage {
  blob: Blob
  mime: string
  width: number
  height: number
}

/** 压缩目标：封面长边 ≤1600，座位图长边 ≤2048 */
export const MEDIA_MAX_EDGE: Record<MediaKind, number> = {
  cover: 1600,
  seatMap: 2048,
}

export const IMAGE_QUALITY = 0.8

interface DecodedImage {
  source: CanvasImageSource
  width: number
  height: number
  release: () => void
}

async function decodeWithImageBitmap(file: Blob): Promise<DecodedImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  return {
    source: bitmap,
    width: bitmap.width,
    height: bitmap.height,
    release: () => bitmap.close(),
  }
}

function decodeWithImageElement(file: Blob): Promise<DecodedImage> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        release: () => {},
      })
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new AppError('validation', '无法解析图片，请更换图片后重试'))
    }
    img.src = url
  })
}

async function decodeImage(file: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await decodeWithImageBitmap(file)
    } catch {
      // 某些旧浏览器不支持带选项的 createImageBitmap / 特定格式，退回 <img> 解码
    }
  }
  return decodeWithImageElement(file)
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality)
  })
}

/**
 * 浏览器端图片压缩：按长边限制等比缩放，优先输出 WebP q0.8；浏览器不支持 WebP 编码时回退 JPEG q0.8。
 * 解码或压缩失败明确抛错（不能静默存原图，避免同步流量失控）。
 */
export async function compressImage(file: Blob, kind: MediaKind): Promise<CompressedImage> {
  const decoded = await decodeImage(file)
  try {
    if (decoded.width <= 0 || decoded.height <= 0) {
      throw new AppError('validation', '无法解析图片尺寸，请更换图片后重试')
    }
    const maxEdge = MEDIA_MAX_EDGE[kind]
    const scale = Math.min(1, maxEdge / Math.max(decoded.width, decoded.height))
    const width = Math.max(1, Math.round(decoded.width * scale))
    const height = Math.max(1, Math.round(decoded.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) {
      throw new AppError('unknown', '当前环境不支持图片压缩')
    }
    context.drawImage(decoded.source, 0, 0, width, height)

    let blob = await canvasToBlob(canvas, 'image/webp', IMAGE_QUALITY)
    let mime = 'image/webp'
    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasToBlob(canvas, 'image/jpeg', IMAGE_QUALITY)
      mime = 'image/jpeg'
    }
    if (!blob) {
      throw new AppError('validation', '图片压缩失败，请重试或更换图片')
    }
    return { blob, mime, width, height }
  } finally {
    decoded.release()
  }
}
