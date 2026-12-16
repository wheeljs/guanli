<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import BottomSheet from '@/ui/components/BottomSheet.vue'
import FormField from '@/ui/components/FormField.vue'
import TextField from '@/ui/components/TextField.vue'
import { parseSongTitles } from '@/domain/setlist'

const props = defineProps<{ open: boolean }>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  submit: [text: string]
}>()

const text = ref('')
const error = ref<string | null>(null)
const inputId = useId()
const parsedCount = computed(() => parseSongTitles(text.value).length)

watch(
  () => props.open,
  (open) => {
    if (open) {
      text.value = ''
      error.value = null
    }
  },
)

function close(): void {
  emit('update:open', false)
}

function confirm(): void {
  if (parsedCount.value === 0) {
    error.value = '请至少输入一首歌曲名称'
    return
  }
  emit('submit', text.value)
  emit('update:open', false)
}
</script>

<template>
  <BottomSheet
    :open="open"
    title="添加歌曲"
    description="批量输入歌名，支持英文逗号、中文逗号、顿号、正/全角斜杠与换行分隔"
    @update:open="emit('update:open', $event)"
  >
    <form class="flex flex-col gap-3 pb-2" novalidate @submit.prevent="confirm">
      <FormField label="歌曲名称" :for-id="inputId" :error="error ?? undefined">
        <TextField
          :id="inputId"
          v-model="text"
          multiline
          :rows="7"
          placeholder="如：&#10;风吹麦浪&#10;传奇&#10;万物安生时"
          :aria-invalid="Boolean(error)"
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
          class="min-h-11 flex-1 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {{ parsedCount > 0 ? `添加 ${parsedCount} 首` : '添加' }}
        </button>
      </div>
    </form>
  </BottomSheet>
</template>
