<script setup lang="ts">
import { computed } from 'vue'

import AppIcon from '@/ui/components/AppIcon.vue'
import type { ShowCardVM } from '@/data/ports/show'

const props = withDefaults(
  defineProps<{
    card: Pick<ShowCardVM, 'isMemorial' | 'memorialText'>
    visible: boolean
    /** overlay = 叠在封面上；inline = 排进卡片文字里 */
    placement?: 'overlay' | 'inline'
    compact?: boolean
    /** 封面区域独立且右侧无菜单按钮时，允许徽章占用更大宽度 */
    wide?: boolean
  }>(),
  { placement: 'overlay', compact: false, wide: false },
)

const classes = computed(() => {
  const isSmall = props.compact || props.wide
  const base = [
    'inline-flex items-center rounded-full bg-gradient-to-r from-amber-200 via-amber-300 to-yellow-500 font-semibold text-amber-950 shadow-sm ring-1 ring-amber-100/60',
    isSmall ? 'gap-0.5 px-1.5 py-0.5 text-[9px]' : 'gap-1 px-2 py-0.5 text-[10px]',
  ]
  if (props.placement === 'inline') {
    return [...base, 'max-w-full']
  }
  const maxWidth = props.wide
    ? 'max-w-[calc(100%-0.5rem)]'
    : props.compact
      ? 'max-w-[calc(100%-3rem)]'
      : 'max-w-[calc(100%-3.5rem)]'
  return [
    ...base,
    'pointer-events-none absolute z-10',
    props.compact ? 'top-1.5 left-1.5' : 'top-2 left-2',
    maxWidth,
  ]
})
</script>

<template>
  <span v-if="visible && card.isMemorial" :class="classes">
    <AppIcon name="sparkles" class="shrink-0 text-[0.9em]" />
    <span class="truncate">{{ card.memorialText || '纪念场' }}</span>
  </span>
</template>
