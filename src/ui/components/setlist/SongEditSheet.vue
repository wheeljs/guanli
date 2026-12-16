<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'

import BottomSheet from '@/ui/components/BottomSheet.vue'
import FormField from '@/ui/components/FormField.vue'
import TextField from '@/ui/components/TextField.vue'
import type { Song } from '@/domain/types'

const props = defineProps<{
  open: boolean
  song: Song | null
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  submit: [payload: { title: string; singers: string[] }]
}>()

const titleId = useId()
const singersId = useId()
const title = ref('')
const singersText = ref('')
const error = ref<string | null>(null)

const sheetTitle = computed(() => (props.song ? `编辑歌曲「${props.song.title}」` : '编辑歌曲'))

watch(
  () => props.open,
  (open) => {
    if (!open) {
      return
    }
    title.value = props.song?.title ?? ''
    singersText.value = props.song?.singers.join('、') ?? ''
    error.value = null
  },
)

function parseSingers(text: string): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of text.split(/[,，、/／\r\n]+/)) {
    const name = raw.trim()
    if (!name || seen.has(name)) {
      continue
    }
    seen.add(name)
    result.push(name)
  }
  return result
}

function close(): void {
  emit('update:open', false)
}

function confirm(): void {
  const trimmed = title.value.trim()
  if (!trimmed) {
    error.value = '请输入歌名'
    return
  }
  emit('submit', { title: trimmed, singers: parseSingers(singersText.value) })
  emit('update:open', false)
}
</script>

<template>
  <BottomSheet :open="open" :title="sheetTitle" @update:open="emit('update:open', $event)">
    <form class="flex flex-col gap-3 pb-2" novalidate @submit.prevent="confirm">
      <FormField label="歌名" :for-id="titleId" :error="error ?? undefined">
        <TextField :id="titleId" v-model="title" :maxlength="80" :aria-invalid="Boolean(error)" />
      </FormField>
      <FormField label="歌手" :for-id="singersId" hint="可留空；多个歌手用逗号、顿号或斜杠分隔">
        <TextField
          :id="singersId"
          v-model="singersText"
          placeholder="请输入歌手名称"
          :maxlength="100"
        />
      </FormField>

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
          type="submit"
          class="min-h-11 flex-1 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          保存
        </button>
      </div>
    </form>
  </BottomSheet>
</template>
