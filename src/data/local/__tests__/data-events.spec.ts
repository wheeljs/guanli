import { afterEach, describe, expect, it, vi } from 'vitest'

import { cleanupLayers, createShow, createTestLayer } from './helpers'
import type { CrossTabNotifier } from '@/data/local/cross-tab'

/** 两个标签页连接同一个 IndexedDB 库名；内存总线只把通知送给其他标签页 */
class InMemoryCrossTabBus {
  private readonly tabs = new Map<symbol, { listener: (() => void) | null; closed: boolean }>()

  notifier(): CrossTabNotifier {
    const id = Symbol('tab')
    this.tabs.set(id, { listener: null, closed: false })
    return {
      notify: () => {
        for (const [targetId, tab] of this.tabs) {
          if (targetId !== id && !tab.closed) {
            tab.listener?.()
          }
        }
      },
      subscribe: (listener) => {
        const tab = this.tabs.get(id)
        if (tab) {
          tab.listener = listener
        }
        return () => {
          const current = this.tabs.get(id)
          if (current) {
            current.listener = null
          }
        }
      },
      close: () => {
        const tab = this.tabs.get(id)
        if (tab) {
          tab.closed = true
          tab.listener = null
        }
      },
    }
  }
}

async function waitUntil(check: () => boolean | Promise<boolean>, timeoutMs = 3000): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (await check()) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error('等待条件超时')
}

afterEach(cleanupLayers)

describe('本地数据层跨标签页数据变更', () => {
  it('其他标签页修改字典后刷新本地缓存并通知数据变化', async () => {
    const dbName = `test-guanli-xtab-dict-${Date.now()}`
    const bus = new InMemoryCrossTabBus()
    const tabA = await createTestLayer({ dbName, crossTabNotifier: bus.notifier() })
    const tabB = await createTestLayer({ dbName, crossTabNotifier: bus.notifier() })

    const [created] = await tabA.dict.ensure('showStatus', ['巡演限定'])
    expect(created).toBeDefined()
    const before = (await tabB.dict.list('showStatus')).find((item) => item.id === created?.id)
    expect(before?.label).toBe('巡演限定')

    const changed = vi.fn()
    tabB.events.onDataChanged(changed)
    if (created) {
      await tabA.dict.update('showStatus', created.id, { label: '改名后的状态' })
    }

    await waitUntil(async () => {
      const after = (await tabB.dict.list('showStatus')).find((item) => item.id === created?.id)
      return changed.mock.calls.length > 0 && after?.label === '改名后的状态'
    })
  })

  it('其他标签页写入演出后通知数据变化', async () => {
    const dbName = `test-guanli-xtab-show-${Date.now()}`
    const bus = new InMemoryCrossTabBus()
    const tabA = await createTestLayer({ dbName, crossTabNotifier: bus.notifier() })
    const show = await createShow(tabA, { title: '跨标签页演出' })
    const tabB = await createTestLayer({ dbName, crossTabNotifier: bus.notifier() })

    const changed = vi.fn()
    tabB.events.onDataChanged(changed)
    await tabA.shows.update(show.id, { title: '另一页改过的演出' })

    await waitUntil(async () => {
      const latest = await tabB.shows.get(show.id)
      return changed.mock.calls.length > 0 && latest?.title === '另一页改过的演出'
    })
  })
})
