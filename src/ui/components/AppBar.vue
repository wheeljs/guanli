<script setup lang="ts">
import { useRouter } from 'vue-router'

import IconButton from '@/ui/components/IconButton.vue'

const props = withDefaults(defineProps<{ title: string; fallbackTo?: string }>(), {
  fallbackTo: '/',
})

const router = useRouter()

function goBack(): void {
  const canGoBack = Boolean(router.options.history.state.back)
  if (canGoBack) {
    router.back()
  } else {
    void router.push(props.fallbackTo)
  }
}
</script>

<template>
  <header
    class="pt-safe px-safe sticky top-0 z-10 border-b border-border/60 bg-background/95 backdrop-blur"
  >
    <div class="flex h-14 items-center gap-2 px-2">
      <IconButton icon="arrow-left" label="返回" @click="goBack" />
      <h1 class="min-w-0 flex-1 truncate text-base font-semibold">{{ title }}</h1>
      <div class="flex items-center gap-1">
        <slot name="actions" />
      </div>
    </div>
  </header>
</template>
