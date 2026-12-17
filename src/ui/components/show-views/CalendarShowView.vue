<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'

import AppIcon from '@/ui/components/AppIcon.vue'
import IconButton from '@/ui/components/IconButton.vue'
import MediaImage from '@/ui/components/MediaImage.vue'
import ShowMemorialBadge from '@/ui/components/ShowMemorialBadge.vue'
import { parseWallDateTime } from '@/domain/datetime'
import { formatMoney } from '@/domain/money'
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
import type { Money } from '@/domain/types'

const props = defineProps<{
  cards: ShowCardVM[]
  showMemorialBadge: boolean
}>()

const emit = defineEmits<{ menu: [card: ShowCardVM] }>()

const WEEKDAY_HEADERS = ['日', '一', '二', '三', '四', '五', '六'] as const

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

function monthKeyOf(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`
}

const today = new Date()
const todayKey = `${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}`
const currentMonthKey = monthKeyOf(today)

// 月份与日期选择
function initialMonthKey(): string {
  for (const card of props.cards) {
    const dateKey = dateKeyOf(card)
    if (dateKey) {
      return dateKey.slice(0, 7)
    }
  }
  return currentMonthKey
}

const monthKey = ref(initialMonthKey())
const monthDate = computed(() => {
  const [year, month] = monthKey.value.split('-').map(Number)
  return new Date(year ?? today.getFullYear(), (month ?? today.getMonth() + 1) - 1, 1)
})
const monthLabel = computed(() => {
  const date = monthDate.value
  return `${date.getFullYear()}.${pad2(date.getMonth() + 1)}`
})

const cardsByDate = computed(() => {
  const map = new Map<string, ShowCardVM[]>()
  for (const card of props.cards) {
    const dateKey = dateKeyOf(card)
    if (!dateKey) {
      continue
    }
    const bucket = map.get(dateKey)
    if (bucket) {
      bucket.push(card)
    } else {
      map.set(dateKey, [card])
    }
  }
  return map
})
const noDateCards = computed(() => props.cards.filter((card) => !dateKeyOf(card)))
const monthCards = computed(() =>
  props.cards.filter((card) => dateKeyOf(card).startsWith(monthKey.value)),
)

function firstDateInMonth(key: string): string {
  for (const card of props.cards) {
    const dateKey = dateKeyOf(card)
    if (dateKey.startsWith(key)) {
      return dateKey
    }
  }
  return ''
}

function defaultSelectedDate(key: string): string {
  return firstDateInMonth(key) || (todayKey.startsWith(key) ? todayKey : '')
}

const selectedDateKey = ref(defaultSelectedDate(monthKey.value))

function shiftMonth(offset: number): void {
  const date = monthDate.value
  const nextKey = monthKeyOf(new Date(date.getFullYear(), date.getMonth() + offset, 1))
  monthKey.value = nextKey
  selectedDateKey.value = defaultSelectedDate(nextKey)
}

// 月历格子
interface CalendarCell {
  key: string
  day: number | null
  dateKey: string | null
  isToday: boolean
  count: number
}

const cells = computed<CalendarCell[]>(() => {
  const date = monthDate.value
  const year = date.getFullYear()
  const month = date.getMonth()
  const firstWeekday = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const list: CalendarCell[] = []
  for (let index = 0; index < firstWeekday; index += 1) {
    list.push({ key: `blank-start-${index}`, day: null, dateKey: null, isToday: false, count: 0 })
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateKey = `${year}-${pad2(month + 1)}-${pad2(day)}`
    list.push({
      key: dateKey,
      day,
      dateKey,
      isToday: dateKey === todayKey,
      count: cardsByDate.value.get(dateKey)?.length ?? 0,
    })
  }
  while (list.length % 7 !== 0) {
    list.push({
      key: `blank-end-${list.length}`,
      day: null,
      dateKey: null,
      isToday: false,
      count: 0,
    })
  }
  return list
})

function cellClass(cell: CalendarCell): string[] {
  if (!cell.dateKey) {
    return []
  }
  if (cell.dateKey === selectedDateKey.value) {
    return ['bg-primary font-semibold text-primary-foreground shadow-sm']
  }
  if (cell.isToday) {
    return ['bg-primary/10 font-semibold text-primary ring-1 ring-primary/40']
  }
  return ['bg-surface text-foreground active:bg-secondary']
}

function cellAriaLabel(cell: CalendarCell): string {
  const day = cell.day ?? ''
  return cell.count > 0 ? `${day}日，${cell.count}场演出` : `${day}日`
}

function selectDate(cell: CalendarCell): void {
  if (cell.dateKey) {
    selectedDateKey.value = cell.dateKey
  }
}

const selectedCards = computed(() => {
  if (!selectedDateKey.value) {
    return []
  }
  return cardsByDate.value.get(selectedDateKey.value) ?? []
})
const selectedDateLabel = computed(() => {
  const dateKey = selectedDateKey.value
  if (!dateKey) {
    return ''
  }
  const wall = parseWallDateTime(dateKey)
  if (!wall) {
    return dateKey
  }
  return `${dateKey} ${weekdayLabelOfDate(dateKey)}`.trim()
})
const selectedRelativeLabel = computed(() =>
  selectedDateKey.value ? relativeDayLabel(selectedDateKey.value) : '',
)

// 本月小结
function sumMoney(cards: ShowCardVM[], key: 'price' | 'paid'): Money | null {
  let total = 0
  let currency: Money['currency'] | null = null
  for (const card of cards) {
    const money = card[key]
    if (!money) {
      continue
    }
    total += money.amountMinor
    currency ??= money.currency
  }
  return currency ? { amountMinor: total, currency } : null
}

const monthSummary = computed(() => {
  const list = monthCards.value
  const days = new Set<string>()
  const cities = new Set<string>()
  for (const card of list) {
    const dateKey = dateKeyOf(card)
    if (dateKey) {
      days.add(dateKey)
    }
    if (card.cityLabel) {
      cities.add(card.cityLabel)
    }
  }
  return {
    shows: list.length,
    days: days.size,
    cities: cities.size,
    price: sumMoney(list, 'price'),
    paid: sumMoney(list, 'paid'),
  }
})

const monthQuote = computed(() => {
  const count = monthSummary.value.shows
  if (count === 0) {
    return '这个月还没有新的现场，下一场值得期待。'
  }
  if (count === 1) {
    return '一场演出，也值得好好记住。'
  }
  if (count <= 3) {
    return '这个月也认真生活了。'
  }
  return '这个月过得很充实，回忆满满。'
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <section aria-label="月历">
      <div class="mb-3 flex items-center justify-between gap-2">
        <div class="flex items-baseline gap-2">
          <h2 class="text-lg font-bold tracking-tight">{{ monthLabel }}</h2>
          <span class="text-xs text-muted-foreground">共 {{ monthSummary.shows }} 场</span>
        </div>
        <div class="flex items-center gap-1">
          <IconButton icon="chevron-left" label="上个月" variant="plain" @click="shiftMonth(-1)" />
          <IconButton icon="chevron-right" label="下个月" variant="plain" @click="shiftMonth(1)" />
        </div>
      </div>
      <div class="grid grid-cols-7 gap-1 text-center">
        <span
          v-for="weekday in WEEKDAY_HEADERS"
          :key="weekday"
          class="py-1 text-xs text-muted-foreground"
        >
          {{ weekday }}
        </span>
        <template v-for="cell in cells" :key="cell.key">
          <button
            v-if="cell.dateKey"
            type="button"
            class="flex min-h-11 flex-col items-center justify-center rounded-xl text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="cellClass(cell)"
            :aria-label="cellAriaLabel(cell)"
            :aria-pressed="cell.dateKey === selectedDateKey"
            @click="selectDate(cell)"
          >
            <span>{{ cell.day }}</span>
            <span v-if="cell.count > 0" class="mt-0.5 flex h-1 items-center gap-0.5">
              <span
                v-for="index in Math.min(cell.count, 3)"
                :key="index"
                class="size-1 rounded-full"
                :class="cell.dateKey === selectedDateKey ? 'bg-primary-foreground' : 'bg-primary'"
              />
            </span>
          </button>
          <span v-else aria-hidden="true" class="min-h-11" />
        </template>
      </div>
    </section>

    <section
      class="rounded-2xl bg-ink p-4 text-ink-foreground"
      aria-labelledby="calendar-summary-heading"
    >
      <div class="flex items-start justify-between gap-2">
        <div>
          <h2 id="calendar-summary-heading" class="text-sm font-semibold">本月小结</h2>
          <p class="mt-0.5 text-xs text-ink-muted">{{ monthLabel }}</p>
        </div>
        <span
          class="rounded-full bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground"
        >
          {{ monthSummary.shows }} 场
        </span>
      </div>
      <dl class="mt-3 grid grid-cols-3 gap-2">
        <div class="rounded-xl bg-white/10 px-2.5 py-2">
          <dt class="text-[10px] text-ink-muted">观演场次</dt>
          <dd class="mt-0.5 text-base font-semibold">{{ monthSummary.shows }} 场</dd>
        </div>
        <div class="rounded-xl bg-white/10 px-2.5 py-2">
          <dt class="text-[10px] text-ink-muted">观演天数</dt>
          <dd class="mt-0.5 text-base font-semibold">{{ monthSummary.days }} 天</dd>
        </div>
        <div class="rounded-xl bg-white/10 px-2.5 py-2">
          <dt class="text-[10px] text-ink-muted">不同城市</dt>
          <dd class="mt-0.5 text-base font-semibold">{{ monthSummary.cities }} 个</dd>
        </div>
      </dl>
      <dl v-if="monthSummary.price || monthSummary.paid" class="mt-2 grid grid-cols-2 gap-2">
        <div v-if="monthSummary.price" class="rounded-xl bg-white/10 px-2.5 py-2">
          <dt class="text-[10px] text-ink-muted">当月票价</dt>
          <dd class="mt-0.5 text-sm font-semibold tabular-nums">
            {{ formatMoney(monthSummary.price, { withCode: true }) }}
          </dd>
        </div>
        <div v-if="monthSummary.paid" class="rounded-xl bg-white/10 px-2.5 py-2">
          <dt class="text-[10px] text-ink-muted">当月实付</dt>
          <dd class="mt-0.5 text-sm font-semibold tabular-nums">
            {{ formatMoney(monthSummary.paid, { withCode: true }) }}
          </dd>
        </div>
      </dl>
      <p class="mt-3 text-xs leading-relaxed text-ink-muted">{{ monthQuote }}</p>
    </section>

    <section v-if="selectedDateKey" :aria-label="`${selectedDateLabel} 的演出`">
      <div class="mb-2 flex items-baseline justify-between gap-2">
        <h2 class="text-sm font-semibold">{{ selectedDateLabel }}</h2>
        <span class="shrink-0 text-xs text-muted-foreground">{{ selectedRelativeLabel }}</span>
      </div>
      <ul v-if="selectedCards.length > 0" class="flex flex-col gap-2">
        <li v-for="card in selectedCards" :key="card.id">
          <article
            class="relative flex overflow-hidden rounded-2xl pr-10"
            :class="cardContainerClass(card.cardStyle)"
            :style="cardInlineStyle(card)"
          >
            <RouterLink
              :to="`/shows/${card.id}`"
              class="flex min-w-0 flex-1 gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div class="relative w-14 shrink-0 self-stretch">
                <MediaImage :hash="card.coverHash" :alt="`${card.title} 封面`" class="size-full" />
              </div>
              <div class="flex min-w-0 flex-1 flex-col gap-1 py-2.5">
                <p class="text-[11px] opacity-75">{{ showTimeLabel(card) }}</p>
                <h3 class="line-clamp-2 text-sm leading-snug font-semibold">{{ card.title }}</h3>
                <p class="truncate text-[11px] opacity-80">{{ locationLabel(card) }}</p>
                <div class="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <span class="rounded-full bg-neutral-500/20 px-2 py-0.5 text-[10px] font-medium">
                    {{ card.statusLabel }}
                  </span>
                  <ShowMemorialBadge :card="card" :visible="showMemorialBadge" placement="inline" />
                  <AppIcon v-if="card.favorited" name="star" class="text-[10px] text-amber-300" />
                </div>
              </div>
            </RouterLink>
            <IconButton
              icon="ellipsis"
              :label="`更多操作：${card.title}`"
              variant="ghost"
              size="sm"
              class="absolute top-2 right-2 text-current"
              @click="emit('menu', card)"
            />
          </article>
        </li>
      </ul>
      <p v-else class="rounded-2xl bg-surface px-4 py-4 text-center text-xs text-muted-foreground">
        这一天没有演出记录
      </p>
    </section>
    <p v-else class="rounded-2xl bg-surface px-4 py-4 text-center text-xs text-muted-foreground">
      这个月没有演出记录
    </p>

    <section v-if="noDateCards.length > 0" aria-label="时间待定的演出">
      <h2 class="mb-2 text-sm font-semibold">时间待定</h2>
      <ul class="flex flex-col gap-2">
        <li v-for="card in noDateCards" :key="card.id">
          <article
            class="relative flex overflow-hidden rounded-2xl pr-10"
            :class="cardContainerClass(card.cardStyle)"
            :style="cardInlineStyle(card)"
          >
            <RouterLink
              :to="`/shows/${card.id}`"
              class="flex min-w-0 flex-1 gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div class="relative w-14 shrink-0 self-stretch">
                <MediaImage :hash="card.coverHash" :alt="`${card.title} 封面`" class="size-full" />
              </div>
              <div class="flex min-w-0 flex-1 flex-col gap-1 py-2.5">
                <h3 class="line-clamp-2 text-sm leading-snug font-semibold">{{ card.title }}</h3>
                <p class="truncate text-[11px] opacity-80">{{ locationLabel(card) }}</p>
                <div class="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <span class="rounded-full bg-neutral-500/20 px-2 py-0.5 text-[10px] font-medium">
                    {{ card.statusLabel }}
                  </span>
                  <ShowMemorialBadge :card="card" :visible="showMemorialBadge" placement="inline" />
                </div>
              </div>
            </RouterLink>
            <IconButton
              icon="ellipsis"
              :label="`更多操作：${card.title}`"
              variant="ghost"
              size="sm"
              class="absolute top-2 right-2 text-current"
              @click="emit('menu', card)"
            />
          </article>
        </li>
      </ul>
    </section>
  </div>
</template>
