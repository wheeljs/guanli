<script setup lang="ts">
import AppIcon from '@/ui/components/AppIcon.vue'

withDefaults(defineProps<{ label: string; editing?: boolean; editable?: boolean }>(), {
  editing: false,
  editable: true,
})

const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
  <div class="border-b border-white/10 py-2 last:border-b-0">
    <div class="flex items-start gap-2">
      <div class="flex min-h-9 w-24 shrink-0 items-center gap-1 text-sm text-ink-muted">
        <span class="truncate">{{ label }}</span>
        <button
          v-if="editable && !editing"
          type="button"
          class="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-ink-muted active:bg-white/10"
          :aria-label="`编辑${label}`"
          @click="emit('toggle')"
        >
          <AppIcon name="pen" class="text-[11px]" />
        </button>
      </div>
      <div class="min-w-0 flex-1 pt-1.5 text-sm break-words text-ink-foreground">
        <slot />
      </div>
    </div>
    <div v-if="editing" class="mt-2 flex justify-end">
      <button
        type="button"
        class="min-h-10 rounded-xl bg-white/15 px-4 text-xs font-medium text-ink-foreground active:bg-white/25"
        @click="emit('toggle')"
      >
        完成
      </button>
    </div>
  </div>
</template>
