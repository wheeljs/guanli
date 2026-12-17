<script setup lang="ts">
import { RouterLink } from 'vue-router'

import IconButton from '@/ui/components/IconButton.vue'
import MediaImage from '@/ui/components/MediaImage.vue'
import ShowMemorialBadge from '@/ui/components/ShowMemorialBadge.vue'
import {
  cardContainerClass,
  cardInlineStyle,
  locationLabel,
  startDateLabel,
} from '@/ui/lib/show-card-display'
import type { ShowCardVM } from '@/data/ports/show'

defineProps<{
  cards: ShowCardVM[]
  showMemorialBadge: boolean
}>()

const emit = defineEmits<{ menu: [card: ShowCardVM] }>()
</script>

<template>
  <ul class="grid grid-cols-2 gap-3">
    <li v-for="card in cards" :key="card.id">
      <article
        class="relative overflow-hidden rounded-2xl pb-2"
        :class="cardContainerClass(card.cardStyle)"
        :style="cardInlineStyle(card)"
      >
        <RouterLink
          :to="`/shows/${card.id}`"
          class="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div class="relative">
            <MediaImage
              :hash="card.coverHash"
              :alt="`${card.title} 封面`"
              class="aspect-[3/4] w-full"
            />
            <ShowMemorialBadge :card="card" :visible="showMemorialBadge" />
          </div>
          <div class="relative my-1.5 border-t border-dashed border-current/25">
            <span
              aria-hidden="true"
              class="absolute top-1/2 -left-2 size-4 -translate-y-1/2 rounded-full bg-background"
            />
            <span
              aria-hidden="true"
              class="absolute top-1/2 -right-2 size-4 -translate-y-1/2 rounded-full bg-background"
            />
          </div>
          <div class="flex flex-col gap-1 px-2.5 pb-2">
            <h3 class="line-clamp-2 text-sm leading-snug font-semibold">{{ card.title }}</h3>
            <p class="truncate text-[11px] opacity-80">{{ locationLabel(card) }}</p>
            <p class="text-[11px] opacity-75">{{ startDateLabel(card) }}</p>
          </div>
        </RouterLink>
        <IconButton
          icon="ellipsis"
          :label="`更多操作：${card.title}`"
          variant="dark"
          size="sm"
          class="absolute top-1.5 right-1.5 !bg-black/55 !text-white"
          @click="emit('menu', card)"
        />
        <span
          aria-hidden="true"
          class="ticket-scallop pointer-events-none absolute inset-x-0 bottom-0 h-2"
        />
      </article>
    </li>
  </ul>
</template>

<style scoped>
.ticket-scallop {
  background-image: radial-gradient(circle at 6px 6px, var(--background) 5px, transparent 5.5px);
  background-size: 12px 12px;
  background-repeat: repeat-x;
}
</style>
