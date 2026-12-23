<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import { useServices } from '@/app/providers'
import AppIcon from '@/ui/components/AppIcon.vue'
import BottomSheet from '@/ui/components/BottomSheet.vue'
import ChipBarSheet from '@/ui/components/ChipBarSheet.vue'
import ConfirmDialog from '@/ui/components/ConfirmDialog.vue'
import EmptyState from '@/ui/components/EmptyState.vue'
import FilterSheet from '@/ui/components/FilterSheet.vue'
import IconButton from '@/ui/components/IconButton.vue'
import MediaImage from '@/ui/components/MediaImage.vue'
import ShowMemorialBadge from '@/ui/components/ShowMemorialBadge.vue'
import CalendarShowView from '@/ui/components/show-views/CalendarShowView.vue'
import MasonryShowView from '@/ui/components/show-views/MasonryShowView.vue'
import PosterShowView from '@/ui/components/show-views/PosterShowView.vue'
import TicketShowView from '@/ui/components/show-views/TicketShowView.vue'
import TimelineShowView from '@/ui/components/show-views/TimelineShowView.vue'
import { useBackHandler } from '@/ui/composables/use-back-handler'
import { useDataChanged } from '@/ui/composables/use-data-events'
import { useDictList, useDictVersion } from '@/ui/composables/use-dict'
import { showToast } from '@/ui/composables/use-toast'
import { errorMessage } from '@/ui/lib/errors'
import { cardContainerClass, cardInlineStyle, startDateLabel } from '@/ui/lib/show-card-display'
import { visibleChips } from '@/domain/chips'
import { defaultFilterCriteria, type ShowFilterCriteria } from '@/domain/filter'
import { formatMoney } from '@/domain/money'
import { STAGE_GROUP_ORDER, STAGE_LABELS, type Stage } from '@/domain/stage'
import type { ShowCardVM } from '@/data/ports/show'
import type { ChipBarItem, Settings } from '@/domain/types'
import type { IconName } from '@/ui/components/app-icons'

const services = useServices()
const router = useRouter()

const FIXED_LABELS: Record<string, string> = {
  all: '全部',
  past: '已开演',
  upcoming: '待开演',
  pending: '未开售',
  favorites: '收藏夹',
}

// 首页视图切换
type HomeViewMode = 'list' | 'masonry' | 'poster' | 'timeline' | 'ticket' | 'calendar'

interface HomeViewOption {
  value: HomeViewMode
  label: string
  icon: IconName
}

const HOME_VIEWS: readonly HomeViewOption[] = [
  { value: 'list', label: '列表视图', icon: 'list' },
  { value: 'masonry', label: '瀑布流视图', icon: 'grid' },
  { value: 'poster', label: '海报视图', icon: 'image' },
  { value: 'timeline', label: '时间线视图', icon: 'clock' },
  { value: 'ticket', label: '纪念票根视图', icon: 'ticket' },
  { value: 'calendar', label: '日历视图', icon: 'calendar-days' },
]
const VIEW_STORAGE_KEY = 'guanli:home-view'
const DEFAULT_VIEW: HomeViewOption = HOME_VIEWS[0] ?? {
  value: 'list',
  label: '列表视图',
  icon: 'list',
}

function readStoredViewMode(): HomeViewMode {
  try {
    const saved = localStorage.getItem(VIEW_STORAGE_KEY)
    const matched = HOME_VIEWS.find((view) => view.value === saved)
    if (matched) {
      return matched.value
    }
  } catch {
    // localStorage 不可用时退回默认视图
  }
  return 'list'
}

const viewMode = ref<HomeViewMode>(readStoredViewMode())
const currentView = computed<HomeViewOption>(
  () => HOME_VIEWS.find((view) => view.value === viewMode.value) ?? DEFAULT_VIEW,
)
const viewMenuOpen = ref(false)
const viewMenuRef = useTemplateRef<HTMLElement>('viewMenuRef')

function toggleViewMenu(): void {
  viewMenuOpen.value = !viewMenuOpen.value
}

function closeViewMenu(): void {
  viewMenuOpen.value = false
}

useBackHandler(
  () => viewMenuOpen.value,
  () => closeViewMenu(),
)

function selectView(view: HomeViewOption): void {
  viewMode.value = view.value
  try {
    localStorage.setItem(VIEW_STORAGE_KEY, view.value)
  } catch {
    // 忽略持久化失败，仅本次切换生效
  }
  viewMenuOpen.value = false
  showToast(view.label)
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!viewMenuOpen.value) {
    return
  }
  const target = event.target
  if (target instanceof Node && !viewMenuRef.value?.contains(target)) {
    closeViewMenu()
  }
}

function onDocumentKeyDown(event: KeyboardEvent): void {
  if (viewMenuOpen.value && event.key === 'Escape') {
    closeViewMenu()
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown)
  document.addEventListener('keydown', onDocumentKeyDown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  document.removeEventListener('keydown', onDocumentKeyDown)
})

// 页面设置与快捷状态条
const settings = ref<Settings | null>(null)
const chipBarOpen = ref(false)
const { items: statusItems } = useDictList('showStatus', { includeHidden: true })
const statusVersion = useDictVersion(['showStatus'])

function chipLabel(item: ChipBarItem): string {
  if (item.kind === 'status' && item.statusEnumId) {
    return statusItems.value.find((status) => status.id === item.statusEnumId)?.label ?? '已删除项'
  }
  return FIXED_LABELS[item.key] ?? item.key
}

const chips = computed(() =>
  visibleChips(settings.value?.chipBar ?? []).map((item) => ({
    ...item,
    label: chipLabel(item),
  })),
)

async function setShowMemorialBadge(value: boolean): Promise<void> {
  if (!settings.value) {
    return
  }
  const previous = settings.value
  settings.value = { ...previous, showMemorialBadge: value }
  try {
    await services.settings.patch({ showMemorialBadge: value })
  } catch (err) {
    settings.value = previous
    showToast(errorMessage(err, '保存失败'), 'error')
  }
}

function onSettingsUpdated(next: Settings): void {
  settings.value = next
}

// 快捷状态与筛选条件
const activeChipKey = ref('all')
const criteria = ref<ShowFilterCriteria>(defaultFilterCriteria())
const filterOpen = ref(false)

const activeChip = computed<ChipBarItem | null>(() => {
  const found = chips.value.find((chip) => chip.key === activeChipKey.value)
  return found ?? null
})

const activeCriteriaCount = computed(() => {
  const defaults = defaultFilterCriteria()
  const keys = Object.keys(defaults) as (keyof ShowFilterCriteria)[]
  return keys.filter((key) => criteria.value[key] !== defaults[key]).length
})

const hasActiveFilter = computed(
  () =>
    activeCriteriaCount.value > 0 || (activeChip.value !== null && activeChip.value.kind !== 'all'),
)

watch(chips, (list) => {
  if (!list.some((chip) => chip.key === activeChipKey.value)) {
    activeChipKey.value = list[0]?.key ?? 'all'
  }
})

function resetFilters(): void {
  criteria.value = defaultFilterCriteria()
  activeChipKey.value = 'all'
}

function setCriteria(next: ShowFilterCriteria): void {
  criteria.value = next
}

// 演出列表加载与分组
interface StageGroupView {
  stage: Stage
  label: string
  cards: ShowCardVM[]
}

const cards = ref<ShowCardVM[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)

let loadToken = 0
async function reloadCards(): Promise<void> {
  const token = ++loadToken
  loading.value = true
  try {
    const chip = activeChip.value
    const result = await services.queries.listCards({
      chip: chip ? { key: chip.key, kind: chip.kind, statusEnumId: chip.statusEnumId } : null,
      criteria: criteria.value,
    })
    if (token !== loadToken) {
      return
    }
    cards.value = result
    loadError.value = null
  } catch (err) {
    if (token === loadToken) {
      loadError.value = errorMessage(err, '加载失败，请重试')
    }
  } finally {
    if (token === loadToken) {
      loading.value = false
    }
  }
}

const groups = computed<StageGroupView[]>(() =>
  STAGE_GROUP_ORDER.map((stage) => ({
    stage,
    label: STAGE_LABELS[stage],
    cards: cards.value.filter((card) => card.stage === stage),
  })).filter((group) => group.cards.length > 0),
)

watch([activeChipKey, criteria], () => void reloadCards(), { deep: true })
watch(statusVersion, () => void reloadCards())
useDataChanged(() => reloadCards())

onMounted(async () => {
  try {
    settings.value = await services.settings.get()
  } catch {
    // 设置读取失败时退回默认快捷状态条与默认筛选
  }
  void services.dict.preload()
  await reloadCards()
})

// 卡片菜单操作
const menuCard = ref<ShowCardVM | null>(null)
const deleteTarget = ref<ShowCardVM | null>(null)
const deleting = ref(false)

async function toggleFavorite(card: ShowCardVM): Promise<void> {
  try {
    await services.shows.update(card.id, {
      favoritedAt: card.favorited ? null : new Date().toISOString(),
    })
    menuCard.value = null
    showToast(card.favorited ? '已取消收藏' : '已收藏')
    await reloadCards()
  } catch (err) {
    showToast(errorMessage(err, '操作失败'), 'error')
  }
}

async function copyShow(card: ShowCardVM): Promise<void> {
  try {
    const copied = await services.shows.copy(card.id)
    menuCard.value = null
    showToast('已复制演出')
    await reloadCards()
    void router.push(`/shows/${copied.id}/edit`)
  } catch (err) {
    showToast(errorMessage(err, '复制失败'), 'error')
  }
}

function askDelete(card: ShowCardVM): void {
  menuCard.value = null
  deleteTarget.value = card
}

async function confirmDelete(): Promise<void> {
  const target = deleteTarget.value
  if (!target || deleting.value) {
    return
  }
  deleting.value = true
  try {
    await services.shows.softDelete(target.id)
    deleteTarget.value = null
    showToast('已移入回收站')
    await reloadCards()
  } catch (err) {
    showToast(errorMessage(err, '删除失败'), 'error')
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div class="mx-auto flex min-h-dvh w-full max-w-md flex-col">
    <header class="pt-safe px-safe sticky top-0 z-10 bg-background/95 backdrop-blur">
      <div class="flex h-14 items-center justify-between gap-2 px-4">
        <h1 class="text-xl font-bold tracking-tight">
          <button
            type="button"
            class="flex min-h-11 items-center gap-1.5 rounded-xl pr-2"
            aria-haspopup="dialog"
            :aria-label="`观历，打开筛选${activeCriteriaCount > 0 ? `（已启用 ${activeCriteriaCount} 项筛选）` : ''}`"
            @click="filterOpen = true"
          >
            <span>观历</span>
            <AppIcon name="caret-down" class="text-sm text-muted-foreground" />
            <span
              v-if="activeCriteriaCount > 0"
              class="rounded-full bg-primary px-1.5 py-0.5 text-[10px] leading-none font-semibold text-primary-foreground"
            >
              {{ activeCriteriaCount }}
            </span>
          </button>
        </h1>
        <div class="flex items-center gap-1">
          <IconButton
            icon="gear"
            label="设置与同步"
            variant="plain"
            @click="void router.push('/settings')"
          />
          <IconButton
            icon="tags"
            label="快捷状态条配置"
            variant="plain"
            @click="chipBarOpen = true"
          />
          <IconButton
            icon="trash"
            label="回收站"
            variant="plain"
            @click="void router.push('/trash')"
          />
          <div ref="viewMenuRef" class="relative">
            <IconButton
              :icon="currentView.icon"
              :label="`切换视图（当前：${currentView.label}）`"
              variant="plain"
              aria-haspopup="true"
              :aria-expanded="viewMenuOpen"
              @click="toggleViewMenu"
            />
            <div
              v-if="viewMenuOpen"
              role="group"
              aria-label="切换视图"
              class="absolute top-full right-0 z-30 mt-1 flex w-12 flex-col gap-1 rounded-2xl border border-border/60 bg-surface p-1 shadow-lg"
            >
              <button
                v-for="view in HOME_VIEWS"
                :key="view.value"
                type="button"
                :aria-label="view.label"
                :title="view.label"
                :aria-pressed="view.value === viewMode"
                class="flex min-h-11 w-full items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                :class="
                  view.value === viewMode
                    ? 'bg-primary text-primary-foreground'
                    : 'text-foreground hover:bg-secondary active:bg-secondary'
                "
                @click="selectView(view)"
              >
                <AppIcon :name="view.icon" class="text-base" />
              </button>
            </div>
          </div>
        </div>
      </div>
      <nav aria-label="快捷状态" class="px-4 pb-3">
        <ul class="flex gap-2 overflow-x-auto pb-0.5">
          <li v-for="chip in chips" :key="chip.key" class="shrink-0">
            <button
              type="button"
              class="min-h-11 rounded-xl px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              :class="
                chip.key === activeChipKey
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-surface text-muted-foreground active:bg-secondary'
              "
              :aria-pressed="chip.key === activeChipKey"
              @click="activeChipKey = chip.key"
            >
              {{ chip.label }}
            </button>
          </li>
        </ul>
      </nav>
    </header>

    <main class="flex-1 px-4 pt-2 pb-28">
      <p
        v-if="loading && cards.length === 0"
        role="status"
        class="py-16 text-center text-sm text-muted-foreground"
      >
        正在加载…
      </p>

      <div
        v-else-if="loadError"
        class="flex flex-col items-center gap-3 rounded-2xl bg-surface px-6 py-12 text-center"
        role="alert"
      >
        <p class="text-sm text-destructive">{{ loadError }}</p>
        <button
          type="button"
          class="min-h-11 rounded-xl bg-secondary px-4 text-sm font-medium active:bg-secondary/70"
          @click="void reloadCards()"
        >
          重试
        </button>
      </div>

      <EmptyState
        v-else-if="cards.length === 0"
        :title="hasActiveFilter ? '没有符合条件的演出' : '还没有演出记录'"
        :description="
          hasActiveFilter ? '试试调整筛选条件或快捷状态' : '点右下角「＋」，记录你去看的第一场演出'
        "
      >
        <button
          v-if="hasActiveFilter"
          type="button"
          class="min-h-11 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground"
          @click="resetFilters"
        >
          重置筛选
        </button>
      </EmptyState>

      <template v-else>
        <div v-if="viewMode !== 'list'" class="mb-2 flex items-center justify-between gap-2">
          <h2 class="text-xs font-medium text-muted-foreground">{{ currentView.label }}</h2>
          <span class="text-xs text-muted-foreground">共 {{ cards.length }} 场</span>
        </div>
        <div :data-view="viewMode">
          <template v-if="viewMode === 'list'">
            <section
              v-for="group in groups"
              :key="group.stage"
              class="mb-5"
              :aria-labelledby="`stage-${group.stage}`"
            >
              <div class="mb-2 flex items-baseline justify-between">
                <h2
                  :id="`stage-${group.stage}`"
                  class="text-sm font-semibold text-muted-foreground"
                >
                  {{ group.label }}
                </h2>
                <span class="text-xs text-muted-foreground">{{ group.cards.length }} 场</span>
              </div>
              <ul class="flex flex-col gap-3">
                <li v-for="card in group.cards" :key="card.id">
                  <article
                    class="relative overflow-hidden rounded-2xl"
                    :class="cardContainerClass(card.cardStyle)"
                    :style="cardInlineStyle(card)"
                  >
                    <RouterLink :to="`/shows/${card.id}`" class="flex pr-10">
                      <div class="relative w-24 shrink-0 self-stretch">
                        <MediaImage
                          :hash="card.coverHash"
                          :alt="`${card.title} 封面`"
                          class="size-full"
                        />
                        <ShowMemorialBadge
                          :card="card"
                          :visible="settings?.showMemorialBadge ?? true"
                          wide
                        />
                      </div>
                      <div class="flex min-w-0 flex-1 flex-col gap-1 py-3 pl-3">
                        <h3
                          class="line-clamp-2 text-sm leading-snug font-semibold"
                          :class="card.cardStyle === 'emphasis' ? 'text-base font-bold' : ''"
                        >
                          {{ card.title }}
                        </h3>
                        <p class="flex items-center gap-1.5 text-xs opacity-80">
                          <AppIcon name="calendar-days" class="w-3.5 shrink-0" />
                          <span>{{ startDateLabel(card) }}</span>
                        </p>
                        <p class="flex items-center gap-1.5 text-xs opacity-80">
                          <AppIcon name="location-dot" class="w-3.5 shrink-0" />
                          <span class="truncate">{{ card.cityLabel }} | {{ card.venueLabel }}</span>
                        </p>
                        <p v-if="card.artistLabels.length > 0" class="truncate text-xs opacity-80">
                          {{ card.artistLabels.join('、') }}
                        </p>
                        <p
                          v-if="card.price || card.channelLabel"
                          class="flex items-center gap-1.5 text-xs opacity-80"
                        >
                          <AppIcon name="ticket" class="w-3.5 shrink-0" />
                          <span class="truncate">
                            {{
                              [
                                card.channelLabel,
                                card.price ? formatMoney(card.price, { withCode: true }) : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')
                            }}
                          </span>
                        </p>
                        <div class="mt-1 flex flex-wrap items-center gap-1.5">
                          <span
                            class="rounded-full bg-neutral-500/20 px-2 py-0.5 text-[11px] font-medium"
                          >
                            {{ card.statusLabel }}
                          </span>
                          <span
                            v-if="card.stage === 'past' && card.daysSinceStart !== null"
                            class="rounded-full bg-neutral-500/20 px-2 py-0.5 text-[11px] font-medium"
                          >
                            已过去 {{ card.daysSinceStart }} 天
                          </span>
                          <AppIcon
                            v-if="card.favorited"
                            name="star"
                            class="text-[11px] text-amber-300"
                          />
                        </div>
                      </div>
                    </RouterLink>
                    <IconButton
                      icon="ellipsis"
                      :label="`更多操作：${card.title}`"
                      variant="ghost"
                      size="sm"
                      class="absolute top-2 right-2 text-current"
                      @click="menuCard = card"
                    />
                  </article>
                </li>
              </ul>
            </section>
          </template>
          <MasonryShowView
            v-else-if="viewMode === 'masonry'"
            :cards="cards"
            :show-memorial-badge="settings?.showMemorialBadge ?? true"
            @menu="menuCard = $event"
          />
          <PosterShowView
            v-else-if="viewMode === 'poster'"
            :cards="cards"
            :show-memorial-badge="settings?.showMemorialBadge ?? true"
            @menu="menuCard = $event"
          />
          <TimelineShowView
            v-else-if="viewMode === 'timeline'"
            :cards="cards"
            :show-memorial-badge="settings?.showMemorialBadge ?? true"
            @menu="menuCard = $event"
          />
          <TicketShowView
            v-else-if="viewMode === 'ticket'"
            :cards="cards"
            :show-memorial-badge="settings?.showMemorialBadge ?? true"
            @menu="menuCard = $event"
          />
          <CalendarShowView
            v-else
            :cards="cards"
            :show-memorial-badge="settings?.showMemorialBadge ?? true"
            @menu="menuCard = $event"
          />
        </div>
      </template>
    </main>

    <!-- 新建入口 -->
    <div
      class="pointer-events-none fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-md justify-end px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
    >
      <button
        type="button"
        aria-label="新建演出"
        class="pointer-events-auto flex size-14 items-center justify-center rounded-full bg-fab text-fab-foreground shadow-lg shadow-black/15 transition-transform active:scale-95"
        @click="void router.push('/shows/new')"
      >
        <AppIcon name="plus" class="size-6" />
      </button>
    </div>

    <!-- 卡片“…”菜单 -->
    <BottomSheet
      :open="menuCard !== null"
      :title="menuCard?.title"
      @update:open="
        (value) => {
          if (!value) menuCard = null
        }
      "
    >
      <div v-if="menuCard" class="flex flex-col gap-2 pb-2">
        <button
          type="button"
          class="flex min-h-12 items-center gap-3 rounded-xl bg-secondary px-4 text-left text-sm font-medium active:bg-secondary/70"
          @click="void toggleFavorite(menuCard)"
        >
          <AppIcon name="star" class="w-4 text-amber-500" />
          {{ menuCard.favorited ? '取消收藏' : '收藏' }}
        </button>
        <button
          type="button"
          class="flex min-h-12 items-center gap-3 rounded-xl bg-secondary px-4 text-left text-sm font-medium active:bg-secondary/70"
          @click="void copyShow(menuCard)"
        >
          <AppIcon name="copy" class="w-4" />
          复制演出
        </button>
        <button
          type="button"
          class="flex min-h-12 items-center gap-3 rounded-xl bg-destructive/10 px-4 text-left text-sm font-medium text-destructive active:bg-destructive/20"
          @click="askDelete(menuCard)"
        >
          <AppIcon name="trash" class="w-4" />
          删除（移入回收站）
        </button>
      </div>
    </BottomSheet>

    <FilterSheet
      :open="filterOpen"
      :criteria="criteria"
      :show-memorial-badge="settings?.showMemorialBadge ?? true"
      @update:open="filterOpen = $event"
      @update:criteria="setCriteria"
      @update:show-memorial-badge="(value) => void setShowMemorialBadge(value)"
    />

    <ChipBarSheet
      v-if="settings"
      :open="chipBarOpen"
      :settings="settings"
      @update:open="chipBarOpen = $event"
      @update:settings="onSettingsUpdated"
    />

    <ConfirmDialog
      :open="deleteTarget !== null"
      title="删除演出"
      :message="`「${deleteTarget?.title ?? ''}」将被移入回收站，可随时恢复。`"
      confirm-text="移入回收站"
      destructive
      :loading="deleting"
      @update:open="
        (value) => {
          if (!value) deleteTarget = null
        }
      "
      @confirm="void confirmDelete()"
    />
  </div>
</template>
