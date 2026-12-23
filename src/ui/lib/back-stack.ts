/**
 * 覆盖层（弹层 / 对话框 / 菜单）的返回键处理栈。
 * 栈顶优先：Android 返回键触发时先关闭最上层覆盖层，全部关闭后才走页面返回或退出应用。
 */
type BackHandler = () => void

const handlers: BackHandler[] = []

export function registerBackHandler(handler: BackHandler): () => void {
  handlers.push(handler)
  let registered = true
  return () => {
    if (!registered) {
      return
    }
    registered = false
    const index = handlers.lastIndexOf(handler)
    if (index >= 0) {
      handlers.splice(index, 1)
    }
  }
}

/** 若存在覆盖层则消费本次返回（关闭最上层）并返回 true */
export function consumeBackHandler(): boolean {
  const handler = handlers[handlers.length - 1]
  if (!handler) {
    return false
  }
  handler()
  return true
}

/** 仅供测试使用 */
export function resetBackHandlers(): void {
  handlers.length = 0
}
