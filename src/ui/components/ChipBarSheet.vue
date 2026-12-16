<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { useServices } from '@/app/providers'
import AppIcon from '@/ui/components/AppIcon.vue'
import AppSwitch from '@/ui/components/AppSwitch.vue'
import BottomSheet from '@/ui/components/BottomSheet.vue'
import IconButton from '@/ui/components/IconButton.vue'
import { useDictList } from '@/ui/composables/use-dict'
import { showToast } from '@/ui/composables/use-toast'
import {
  addStatusChip,
  moveChip,
  normalizeChipBar,
  removeChip,
  setChipVisible,
} from '@/domain/chips'
import { errorMessage } from '@/ui/lib/errors'
import type { ChipBarItem, Settings } from '@/domain/types'

const FIXED_LABELS: Record<string, string> = {
  all: '全部',
  past: '已开演',
  upcoming: '待开演',
  pending: '未开售',
  favorites: '收藏夹',
}

const props = defineProps<{
  open: boolean
  settings: Settings
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  'update:settings': [value: Settings]
}>()

const services = useServices()
const { items: statusItems } = useDictList('showStatus', { includeHidden: true })
const chipBar = ref<ChipBarItem[]>(normalizeChipBar(props.settings.chipBar))

watch(
  () => props.open,
  (open) => {
    if (open) {
      chipBar.value = normalizeChipBar(props.settings.chipBar)
    }
  },
)

function labelOf(item: ChipBarItem): string {
  if (item.kind === 'status' && item.statusEnumId) {
    return statusItems.value.find((status) => status.id === item.statusEnumId)?.label ?? '已删除项'
  }
  return FIXED_LABELS[item.key] ?? item.key
}

const rows = computed(() => chipBar.value.map((item) => ({ item, label: labelOf(item) })))
const addableStatuses = computed(() =>
  statusItems.value.filter(
    (status) =>
      !chipBar.value.some((item) => item.kind === 'status' && item.statusEnumId === status.id),
  ),
)

async function apply(next: ChipBarItem[]): Promise<void> {
  chipBar.value = normalizeChipBar(next)
  try {
    await services.settings.patch({ chipBar: chipBar.value })
    emit('update:settings', { ...props.settings, chipBar: chipBar.value })
  } catch (err) {
    showToast(errorMessage(err, '保存失败'), 'error')
  }
}

function toggleVisible(item: ChipBarItem, visible: boolean): void {
  void apply(setChipVisible(chipBar.value, item.key, visible))
}

function move(item: ChipBarItem, direction: 'up' | 'down'): void {
  void apply(moveChip(chipBar.value, item.key, direction))
}

function removeItem(item: ChipBarItem): void {
  void apply(removeChip(chipBar.value, item.key))
}

function addStatus(statusEnumId: string): void {
  void apply(addStatusChip(chipBar.value, statusEnumId))
}
</script>

<template>
  <BottomSheet
    :open="open"
    title="快捷状态条配置"
    @update:open="(value) => emit('update:open', value)"
  >
    <div class="flex flex-col gap-4 pb-2">
      <p class="text-xs leading-relaxed text-muted-foreground">
        勾选要显示在首页的快捷状态条，并可用上移 / 下移调整顺序。
      </p>

      <ul class="flex flex-col gap-1.5">
        <li
          v-for="(row, index) in rows"
          :key="row.item.key"
          class="flex items-center gap-1 rounded-xl bg-secondary/70 py-1 pr-1 pl-3"
        >
          <span class="min-w-0 flex-1 truncate text-sm font-medium">{{ row.label }}</span>
          <IconButton
            icon="arrow-up"
            :label="`上移 ${row.label}`"
            size="sm"
            :disabled="index === 0"
            @click="move(row.item, 'up')"
          />
          <IconButton
            icon="arrow-down"
            :label="`下移 ${row.label}`"
            size="sm"
            :disabled="index === rows.length - 1"
            @click="move(row.item, 'down')"
          />
          <AppSwitch
            :model-value="row.item.visible"
            :label="`显示 ${row.label}`"
            @update:model-value="(value) => toggleVisible(row.item, value)"
          />
          <IconButton
            v-if="row.item.kind === 'status'"
            icon="trash"
            :label="`移除 ${row.label}`"
            variant="danger"
            size="sm"
            @click="removeItem(row.item)"
          />
        </li>
      </ul>

      <section v-if="addableStatuses.length > 0" class="flex flex-col gap-2">
        <h3 class="text-sm font-semibold">从演出状态添加</h3>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="status in addableStatuses"
            :key="status.id"
            type="button"
            class="flex min-h-11 items-center gap-1.5 rounded-xl bg-secondary px-3 text-sm font-medium text-secondary-foreground active:bg-secondary/70"
            :aria-label="`添加 ${status.label}`"
            @click="addStatus(status.id)"
          >
            <AppIcon name="plus" class="text-xs" />
            {{ status.label }}
          </button>
        </div>
        <p class="text-xs text-muted-foreground">
          自定义演出状态可在「演出状态」选择弹层中新建与管理。
        </p>
      </section>

      <button
        type="button"
        class="min-h-11 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground"
        @click="emit('update:open', false)"
      >
        完成
      </button>
    </div>
  </BottomSheet>
</template>
