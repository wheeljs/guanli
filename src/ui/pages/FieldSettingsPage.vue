<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import { useServices } from '@/app/providers'
import AppBar from '@/ui/components/AppBar.vue'
import AppSwitch from '@/ui/components/AppSwitch.vue'
import IconButton from '@/ui/components/IconButton.vue'
import { useDataChanged } from '@/ui/composables/use-data-events'
import { showToast } from '@/ui/composables/use-toast'
import {
  SHOW_FIELD_LABELS,
  defaultFieldConfig,
  isRequiredField,
  moveField,
  normalizeFieldConfig,
  resetFieldConfig,
  toggleField,
} from '@/domain/fields'
import { errorMessage } from '@/ui/lib/errors'
import type { ShowFieldKey } from '@/domain/fields'
import type { ShowFieldSetting, Settings } from '@/domain/types'

const services = useServices()

// 字段配置加载
const settings = ref<Settings | null>(null)
const config = ref<ShowFieldSetting[]>(defaultFieldConfig())
const loading = ref(true)

const rows = computed(() =>
  config.value.map((item) => ({
    ...item,
    label: SHOW_FIELD_LABELS[item.key],
    required: isRequiredField(item.key),
  })),
)

async function refresh(): Promise<void> {
  try {
    const loaded = await services.settings.get()
    settings.value = loaded
    config.value = normalizeFieldConfig(loaded.showFieldConfig)
  } catch {
    // 静默刷新失败保留当前展示
  }
}

onMounted(async () => {
  document.title = '页面字段配置 · 观历'
  try {
    const loaded = await services.settings.get()
    settings.value = loaded
    config.value = normalizeFieldConfig(loaded.showFieldConfig)
  } catch (err) {
    showToast(errorMessage(err, '加载设置失败'), 'error')
  } finally {
    loading.value = false
  }
})

useDataChanged(() => refresh())

// 开关、排序与重置保存
async function persist(next: ShowFieldSetting[]): Promise<void> {
  config.value = next
  try {
    await services.settings.patch({ showFieldConfig: next })
    if (settings.value) {
      settings.value = { ...settings.value, showFieldConfig: next }
    }
  } catch (err) {
    showToast(errorMessage(err, '保存失败'), 'error')
  }
}

function onToggle(key: ShowFieldKey, visible: boolean): void {
  void persist(toggleField(config.value, key, visible))
}

function onMove(key: ShowFieldKey, direction: 'up' | 'down'): void {
  void persist(moveField(config.value, key, direction))
}

function onReset(): void {
  void persist(resetFieldConfig())
}
</script>

<template>
  <div class="mx-auto flex min-h-dvh w-full max-w-md flex-col">
    <AppBar title="页面字段配置" fallback-to="/">
      <template #actions>
        <IconButton icon="rotate-left" label="重置字段" variant="plain" @click="onReset" />
      </template>
    </AppBar>

    <main class="flex-1 px-4 pt-3 pb-10">
      <div class="mb-3 flex items-start justify-between gap-3">
        <p class="text-xs leading-relaxed text-muted-foreground">
          作用于新建 /
          编辑页与详情页的字段展示与顺序。必填核心字段（名称、时间、城市、场馆、类型）不可隐藏。
        </p>
      </div>

      <p v-if="loading" role="status" class="py-16 text-center text-sm text-muted-foreground">
        正在加载…
      </p>

      <ul v-else class="flex flex-col gap-1.5">
        <li
          v-for="(row, index) in rows"
          :key="row.key"
          class="flex items-center gap-1 rounded-xl bg-surface py-1 pr-1 pl-4"
        >
          <span
            class="min-w-0 flex-1 truncate text-sm"
            :class="row.visible ? '' : 'text-muted-foreground'"
          >
            {{ row.label }}
            <span v-if="row.required" class="ml-1 text-[10px] text-muted-foreground">必填</span>
          </span>
          <IconButton
            icon="arrow-up"
            :label="`上移 ${row.label}`"
            size="sm"
            :disabled="index === 0"
            @click="onMove(row.key, 'up')"
          />
          <IconButton
            icon="arrow-down"
            :label="`下移 ${row.label}`"
            size="sm"
            :disabled="index === rows.length - 1"
            @click="onMove(row.key, 'down')"
          />
          <AppSwitch
            :model-value="row.visible"
            :disabled="row.required"
            :label="`显示 ${row.label}`"
            @update:model-value="(value) => onToggle(row.key, value)"
          />
        </li>
      </ul>
    </main>
  </div>
</template>
