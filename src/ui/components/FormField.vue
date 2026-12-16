<script setup lang="ts">
import { useId } from 'vue'

defineProps<{
  label: string
  /** 关联原生控件的 id；不传时按“分组”语义标注整块内容 */
  forId?: string
  required?: boolean
  hint?: string
  error?: string
}>()

const labelId = useId()
</script>

<template>
  <div
    class="flex flex-col gap-1.5"
    :role="forId ? undefined : 'group'"
    :aria-labelledby="forId ? undefined : labelId"
  >
    <div class="flex min-h-7 items-center justify-between gap-2">
      <component
        :is="forId ? 'label' : 'span'"
        :id="labelId"
        :for="forId"
        class="text-sm font-medium text-foreground"
      >
        {{ label }}
        <span v-if="required" class="ml-0.5 text-destructive" aria-hidden="true">*</span>
        <span v-if="required" class="sr-only">（必填）</span>
      </component>
      <slot name="action" />
    </div>
    <p v-if="hint" class="text-xs leading-relaxed text-muted-foreground">{{ hint }}</p>
    <slot />
    <p v-if="error" class="text-xs text-destructive" role="alert">{{ error }}</p>
  </div>
</template>
