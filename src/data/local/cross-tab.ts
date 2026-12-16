const CHANNEL_NAME = 'guanli:data-changed'

export interface BroadcastChannelLike {
  postMessage(message: unknown): void
  addEventListener(type: 'message', listener: () => void): void
  removeEventListener(type: 'message', listener: () => void): void
  close(): void
}

/** 跨标签页“数据已变更”通知（基于 BroadcastChannel；不支持的环境静默降级） */
export interface CrossTabNotifier {
  /** 本标签页写入提交后调用，通知其他标签页 */
  notify(): void
  /** 订阅其他标签页发来的通知；返回取消订阅函数 */
  subscribe(listener: () => void): () => void
  close(): void
}

export interface CrossTabNotifierOptions {
  channelName?: string
  /** 测试注入；返回 null 表示当前环境不支持跨标签页通知 */
  createChannel?: (name: string) => BroadcastChannelLike | null
}

export function createCrossTabNotifier(options: CrossTabNotifierOptions = {}): CrossTabNotifier {
  const name = options.channelName ?? CHANNEL_NAME
  let channel: BroadcastChannelLike | null
  if (options.createChannel) {
    channel = options.createChannel(name)
  } else if (typeof BroadcastChannel === 'function') {
    channel = new BroadcastChannel(name)
  } else {
    channel = null
  }

  if (!channel) {
    return {
      notify: () => undefined,
      subscribe: () => () => undefined,
      close: () => undefined,
    }
  }

  const active = channel
  return {
    notify() {
      try {
        active.postMessage({ type: 'data-changed' })
      } catch {
        // 通道已关闭或环境异常时忽略通知失败
      }
    },
    subscribe(listener) {
      const handler = (): void => listener()
      active.addEventListener('message', handler)
      return () => active.removeEventListener('message', handler)
    },
    close() {
      try {
        active.close()
      } catch {
        // 忽略关闭异常
      }
    },
  }
}
