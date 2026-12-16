<script setup lang="ts">
import { dismissToast, useToasts } from '@/ui/composables/use-toast'

const toasts = useToasts()
</script>

<template>
  <div
    class="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[80] flex flex-col items-center gap-2 px-6"
    role="status"
    aria-live="polite"
  >
    <button
      v-for="toast in toasts"
      :key="toast.id"
      type="button"
      class="pointer-events-auto max-w-full rounded-full px-4 py-2.5 text-sm shadow-lg shadow-black/20"
      :class="
        toast.tone === 'error'
          ? 'bg-destructive text-destructive-foreground'
          : 'bg-ink text-ink-foreground'
      "
      @click="dismissToast(toast.id)"
    >
      {{ toast.message }}
    </button>
  </div>
</template>
