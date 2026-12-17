<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import AppIcon from '@/ui/components/AppIcon.vue'
import IconButton from '@/ui/components/IconButton.vue'
import ShowMemorialBadge from '@/ui/components/ShowMemorialBadge.vue'
import {
  cardContainerClass,
  cardInlineStyle,
  dateKeyOf,
  locationLabel,
  relativeDayLabel,
  showTimeLabel,
  weekdayLabelOfDate,
} from '@/ui/lib/show-card-display'
import type { ShowCardVM } from '@/data/ports/show'

const props = defineProps<{
  cards: ShowCardVM[]
  showMemorialBadge: boolean
}>()

const emit = defineEmits<{ menu: [card: ShowCardVM] }>()

interface TimelineEntry {
  card: ShowCardVM
  timeLabel: string
}

interface TimelineGroup {
  key: string
  dateLabel: string
  relativeLabel: string
  entries: TimelineEntry[]
}

const groups = computed<TimelineGroup[]>(() => {
  const map = new Map<string, ShowCardVM[]>()
  for (const card of props.cards) {
    const key = dateKeyOf(card) || '__unknown__'
    const bucket = map.get(key)
    if (bucket) {
      bucket.push(card)
    } else {
      map.set(key, [card])
    }
  }
  return Array.from(map.entries()).map(([key, entries]) => {
    const dateKey = key === '__unknown__' ? '' : key
    return {
      key,
      dateLabel: dateKey ? `${dateKey} ${weekdayLabelOfDate(dateKey)}`.trim() : '时间待定',
      relativeLabel: dateKey ? relativeDayLabel(dateKey) : '',
      entries: entries.map((card) => ({ card, timeLabel: showTimeLabel(card) })),
    }
  })
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <section v-for="group in groups" :key="group.key" :aria-label="group.dateLabel">
      <div class="mb-1.5 flex items-baseline justify-between gap-2">
        <h2 class="text-sm font-semibold">{{ group.dateLabel }}</h2>
        <span v-if="group.relativeLabel" class="shrink-0 text-xs text-muted-foreground">
          {{ group.relativeLabel }}
        </span>
      </div>
      <ul class="flex flex-col gap-2">
        <li
          v-for="entry in group.entries"
          :key="entry.card.id"
          class="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-2"
        >
          <span class="pt-2.5 text-right text-xs text-muted-foreground tabular-nums">
            {{ entry.timeLabel }}
          </span>
          <article
            class="relative overflow-hidden rounded-2xl pr-9"
            :class="cardContainerClass(entry.card.cardStyle)"
            :style="cardInlineStyle(entry.card)"
          >
            <RouterLink
              :to="`/shows/${entry.card.id}`"
              class="block p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div class="flex flex-col gap-1">
                <h3
                  class="line-clamp-2 text-sm leading-snug font-semibold"
                  :class="entry.card.cardStyle === 'emphasis' ? 'text-base font-bold' : ''"
                >
                  {{ entry.card.title }}
                </h3>
                <p class="truncate text-xs opacity-80">{{ locationLabel(entry.card) }}</p>
                <p v-if="entry.card.artistLabels.length > 0" class="truncate text-xs opacity-75">
                  {{ entry.card.artistLabels.join('、') }}
                </p>
                <div class="mt-1 flex flex-wrap items-center gap-1.5">
                  <span class="rounded-full bg-neutral-500/20 px-2 py-0.5 text-[11px] font-medium">
                    {{ entry.card.statusLabel }}
                  </span>
                  <ShowMemorialBadge
                    :card="entry.card"
                    :visible="showMemorialBadge"
                    placement="inline"
                  />
                  <AppIcon
                    v-if="entry.card.favorited"
                    name="star"
                    class="text-[11px] text-amber-300"
                  />
                </div>
              </div>
            </RouterLink>
            <IconButton
              icon="ellipsis"
              :label="`更多操作：${entry.card.title}`"
              variant="ghost"
              size="sm"
              class="absolute top-2 right-2 text-current"
              @click="emit('menu', entry.card)"
            />
          </article>
        </li>
      </ul>
    </section>
  </div>
</template>
