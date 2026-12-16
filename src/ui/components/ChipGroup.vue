<script setup lang="ts">
import type { ChipOption } from './chip-option'

defineProps<{
  options: readonly ChipOption[]
  groupLabel: string
}>()

const model = defineModel<string | number>({ required: true })

function isActive(value: string | number): boolean {
  return model.value === value
}

function select(value: string | number): void {
  model.value = value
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
      @click="select(option.value)"
    >
      {{ option.label }}
    </button>
  </div>
</template>
