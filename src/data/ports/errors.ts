export type AppErrorCode =
  'network' | 'auth' | 'precondition' | 'quota' | 'notFound' | 'validation' | 'unknown'

/** 统一错误类型：UI 按 code 给提示；跨端口 / 适配器 / 同步层抛出 */
export class AppError extends Error {
  readonly code: AppErrorCode

  constructor(code: AppErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'AppError'
    this.code = code
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error
  }
  if (error instanceof Error) {
    return new AppError('unknown', error.message, { cause: error })
  }
  return new AppError('unknown', String(error), { cause: error })
}
