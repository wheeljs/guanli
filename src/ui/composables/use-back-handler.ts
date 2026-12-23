import { onScopeDispose, watch } from 'vue'

import { registerBackHandler } from '@/ui/lib/back-stack'

/** 覆盖层激活期间注册返回键处理，关闭或组件卸载时自动注销 */
export function useBackHandler(active: () => boolean, handler: () => void): void {
  let unregister: (() => void) | null = null

  watch(
    active,
    (isActive) => {
      if (isActive) {
        if (!unregister) {
          unregister = registerBackHandler(handler)
        }
      } else {
        unregister?.()
        unregister = null
      }
    },
    { immediate: true, flush: 'sync' },
  )

  onScopeDispose(() => {
    unregister?.()
    unregister = null
  })
}
