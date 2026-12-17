<script setup lang="ts">
import { RouterLink } from 'vue-router'

import AppIcon from '@/ui/components/AppIcon.vue'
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
  <ul class="columns-2 gap-3">
    <li v-for="card in cards" :key="card.id" class="mb-3 break-inside-avoid">
      <article
        class="relative overflow-hidden rounded-2xl"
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
          <div class="flex flex-col gap-1 p-2.5">
            <h3 class="line-clamp-2 text-sm leading-snug font-semibold">{{ card.title }}</h3>
            <p class="truncate text-[11px] opacity-80">{{ locationLabel(card) }}</p>
            <p class="text-[11px] opacity-75">{{ startDateLabel(card) }}</p>
            <div class="mt-0.5 flex flex-wrap items-center gap-1.5">
              <span class="rounded-full bg-neutral-500/20 px-2 py-0.5 text-[10px] font-medium">
                {{ card.statusLabel }}
              </span>
              <AppIcon v-if="card.favorited" name="star" class="text-[10px] text-amber-300" />
            </div>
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
      </article>
    </li>
  </ul>
</template>
