import type { DataEvents } from '@/data/ports/events'

/** 本地数据事件：把“数据已变化”分发给当前标签页的 UI 订阅者 */
export class LocalDataEvents implements DataEvents {
  private readonly listeners = new Set<() => void>()

  onDataChanged(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  notify(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener()
      } catch {
        // 单个订阅者异常不影响其他订阅者
      }
    }
  }
}
