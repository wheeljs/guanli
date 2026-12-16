<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'

import BottomSheet from '@/ui/components/BottomSheet.vue'
import FormField from '@/ui/components/FormField.vue'
import TextField from '@/ui/components/TextField.vue'

const props = defineProps<{
  open: boolean
  mode: 'add' | 'rename'
  initialTitle: string
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  submit: [title: string]
}>()

const title = ref('')
const error = ref<string | null>(null)
const inputId = useId()

const sheetTitle = computed(() => (props.mode === 'add' ? '添加章节' : '重命名章节'))
const hint = computed(() =>
  props.mode === 'add' ? '留空时自动按“第 N 章”命名' : '改名不会影响章节内歌曲',
)

watch(
  () => props.open,
  (open) => {
    if (open) {
      title.value = props.initialTitle
      error.value = null
    }
  },
)

function close(): void {
  emit('update:open', false)
}

function confirm(): void {
  const trimmed = title.value.trim()
  if (props.mode === 'rename' && !trimmed) {
    error.value = '请输入章节名称'
    return
  }
  emit('submit', trimmed)
  emit('update:open', false)
}
</script>

<template>
  <BottomSheet :open="open" :title="sheetTitle" @update:open="emit('update:open', $event)">
    <form class="flex flex-col gap-3 pb-2" novalidate @submit.prevent="confirm">
      <FormField label="章节名称" :for-id="inputId" :hint="hint" :error="error ?? undefined">
        <TextField
          :id="inputId"
          v-model="title"
          :maxlength="40"
          :placeholder="initialTitle"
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
          class="min-h-11 flex-1 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          {{ mode === 'add' ? '添加章节' : '保存名称' }}
        </button>
      </div>
    </form>
  </BottomSheet>
</template>
