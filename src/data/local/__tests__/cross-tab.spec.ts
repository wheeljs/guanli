import { describe, expect, it, vi } from 'vitest'

import { createCrossTabNotifier, type BroadcastChannelLike } from '@/data/local/cross-tab'

class FakeChannel implements BroadcastChannelLike {
  closed = false
  private readonly handlers = new Set<() => void>()
  private readonly name: string
  private readonly hub: Map<string, Set<FakeChannel>>

  constructor(name: string, hub: Map<string, Set<FakeChannel>>) {
    this.name = name
    this.hub = hub
    let group = hub.get(name)
    if (!group) {
      group = new Set()
      hub.set(name, group)
    }
    group.add(this)
  }

  postMessage(): void {
    if (this.closed) {
      throw new Error('通道已关闭')
    }
    const group = this.hub.get(this.name)
    if (!group) {
      return
    }
    for (const channel of [...group]) {
      if (channel === this || channel.closed) {
        continue
      }
      for (const handler of [...channel.handlers]) {
        handler()
      }
    }
  }

  addEventListener(_type: 'message', listener: () => void): void {
    this.handlers.add(listener)
  }

  removeEventListener(_type: 'message', listener: () => void): void {
    this.handlers.delete(listener)
  }

  close(): void {
    this.closed = true
    this.handlers.clear()
  }
}

function createHub(): (name: string) => BroadcastChannelLike {
  const hub = new Map<string, Set<FakeChannel>>()
  return (name) => new FakeChannel(name, hub)
}

describe('createCrossTabNotifier', () => {
  it('通知只送达同频道的其他标签页', () => {
    const createChannel = createHub()
    const tabA = createCrossTabNotifier({ channelName: 'test', createChannel })
    const tabB = createCrossTabNotifier({ channelName: 'test', createChannel })
    const listenerA = vi.fn()
    const listenerB = vi.fn()
    tabA.subscribe(listenerA)
    tabB.subscribe(listenerB)

    tabA.notify()
    expect(listenerB).toHaveBeenCalledTimes(1)
    expect(listenerA).not.toHaveBeenCalled()
  })

  it('取消订阅或关闭通道后不再收到通知', () => {
    const createChannel = createHub()
    const tabA = createCrossTabNotifier({ channelName: 'test', createChannel })
    const tabB = createCrossTabNotifier({ channelName: 'test', createChannel })
    const listenerB = vi.fn()
    const unsubscribe = tabB.subscribe(listenerB)

    tabA.notify()
    expect(listenerB).toHaveBeenCalledTimes(1)

    unsubscribe()
    tabA.notify()
    expect(listenerB).toHaveBeenCalledTimes(1)

    tabB.subscribe(listenerB)
    tabB.close()
    tabA.notify()
    expect(listenerB).toHaveBeenCalledTimes(1)
  })

  it('环境不支持 BroadcastChannel 时降级为空实现', () => {
    const notifier = createCrossTabNotifier({ createChannel: () => null })
    const listener = vi.fn()
    const unsubscribe = notifier.subscribe(listener)
    expect(() => notifier.notify()).not.toThrow()
    expect(() => unsubscribe()).not.toThrow()
    expect(() => notifier.close()).not.toThrow()
    expect(listener).not.toHaveBeenCalled()
  })
})
