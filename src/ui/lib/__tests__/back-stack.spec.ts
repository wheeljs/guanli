import { afterEach, describe, expect, it, vi } from 'vitest'

import { consumeBackHandler, registerBackHandler, resetBackHandlers } from '@/ui/lib/back-stack'

afterEach(() => {
  resetBackHandlers()
})

describe('覆盖层返回键栈', () => {
  it('无覆盖层时返回 false；栈顶处理优先并可注销', () => {
    expect(consumeBackHandler()).toBe(false)

    const first = vi.fn()
    const second = vi.fn()
    const offFirst = registerBackHandler(first)
    const offSecond = registerBackHandler(second)

    expect(consumeBackHandler()).toBe(true)
    expect(second).toHaveBeenCalledTimes(1)
    expect(first).not.toHaveBeenCalled()

    offSecond()
    expect(consumeBackHandler()).toBe(true)
    expect(first).toHaveBeenCalledTimes(1)

    offFirst()
    expect(consumeBackHandler()).toBe(false)
    // 重复注销安全
    offFirst()
  })
})
