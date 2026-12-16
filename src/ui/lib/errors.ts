import { isAppError } from '@/data/ports/errors'
import type { AppError } from '@/data/ports/errors'

/** 把任意异常转成可展示的提示文案 */
export function errorMessage(error: unknown, fallback = '操作失败，请重试'): string {
  if (isAppError(error)) {
    return error.message
  }
  if (error instanceof Error && error.message) {
    return error.message
  }
  return fallback
}

export function assertAppError(error: unknown): error is AppError {
  return isAppError(error)
}
