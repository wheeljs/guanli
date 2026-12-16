import { describe, expect, it } from 'vitest'

import { router } from '@/app/router'

describe('router', () => {
  it('按路由 meta 设置页面标题，首页不重复拼接应用名', async () => {
    await router.push('/')
    await router.isReady()
    expect(document.title).toBe('观历')

    await router.push('/trash')
    expect(document.title).toBe('回收站 · 观历')
  })
})
