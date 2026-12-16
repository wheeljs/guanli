<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import AppIcon from '@/ui/components/AppIcon.vue'
import BottomSheet from '@/ui/components/BottomSheet.vue'
import { buildSongLibrary, type SongLibraryEntry } from '@/domain/setlist'
import type { Show } from '@/domain/types'

const props = defineProps<{
  open: boolean
  shows: Show[]
  loading: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  submit: [entries: SongLibraryEntry[]]
}>()

const keyword = ref('')
const selectedTitles = ref<string[]>([])
const error = ref<string | null>(null)

const library = computed(() => buildSongLibrary(props.shows))
const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) {
    return library.value
  }
  return library.value.filter(
    (entry) =>
      entry.title.toLowerCase().includes(kw) ||
      entry.singers.some((singer) => singer.toLowerCase().includes(kw)),
  )
})

watch(
  () => props.open,
  (open) => {
    if (!open) {
      return
    }
    keyword.value = ''
    selectedTitles.value = []
    error.value = null
  },
)

function toggleEntry(title: string): void {
  if (selectedTitles.value.includes(title)) {
    selectedTitles.value = selectedTitles.value.filter((entry) => entry !== title)
  } else {
    selectedTitles.value = [...selectedTitles.value, title]
  }
}

function close(): void {
  emit('update:open', false)
}

function confirm(): void {
  if (selectedTitles.value.length === 0) {
    error.value = '请至少选择一首歌曲'
    return
  }
  const entries = library.value.filter((entry) => selectedTitles.value.includes(entry.title))
  emit('submit', entries)
  emit('update:open', false)
}
</script>

<template>
  <BottomSheet
    :open="open"
    title="复用歌曲"
    description="从全库歌曲候选中多选追加到未分配区；歌名按出现次数排序"
    @update:open="emit('update:open', $event)"
  >
    <div class="flex flex-col gap-3 pb-2">
      <p v-if="loading" role="status" class="py-8 text-center text-sm text-muted-foreground">
        正在读取已有歌曲…
      </p>

      <div
        v-else-if="library.length === 0"
        class="flex flex-col items-center gap-1 rounded-2xl bg-secondary/60 px-4 py-8 text-center"
      >
        <p class="text-sm font-medium">还没有可复用的歌曲</p>
        <p class="text-xs text-muted-foreground">
          其他演出的歌单里录入歌曲后，会按歌名聚合在这里。
        </p>
      </div>

      <template v-else>
        <div class="flex items-center gap-2 rounded-xl bg-secondary px-3">
          <AppIcon name="magnifying-glass" class="text-sm text-muted-foreground" />
          <input
            v-model="keyword"
            type="text"
            aria-label="搜索歌曲或歌手"
            placeholder="搜索歌曲或歌手"
            class="min-h-11 min-w-0 flex-1 bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        </div>

        <div class="flex items-center justify-between gap-2">
          <span class="text-xs text-muted-foreground">
            已选 {{ selectedTitles.length }} / 共 {{ library.length }} 首
          </span>
          <button
            v-if="selectedTitles.length > 0"
            type="button"
            class="min-h-9 shrink-0 rounded-lg px-2 text-xs font-medium text-primary active:bg-brand-soft"
            @click="selectedTitles = []"
          >
            清空已选
          </button>
        </div>

        <ul v-if="filtered.length > 0" class="flex max-h-72 flex-col gap-1 overflow-y-auto">
          <li v-for="entry in filtered" :key="entry.title">
            <button
              type="button"
              role="checkbox"
              :aria-checked="selectedTitles.includes(entry.title)"
              class="flex min-h-11 w-full items-center gap-2 rounded-xl px-2 py-1 text-left active:bg-secondary"
              @click="toggleEntry(entry.title)"
            >
              <span
                class="flex size-5 shrink-0 items-center justify-center rounded-md border"
                :class="
                  selectedTitles.includes(entry.title)
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-input bg-transparent'
                "
                aria-hidden="true"
              >
                <AppIcon
                  v-if="selectedTitles.includes(entry.title)"
                  name="check"
                  class="text-[10px]"
                />
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm text-foreground">{{ entry.title }}</span>
                <span
                  v-if="entry.singers.length > 0"
                  class="block truncate text-xs text-muted-foreground"
                >
                  {{ entry.singers.join('、') }}
                </span>
              </span>
              <span class="shrink-0 text-xs text-muted-foreground">{{ entry.count }} 次</span>
            </button>
          </li>
        </ul>
        <p v-else class="py-6 text-center text-sm text-muted-foreground">没有匹配的歌曲</p>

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
            :disabled="selectedTitles.length === 0"
            @click="confirm"
          >
            {{ selectedTitles.length > 0 ? `追加 ${selectedTitles.length} 首` : '追加' }}
          </button>
        </div>
      </template>
    </div>
  </BottomSheet>
</template>
