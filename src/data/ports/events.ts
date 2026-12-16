/**
 * 数据变更事件端口：跨标签页写入、同步合并、导入完成后通知 UI 重新拉取当前页数据。
 * 只传递“数据可能已变化”的信号，不携带数据副本；订阅回调内应做静默刷新。
 */
export interface DataEvents {
  /** 订阅数据变化；返回取消订阅函数 */
  onDataChanged(listener: () => void): () => void
}
