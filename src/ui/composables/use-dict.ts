import {
  onBeforeUnmount,
  onMounted,
  ref,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type Ref,
} from 'vue'

import { useServices } from '@/app/providers'
import type { DictItem, DictListOptions } from '@/data/ports/dict'
import type { DictName } from '@/domain/types'

/**
 * 订阅字典版本号：仅当关注的名字发生变化时递增，供 computed / watch 重算。
 * 组件不保存全局字典表，缓存与加载都留在 DictService 内部。
 */
export function useDictVersion(names: readonly DictName[]): Ref<number> {
  const { dict } = useServices()
  const version = ref(0)
  let unsubscribe: (() => void) | null = null

  onMounted(() => {
    unsubscribe = dict.onChange((changed) => {
      if (changed.some((name) => names.includes(name))) {
        version.value += 1
      }
    })
  })

  onBeforeUnmount(() => {
    unsubscribe?.()
    unsubscribe = null
  })

  return version
}

export interface UseDictListResult {
  items: Ref<DictItem[]>
  loading: Ref<boolean>
  error: Ref<string | null>
  reload: () => Promise<void>
}

/** 异步字典候选列表；options 变化或字典版本变化时自动重新加载 */
export function useDictList(
  name: DictName,
  options: MaybeRefOrGetter<DictListOptions> = {},
): UseDictListResult {
  const { dict } = useServices()
  const items = ref<DictItem[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)
  const version = useDictVersion([name])
  let sequence = 0

  async function reload(): Promise<void> {
    const current = ++sequence
    loading.value = true
    try {
      const result = await dict.list(name, toValue(options))
      if (current !== sequence) {
        return
      }
      items.value = result
      error.value = null
    } catch {
      if (current === sequence) {
        error.value = '加载失败'
      }
    } finally {
      if (current === sequence) {
        loading.value = false
      }
    }
  }

  watch(
    [() => JSON.stringify(toValue(options) ?? {}), version],
    () => {
      void reload()
    },
    { immediate: true },
  )

  return { items, loading, error, reload }
}

export interface UseDictItemResult {
  item: Ref<DictItem | undefined>
  loading: Ref<boolean>
}

/** 单点解析字典项（整条 DictItem，不止 label）；id 或字典版本变化时重算 */
export function useDictItem(
  name: DictName,
  id: MaybeRefOrGetter<string | null | undefined>,
): UseDictItemResult {
  const { dict } = useServices()
  const item = ref<DictItem | undefined>(undefined)
  const loading = ref(false)
  const version = useDictVersion([name])
  let sequence = 0

  watch(
    [() => toValue(id), version],
    async ([value]) => {
      const current = ++sequence
      if (!value) {
        item.value = undefined
        loading.value = false
        return
      }
      loading.value = true
      try {
        const result = await dict.resolve(name, value)
        if (current === sequence) {
          item.value = result
        }
      } finally {
        if (current === sequence) {
          loading.value = false
        }
      }
    },
    { immediate: true },
  )

  return { item, loading }
}
