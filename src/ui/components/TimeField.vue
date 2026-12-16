<script setup lang="ts">
import { ref } from 'vue'

import IconButton from '@/ui/components/IconButton.vue'

withDefaults(
  defineProps<{
    /** 'HH:mm'，空串表示未选 */
    modelValue: string
    id?: string
    ariaLabel?: string
    allowClear?: boolean
    clearLabel?: string
  }>(),
  { allowClear: true, clearLabel: '清除时间' },
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const inputRef = ref<HTMLInputElement | null>(null)

function onInput(event: Event): void {
  const target = event.target
  if (target instanceof HTMLInputElement) {
    emit('update:modelValue', target.value)
  }
}

function clear(): void {
  emit('update:modelValue', '')
  inputRef.value?.focus()
}
</script>

<template>
  <div class="flex min-w-0 flex-1 items-center gap-1">
    <input
      :id="id"
      ref="inputRef"
      type="time"
      :value="modelValue"
      :aria-label="ariaLabel"
      class="min-h-11 w-full min-w-0 flex-1 rounded-xl border border-transparent bg-secondary px-3 text-base text-foreground focus:border-primary focus:bg-surface focus:outline-none"
      @input="onInput"
    />
    <IconButton
      v-if="allowClear && modelValue"
      icon="xmark"
      :label="clearLabel"
      size="sm"
      class="-mr-1"
      @click="clear"
    />
  </div>
</template>
