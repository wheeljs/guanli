<script setup lang="ts">
import type { ChipOption } from './chip-option'

const props = defineProps<{
  modelValue: string | number
  options: readonly ChipOption[]
  groupLabel: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string | number] }>()

function isActive(value: string | number): boolean {
  return props.modelValue === value
}
</script>

<template>
  <div role="group" :aria-label="groupLabel" class="flex flex-wrap gap-2">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :aria-pressed="isActive(option.value)"
      class="min-h-11 rounded-xl px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      :class="
        isActive(option.value)
          ? 'bg-primary text-primary-foreground'
          : 'bg-secondary text-secondary-foreground active:bg-secondary/70'
      "
      @click="emit('update:modelValue', option.value)"
    >
      {{ option.label }}
    </button>
  </div>
</template>
