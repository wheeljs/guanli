import { onBeforeUnmount, onMounted } from 'vue'

import { useServices } from '@/app/providers'

/**
 * 订阅外部数据变化（其他标签页写入、同步合并、导入等）。
 * 页面应在回调里静默重新拉取当前视图；正在填写的表单页不要订阅，避免覆盖草稿。
 */
export function useDataChanged(callback: () => void | Promise<void>): void {
  const { events } = useServices()
  let unsubscribe: (() => void) | null = null

  onMounted(() => {
    unsubscribe = events.onDataChanged(() => {
      void callback()
    })
  })

  onBeforeUnmount(() => {
    unsubscribe?.()
    unsubscribe = null
  })
}
