import { onBeforeUnmount, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'

import { useServices } from '@/app/providers'

export interface UseMediaUrlResult {
  url: Ref<string | null>
  loading: Ref<boolean>
}

/** 按内容哈希异步读取图片二进制并生成本地对象 URL；卸载或哈希变化时自动回收 */
export function useMediaUrl(hash: MaybeRefOrGetter<string | null | undefined>): UseMediaUrlResult {
  const { media } = useServices()
  const url = ref<string | null>(null)
  const loading = ref(false)
  let currentUrl: string | null = null
  let sequence = 0

  function revoke(): void {
    if (currentUrl && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(currentUrl)
    }
    currentUrl = null
    url.value = null
  }

  watch(
    () => toValue(hash) ?? null,
    async (value) => {
      const current = ++sequence
      revoke()
      if (!value) {
        loading.value = false
        return
      }
      loading.value = true
      try {
        const blob = await media.get(value)
        if (current !== sequence) {
          return
        }
        if (blob && typeof URL.createObjectURL === 'function') {
          currentUrl = URL.createObjectURL(blob)
          url.value = currentUrl
        }
      } catch {
        if (current === sequence) {
          url.value = null
        }
      } finally {
        if (current === sequence) {
          loading.value = false
        }
      }
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    sequence += 1
    revoke()
  })

  return { url, loading }
}
