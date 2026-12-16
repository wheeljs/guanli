<script setup lang="ts">
defineProps<{
  label: string
  disabled?: boolean
}>()

const model = defineModel<boolean>({ required: true })

function toggle(): void {
  model.value = !model.value
}
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="model"
    :aria-label="label"
    :disabled="disabled"
    class="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40"
    @click="toggle"
  >
    <span
      aria-hidden="true"
      class="relative inline-flex h-7 w-12 items-center rounded-full transition-colors"
      :class="model ? 'bg-primary' : 'bg-input'"
    >
      <span
        class="block size-5 rounded-full bg-white shadow transition-transform"
        :class="model ? 'translate-x-6' : 'translate-x-1'"
      />
    </span>
  </button>
</template>
