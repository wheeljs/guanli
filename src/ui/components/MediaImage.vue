<script setup lang="ts">
import AppIcon from '@/ui/components/AppIcon.vue'
import { useMediaUrl } from '@/ui/composables/use-media'

const props = defineProps<{
  hash: string | null | undefined
  alt: string
}>()

const { url } = useMediaUrl(() => props.hash ?? null)
</script>

<template>
  <div class="relative flex items-center justify-center overflow-hidden bg-black/15">
    <img v-if="url" :src="url" :alt="alt" class="absolute inset-0 size-full object-cover" />
    <AppIcon v-else name="image" class="text-lg text-current opacity-30" />
  </div>
</template>
