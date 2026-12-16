<script setup lang="ts">
withDefaults(
  defineProps<{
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

const model = defineModel<string>({ required: true })

const INPUT_CLASS =
  'w-full rounded-xl border border-transparent bg-secondary px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:bg-surface focus:outline-none aria-[invalid=true]:border-destructive'
</script>

<template>
  <textarea
    v-if="multiline"
    :id="id"
    v-model="model"
    :placeholder="placeholder"
    :rows="rows"
    :maxlength="maxlength"
    :aria-invalid="ariaInvalid || undefined"
    :class="[INPUT_CLASS, 'min-h-20 resize-y py-2.5 leading-relaxed']"
  />
  <input
    v-else
    :id="id"
    v-model="model"
    :type="type"
    :inputmode="inputmode"
    :placeholder="placeholder"
    :maxlength="maxlength"
    :aria-invalid="ariaInvalid || undefined"
    :class="[INPUT_CLASS, 'min-h-11']"
  />
</template>
