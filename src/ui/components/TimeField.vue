<script setup lang="ts">
import { useTemplateRef } from 'vue'

import IconButton from '@/ui/components/IconButton.vue'

withDefaults(
  defineProps<{
    id?: string
    ariaLabel?: string
    allowClear?: boolean
    clearLabel?: string
  }>(),
  { allowClear: true, clearLabel: '清除时间' },
)

// 'HH:mm'，空串表示未选
const model = defineModel<string>({ required: true })

const inputRef = useTemplateRef<HTMLInputElement>('inputRef')

function clear(): void {
  model.value = ''
  inputRef.value?.focus()
}
</script>

<template>
  <div class="flex w-full min-w-0 items-center gap-1">
    <input
      :id="id"
      ref="inputRef"
      v-model="model"
      type="time"
      :aria-label="ariaLabel"
      class="min-h-11 w-full min-w-0 flex-1 rounded-xl border border-transparent bg-secondary px-3 text-base text-foreground focus:border-primary focus:bg-surface focus:outline-none"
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
