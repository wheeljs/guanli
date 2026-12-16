<script setup lang="ts">
import { computed } from 'vue'

import AppIcon from '@/ui/components/AppIcon.vue'
import { formatHalfStars } from '@/domain/rating'
import type { IconName } from '@/ui/components/app-icons'

const props = withDefaults(
  defineProps<{
    /** 0..10 的整数半星；null 表示未评分 */
    modelValue: number | null
    readonly?: boolean
    ariaLabel?: string
  }>(),
  { readonly: false, ariaLabel: '评分' },
)

const emit = defineEmits<{ 'update:modelValue': [value: number | null] }>()

const STARS = [1, 2, 3, 4, 5] as const
const value = computed(() => props.modelValue ?? 0)

function iconFor(star: number): IconName {
  if (value.value >= star * 2) {
    return 'star'
  }
  if (value.value === star * 2 - 1) {
    return 'star-half-stroke'
  }
  return 'star'
}

function starClass(star: number): string {
  return value.value >= star * 2 - 1 ? 'text-amber-500' : 'text-muted-foreground/35'
}

function pick(halfStars: number): void {
  if (props.readonly) {
    return
  }
  emit('update:modelValue', halfStars)
}

const displayText = computed(() =>
  props.modelValue === null || props.modelValue === 0
    ? '未评分'
    : `${formatHalfStars(props.modelValue)} 分`,
)
</script>

<template>
  <div class="flex flex-wrap items-center gap-2">
    <div class="flex items-center" role="group" :aria-label="ariaLabel">
      <div
        v-for="star in STARS"
        :key="star"
        class="relative inline-flex items-center justify-center"
        :class="readonly ? 'size-6' : 'size-11'"
      >
        <AppIcon
          :name="iconFor(star)"
          class="text-xl"
          :class="[starClass(star), readonly ? '' : 'pointer-events-none']"
        />
        <template v-if="!readonly">
          <button
            type="button"
            class="absolute inset-y-0 left-0 w-1/2 rounded-l-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :aria-label="`${(star * 2 - 1) / 2} 星`"
            :aria-pressed="modelValue === star * 2 - 1"
            @click="pick(star * 2 - 1)"
          />
          <button
            type="button"
            class="absolute inset-y-0 right-0 w-1/2 rounded-r-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :aria-label="`${star} 星`"
            :aria-pressed="modelValue === star * 2"
            @click="pick(star * 2)"
          />
        </template>
      </div>
    </div>
    <span class="text-sm text-muted-foreground">{{ displayText }}</span>
    <button
      v-if="!readonly && modelValue !== null"
      type="button"
      class="min-h-9 rounded-lg px-2 text-xs text-muted-foreground underline-offset-2 active:bg-secondary hover:underline"
      @click="emit('update:modelValue', null)"
    >
      清除评分
    </button>
  </div>
</template>
