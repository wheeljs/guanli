<script setup lang="ts">
import { useTemplateRef } from 'vue'

import IconButton from '@/ui/components/IconButton.vue'

withDefaults(
  defineProps<{
    id?: string
    ariaLabel?: string
    allowClear?: boolean
    ariaInvalid?: boolean
    clearLabel?: string
  }>(),
  { allowClear: false, ariaInvalid: false, clearLabel: '清除日期' },
)

// 'YYYY-MM-DD'，空串表示未选
const model = defineModel<string>({ required: true })

const inputRef = useTemplateRef<HTMLInputElement>('inputRef')

function clear(): void {
  model.value = ''
  inputRef.value?.focus()
}
</script>

<template>
  <div class="flex min-w-0 flex-1 items-center gap-1">
    <input
      :id="id"
      ref="inputRef"
      v-model="model"
      type="date"
      :aria-label="ariaLabel"
      :aria-invalid="ariaInvalid || undefined"
      class="min-h-11 w-full min-w-0 flex-1 rounded-xl border border-transparent bg-secondary px-3 text-base text-foreground focus:border-primary focus:bg-surface focus:outline-none aria-[invalid=true]:border-destructive"
    />
    <IconButton
      v-if="allowClear && model"
      icon="xmark"
      :label="clearLabel"
      size="sm"
      class="-mr-1"
      @click="clear"
    />
  </div>
</template>
