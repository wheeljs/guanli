<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'

import AppIcon from '@/ui/components/AppIcon.vue'
import BottomSheet from '@/ui/components/BottomSheet.vue'
import FormField from '@/ui/components/FormField.vue'
import type { Chapter, Song } from '@/domain/types'

const props = defineProps<{
  open: boolean
  chapters: Chapter[]
  songs: Song[]
  defaultChapterId: string | null
  defaultSelectedIds: string[]
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  submit: [payload: { chapterId: string; songIds: string[] }]
}>()

const chapterSelectId = useId()
const selectedChapterId = ref('')
const selectedIds = ref<string[]>([])

const chapterTitles = computed(
  () => new Map(props.chapters.map((chapter) => [chapter.id, chapter.title])),
)
const allSelected = computed(
  () => props.songs.length > 0 && selectedIds.value.length === props.songs.length,
)

watch(
  () => props.open,
  (open) => {
    if (!open) {
      return
    }
    selectedChapterId.value = props.defaultChapterId ?? props.chapters[0]?.id ?? ''
    selectedIds.value = props.defaultSelectedIds.slice()
  },
)

function locationLabel(chapterId: string | null): string {
  if (chapterId === null) {
    return '未分配'
  }
  return chapterTitles.value.get(chapterId) ?? '未分配'
}

function toggleSong(songId: string): void {
  if (selectedIds.value.includes(songId)) {
    selectedIds.value = selectedIds.value.filter((id) => id !== songId)
  } else {
    selectedIds.value = [...selectedIds.value, songId]
  }
}

function toggleAll(): void {
  selectedIds.value = allSelected.value ? [] : props.songs.map((song) => song.id)
}

function close(): void {
  emit('update:open', false)
}

function confirm(): void {
  if (!selectedChapterId.value || selectedIds.value.length === 0) {
    return
  }
  emit('submit', { chapterId: selectedChapterId.value, songIds: selectedIds.value.slice() })
  emit('update:open', false)
}
</script>

<template>
  <BottomSheet
    :open="open"
    title="分配歌曲"
    description="把选中的歌曲移动到目标章节末尾；已在其他章节的歌曲会被移走"
    @update:open="emit('update:open', $event)"
  >
    <div class="flex flex-col gap-4 pb-2">
      <FormField label="目标章节" :for-id="chapterSelectId">
        <select
          :id="chapterSelectId"
          v-model="selectedChapterId"
          class="min-h-11 w-full rounded-xl border border-transparent bg-secondary px-3 text-base text-foreground focus:border-primary focus:bg-surface focus:outline-none"
        >
          <option v-for="chapter in chapters" :key="chapter.id" :value="chapter.id">
            {{ chapter.title }}
          </option>
        </select>
      </FormField>

      <div class="flex flex-col gap-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-medium">
            选择歌曲（已选 {{ selectedIds.length }} / 共 {{ songs.length }} 首）
          </span>
          <button
            type="button"
            class="min-h-9 shrink-0 rounded-lg px-2 text-xs font-medium text-primary active:bg-brand-soft"
            @click="toggleAll"
          >
            {{ allSelected ? '取消全选' : '全选' }}
          </button>
        </div>
        <ul class="flex flex-col gap-1">
          <li v-for="song in songs" :key="song.id">
            <button
              type="button"
              role="checkbox"
              :aria-checked="selectedIds.includes(song.id)"
              class="flex min-h-11 w-full items-center gap-2 rounded-xl px-2 py-1 text-left active:bg-secondary"
              @click="toggleSong(song.id)"
            >
              <span
                class="flex size-5 shrink-0 items-center justify-center rounded-md border"
                :class="
                  selectedIds.includes(song.id)
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-input bg-transparent'
                "
                aria-hidden="true"
              >
                <AppIcon v-if="selectedIds.includes(song.id)" name="check" class="text-[10px]" />
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm text-foreground">{{ song.title }}</span>
                <span
                  v-if="song.singers.length > 0"
                  class="block truncate text-xs text-muted-foreground"
                >
                  {{ song.singers.join('、') }}
                </span>
              </span>
              <span class="shrink-0 text-xs text-muted-foreground">
                {{ locationLabel(song.chapterId) }}
              </span>
            </button>
          </li>
        </ul>
      </div>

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
          :disabled="!selectedChapterId || selectedIds.length === 0"
          @click="confirm"
        >
          确认分配
        </button>
      </div>
    </div>
  </BottomSheet>
</template>
