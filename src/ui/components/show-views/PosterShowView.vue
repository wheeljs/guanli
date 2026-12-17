<script setup lang="ts">
import { RouterLink } from 'vue-router'

import AppIcon from '@/ui/components/AppIcon.vue'
import IconButton from '@/ui/components/IconButton.vue'
import MediaImage from '@/ui/components/MediaImage.vue'
import ShowMemorialBadge from '@/ui/components/ShowMemorialBadge.vue'
import type { ShowCardVM } from '@/data/ports/show'

defineProps<{
  cards: ShowCardVM[]
  showMemorialBadge: boolean
}>()

const emit = defineEmits<{ menu: [card: ShowCardVM] }>()
</script>

<template>
  <ul class="grid grid-cols-3 gap-2.5">
    <li v-for="card in cards" :key="card.id">
      <article class="relative overflow-hidden rounded-xl bg-surface">
        <RouterLink
          :to="`/shows/${card.id}`"
          :aria-label="card.title"
          class="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div class="relative">
            <MediaImage
              :hash="card.coverHash"
              :alt="`${card.title} 封面`"
              class="aspect-[3/4] w-full"
            />
            <ShowMemorialBadge :card="card" :visible="showMemorialBadge" compact wide />
            <p
              v-if="!card.coverHash"
              class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-2 pt-5 text-[11px] leading-snug font-medium text-white"
            >
              <span class="line-clamp-2">{{ card.title }}</span>
            </p>
            <AppIcon
              v-if="card.favorited"
              name="star"
              class="absolute bottom-1.5 left-1.5 text-[11px] text-amber-300 drop-shadow"
            />
          </div>
        </RouterLink>
        <IconButton
          icon="ellipsis"
          :label="`更多操作：${card.title}`"
          variant="dark"
          size="sm"
          class="absolute right-1 bottom-1 !size-8 !bg-black/55 !text-white"
          @click="emit('menu', card)"
        />
      </article>
    </li>
  </ul>
</template>
