<script setup lang="ts">
import { computed, useAttrs } from 'vue'

import AppIcon from '@/ui/components/AppIcon.vue'
import { cn } from '@/ui/lib/utils'
import type { IconName } from '@/ui/components/app-icons'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    icon: IconName
    label: string
    variant?: 'plain' | 'ghost' | 'dark' | 'danger' | 'primary'
    size?: 'md' | 'sm'
  }>(),
  { variant: 'ghost', size: 'md' },
)

const emit = defineEmits<{ click: [event: MouseEvent] }>()

const attrs = useAttrs()

const VARIANT_CLASSES: Record<NonNullable<typeof props.variant>, string> = {
  plain: 'bg-surface text-foreground active:bg-secondary',
  ghost: 'bg-transparent text-foreground active:bg-black/10',
  dark: 'bg-white/15 text-white backdrop-blur active:bg-white/25',
  danger: 'bg-destructive/10 text-destructive active:bg-destructive/20',
  primary: 'bg-primary text-primary-foreground active:bg-brand-strong',
}

const classes = computed(() =>
  cn(
    'inline-flex shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40',
    props.size === 'md' ? 'size-11' : 'size-9',
    VARIANT_CLASSES[props.variant],
    attrs.class,
  ),
)

const restAttrs = computed(() => {
  const { class: _class, ...rest } = attrs
  return rest
})
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    v-bind="restAttrs"
    :class="classes"
    @click="emit('click', $event)"
  >
    <AppIcon :name="icon" class="text-base" />
  </button>
</template>
