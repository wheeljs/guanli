<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import AppIcon from '@/ui/components/AppIcon.vue'
import BottomSheet from '@/ui/components/BottomSheet.vue'
import ChipGroup from '@/ui/components/ChipGroup.vue'
import { listChapters, reusableSetlistSources } from '@/domain/setlist'
import { formatWallLabel } from '@/ui/lib/format'
import type { ChipOption } from '@/ui/components/chip-option'
import type { Show } from '@/domain/types'

const props = defineProps<{
  open: boolean
  shows: Show[]
  excludeShowId: string | null
  loading: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  submit: [payload: { source: Show; mode: 'append' | 'replace' }]
}>()

const modeOptions: ChipOption[] = [
  { value: 'append', label: '追加到当前歌单' },
  { value: 'replace', label: '覆盖当前歌单' },
]

const selectedSourceId = ref<string | null>(null)
const mode = ref<'append' | 'replace'>('append')
const error = ref<string | null>(null)

const sources = computed(() =>
  reusableSetlistSources(props.shows, props.excludeShowId ?? undefined),
)
const selectedSource = computed(
  () => sources.value.find((show) => show.id === selectedSourceId.value) ?? null,
)

watch(
  () => props.open,
  (open) => {
    if (!open) {
      return
    }
    selectedSourceId.value = null
    mode.value = 'append'
    error.value = null
  },
)

function setMode(value: string | number): void {
  mode.value = value === 'replace' ? 'replace' : 'append'
  error.value = null
}

function close(): void {
  emit('update:open', false)
}

function confirm(): void {
  const source = selectedSource.value
  if (!source) {
    error.value = '请选择要复用的来源演出'
    return
  }
  emit('submit', { source, mode: mode.value })
  emit('update:open', false)
}
</script>

<template>
  <BottomSheet
    :open="open"
    title="复用歌单"
    description="从本机已有演出复制其章节与歌曲，不会修改来源演出"
    @update:open="emit('update:open', $event)"
  >
    <div class="flex flex-col gap-4 pb-2">
      <p v-if="loading" role="status" class="py-8 text-center text-sm text-muted-foreground">
        正在读取已有演出…
      </p>

      <div
        v-else-if="sources.length === 0"
        class="flex flex-col items-center gap-1 rounded-2xl bg-secondary/60 px-4 py-8 text-center"
      >
        <p class="text-sm font-medium">还没有可复用的歌单</p>
        <p class="text-xs text-muted-foreground">其他演出添加歌单后，可在这里复用其章节与歌曲。</p>
      </div>

      <template v-else>
        <div class="flex flex-col gap-1.5">
          <span class="text-sm font-medium">来源演出</span>
          <ul class="flex max-h-64 flex-col gap-1 overflow-y-auto">
            <li v-for="show in sources" :key="show.id">
              <button
                type="button"
                :aria-pressed="selectedSourceId === show.id"
                class="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-left active:bg-secondary"
                :class="selectedSourceId === show.id ? 'bg-brand-soft' : ''"
                @click="selectedSourceId = show.id"
              >
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm font-medium">{{ show.title }}</span>
                  <span class="block text-xs text-muted-foreground">
                    {{ formatWallLabel(show.startAt, '时间待定') }} ·
                    {{ show.setlist.songs.length }} 首 · {{ listChapters(show.setlist).length }} 章
                  </span>
                </span>
                <AppIcon
                  v-if="selectedSourceId === show.id"
                  name="check"
                  class="shrink-0 text-xs text-primary"
                />
              </button>
            </li>
          </ul>
        </div>

        <div class="flex flex-col gap-1.5">
          <span class="text-sm font-medium">复用方式</span>
          <ChipGroup
            :model-value="mode"
            :options="modeOptions"
            group-label="复用方式"
            @update:model-value="setMode"
          />
          <p
            class="text-xs leading-relaxed"
            :class="mode === 'replace' ? 'text-destructive' : 'text-muted-foreground'"
          >
            {{
              mode === 'replace'
                ? '覆盖：清空当前歌单（含章节与歌曲），完全替换为来源歌单。'
                : '追加：保留当前歌单，把来源歌单的章节与歌曲追加到末尾。'
            }}
          </p>
        </div>

        <p v-if="error" class="text-xs text-destructive" role="alert">{{ error }}</p>

        <div
          class="sticky bottom-0 -mx-4 flex items-center gap-3 border-t border-border/60 bg-card px-4 pt-3 pb-1"
        >
          <button
            type="button"
            class="min-h-11 flex-1 rounded-xl bg-secondary px-4 text-sm font-medium text-secondary-foreground active:bg-secondary/70"
            @click="close"
          >
            取消
          </button>
          <button
            type="button"
            class="min-h-11 flex-1 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
            :disabled="!selectedSource"
            @click="confirm"
          >
            确认复用
          </button>
        </div>
      </template>
    </div>
  </BottomSheet>
</template>
