<script setup lang="ts">
withDefaults(
  defineProps<{
    modelValue: string
    multiline?: boolean
    placeholder?: string
    type?: 'text' | 'number' | 'password'
    inputmode?: 'text' | 'numeric' | 'decimal'
    rows?: number
    maxlength?: number
    id?: string
    ariaInvalid?: boolean
  }>(),
  { multiline: false, type: 'text', inputmode: 'text', rows: 3, ariaInvalid: false },
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const INPUT_CLASS =
  'w-full rounded-xl border border-transparent bg-secondary px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:bg-surface focus:outline-none aria-[invalid=true]:border-destructive'

function onInput(event: Event): void {
  const target = event.target
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    emit('update:modelValue', target.value)
  }
}
</script>

<template>
  <textarea
    v-if="multiline"
    :id="id"
    :value="modelValue"
    :placeholder="placeholder"
    :rows="rows"
    :maxlength="maxlength"
    :aria-invalid="ariaInvalid || undefined"
    :class="[INPUT_CLASS, 'min-h-20 resize-y py-2.5 leading-relaxed']"
    @input="onInput"
  />
  <input
    v-else
    :id="id"
    :type="type"
    :inputmode="inputmode"
    :value="modelValue"
    :placeholder="placeholder"
    :maxlength="maxlength"
    :aria-invalid="ariaInvalid || undefined"
    :class="[INPUT_CLASS, 'min-h-11']"
    @input="onInput"
  />
</template>
