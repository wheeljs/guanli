<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useServices } from '@/app/providers'
import AppIcon from '@/ui/components/AppIcon.vue'
import ArtistPicker from '@/ui/components/ArtistPicker.vue'
import ChipGroup from '@/ui/components/ChipGroup.vue'
import type { ChipOption } from '@/ui/components/chip-option'
import ColorField from '@/ui/components/ColorField.vue'
import ConfirmDialog from '@/ui/components/ConfirmDialog.vue'
import DateField from '@/ui/components/DateField.vue'
import DetailRow from '@/ui/components/DetailRow.vue'
import EnumPicker from '@/ui/components/EnumPicker.vue'
import IconButton from '@/ui/components/IconButton.vue'
import ImageField from '@/ui/components/ImageField.vue'
import MediaImage from '@/ui/components/MediaImage.vue'
import MoneyInput from '@/ui/components/MoneyInput.vue'
import StarRating from '@/ui/components/StarRating.vue'
import TextField from '@/ui/components/TextField.vue'
import TimeField from '@/ui/components/TimeField.vue'
import { showToast } from '@/ui/composables/use-toast'
import { BG_COLOR_PRESETS, BG_TEXT_PRESETS, DEFAULT_CARD_BG } from '@/domain/constants'
import { joinWallDateTime, splitWallDateTime } from '@/domain/datetime'
import { defaultFieldConfig, normalizeFieldConfig, visibleFields } from '@/domain/fields'
import { formatMoney } from '@/domain/money'
import { formatHalfStars } from '@/domain/rating'
import type { CardBg, ISODate, Money, Settings } from '@/domain/types'
import type { DictRefVM, ShowDetailVM, ShowPatch } from '@/data/ports/show'
import { errorMessage } from '@/ui/lib/errors'
import { cardSurfaceStyle, formatWallLabel, textOrDash } from '@/ui/lib/format'
import { parseDurationText } from '@/ui/lib/show-form'

const services = useServices()
const route = useRoute()
const router = useRouter()

const showId = computed(() => (typeof route.params.id === 'string' ? route.params.id : ''))

const detail = ref<ShowDetailVM | null>(null)
const settings = ref<Settings | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)
const activeTab = ref<'info' | 'setlist'>('info')
const editingKey = ref<string | null>(null)
const draft = ref('')
const favoriteBusy = ref(false)
const deleteOpen = ref(false)
const deleting = ref(false)

const EXCLUDED_DETAIL_FIELDS = new Set(['cover', 'title', 'calendarSync', 'cardStyle'])
const TEXT_KEYS = ['memorial', 'seat', 'weather', 'oneLiner', 'notes', 'feeling'] as const
type TextKey = (typeof TEXT_KEYS)[number]

const bgModeOptions: ChipOption[] = [
  { value: 'gradient', label: '渐变' },
  { value: 'solid', label: '纯色' },
]

const orderedFields = computed(() =>
  visibleFields(
    normalizeFieldConfig(settings.value?.showFieldConfig ?? defaultFieldConfig()),
  ).filter((key) => !EXCLUDED_DETAIL_FIELDS.has(key)),
)

const setlistChapters = computed(() => {
  const setlist = detail.value?.setlist
  if (!setlist) return []
  return setlist.chapters
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((chapter) => ({
      ...chapter,
      songs: setlist.songs
        .filter((song) => song.chapterId === chapter.id)
        .sort((a, b) => a.order - b.order),
    }))
})

const unassignedSongs = computed(() => {
  const setlist = detail.value?.setlist
  if (!setlist) return []
  return setlist.songs.filter((song) => song.chapterId === null).sort((a, b) => a.order - b.order)
})

const hasSetlist = computed(
  () =>
    (detail.value?.setlist.songs.length ?? 0) > 0 ||
    (detail.value?.setlist.chapters.length ?? 0) > 0,
)

async function load(silent = false): Promise<void> {
  if (!silent) loading.value = true
  try {
    const [loadedDetail, loadedSettings] = await Promise.all([
      services.queries.getDetail(showId.value),
      services.settings.get(),
    ])
    settings.value = loadedSettings
    detail.value = loadedDetail ?? null
    if (loadedDetail) {
      loadError.value = null
      document.title = `${loadedDetail.title} · 演迹`
    } else {
      loadError.value = '演出不存在或已移入回收站'
    }
  } catch (err) {
    if (!detail.value) loadError.value = errorMessage(err, '加载失败，请重试')
    else showToast(errorMessage(err, '刷新失败'), 'error')
  } finally {
    if (!silent) loading.value = false
  }
}

onMounted(() => {
  void load()
})

function goBack(): void {
  if (router.options.history.state.back) router.back()
  else void router.push('/')
}

function goEdit(): void {
  if (showId.value) void router.push(`/shows/${showId.value}/edit`)
}

async function persist(patch: ShowPatch, successMessage?: string): Promise<boolean> {
  const current = detail.value
  if (!current) return false
  try {
    await services.shows.update(current.id, patch)
    await load(true)
    if (successMessage) showToast(successMessage)
    return true
  } catch (err) {
    showToast(errorMessage(err, '保存失败'), 'error')
    return false
  }
}

async function toggleFavorite(): Promise<void> {
  const current = detail.value
  if (!current || favoriteBusy.value) return
  favoriteBusy.value = true
  try {
    await services.shows.update(current.id, {
      favoritedAt: current.favoritedAt ? null : new Date().toISOString(),
    })
    showToast(current.favoritedAt ? '已取消收藏' : '已收藏')
    await load(true)
  } catch (err) {
    showToast(errorMessage(err, '操作失败'), 'error')
  } finally {
    favoriteBusy.value = false
  }
}

async function duplicateShow(): Promise<void> {
  const current = detail.value
  if (!current) return
  try {
    const copied = await services.shows.copy(current.id)
    showToast('已复制演出')
    void router.push(`/shows/${copied.id}`)
  } catch (err) {
    showToast(errorMessage(err, '复制失败'), 'error')
  }
}

async function confirmDelete(): Promise<void> {
  const current = detail.value
  if (!current || deleting.value) return
  deleting.value = true
  try {
    await services.shows.softDelete(current.id)
    deleteOpen.value = false
    showToast('已移入回收站')
    void router.replace('/')
  } catch (err) {
    showToast(errorMessage(err, '删除失败'), 'error')
  } finally {
    deleting.value = false
  }
}

function joinRefs(refs: DictRefVM[]): string {
  if (refs.length === 0) return '—'
  return refs.map((ref) => (ref.note ? `${ref.label}（${ref.note}）` : ref.label)).join('、')
}

function singleRef(ref: DictRefVM | null): string {
  if (!ref) return '—'
  return ref.note ? `${ref.label}（${ref.note}）` : ref.label
}

function moneyText(money: Money | null): string {
  return money ? formatMoney(money, { withCode: true }) : '—'
}

function ratingText(value: number | null): string {
  return value === null ? '未评分' : `${formatHalfStars(value)} 分`
}

function datePart(value: ISODate | null): string {
  return splitWallDateTime(value).date
}

function timePart(value: ISODate | null): string {
  return splitWallDateTime(value).time
}

function textDraft(current: ShowDetailVM, key: string): string {
  switch (key) {
    case 'title':
      return current.title
    case 'durationMin':
      return current.durationMin === null ? '' : String(current.durationMin)
    case 'memorial':
      return current.memorialText ?? ''
    case 'seat':
      return current.seat ?? ''
    case 'weather':
      return current.weather ?? ''
    case 'oneLiner':
      return current.oneLiner ?? ''
    case 'notes':
      return current.notes ?? ''
    case 'feeling':
      return current.feeling ?? ''
    default:
      return ''
  }
}

function textPatch(key: TextKey, value: string): ShowPatch {
  const clean = value.trim() ? value.trim() : null
  switch (key) {
    case 'memorial':
      return { memorialText: clean }
    case 'seat':
      return { seat: clean }
    case 'weather':
      return { weather: clean }
    case 'oneLiner':
      return { oneLiner: clean }
    case 'notes':
      return { notes: clean }
    case 'feeling':
      return { feeling: clean }
  }
}

function isTextKey(key: string): key is TextKey {
  return (TEXT_KEYS as readonly string[]).includes(key)
}

async function finishEdit(): Promise<void> {
  const key = editingKey.value
  const current = detail.value
  if (!key || !current) {
    editingKey.value = null
    return
  }
  if (key === 'title') {
    const title = draft.value.trim()
    if (!title) {
      showToast('演出名称不能为空', 'error')
      return
    }
    if (title !== current.title) await persist({ title })
    editingKey.value = null
    return
  }
  if (key === 'durationMin') {
    const parsed = parseDurationText(draft.value)
    if (parsed.error) {
      showToast(parsed.error, 'error')
      return
    }
    if (parsed.value !== current.durationMin) await persist({ durationMin: parsed.value })
    editingKey.value = null
    return
  }
  if (isTextKey(key)) {
    if (draft.value !== textDraft(current, key)) await persist(textPatch(key, draft.value))
    editingKey.value = null
    return
  }
  editingKey.value = null
}

async function toggleEdit(key: string): Promise<void> {
  if (editingKey.value === key) {
    await finishEdit()
    return
  }
  if (editingKey.value) {
    await finishEdit()
    if (editingKey.value) return
  }
  editingKey.value = key
  draft.value = detail.value ? textDraft(detail.value, key) : ''
}

function onSaleDate(value: string): void {
  const current = detail.value
  if (!current) return
  void persist({ saleStartAt: joinWallDateTime(value, timePart(current.saleStartAt)) })
}

function onSaleTime(value: string): void {
  const current = detail.value
  if (!current) return
  void persist({ saleStartAt: joinWallDateTime(datePart(current.saleStartAt), value) })
}

function onStartDate(value: string): void {
  const current = detail.value
  if (!current) return
  void persist({ startAt: joinWallDateTime(value, timePart(current.startAt)) })
}

function onStartTime(value: string): void {
  const current = detail.value
  if (!current) return
  void persist({ startAt: joinWallDateTime(datePart(current.startAt), value) })
}

function onEndDate(value: string): void {
  const current = detail.value
  if (!current) return
  const time = current.endAt
    ? timePart(current.endAt)
    : timePart(current.endAtResolution?.at ?? null)
  void persist({ endAt: joinWallDateTime(value, time) })
}

function onEndTime(value: string): void {
  const current = detail.value
  if (!current) return
  const date = current.endAt
    ? datePart(current.endAt)
    : datePart(current.endAtResolution?.at ?? null)
  void persist({ endAt: joinWallDateTime(date, value) })
}

function setBgMode(value: string | number): void {
  const current = detail.value
  if (!current) return
  const bg = current.bg
  if (value === 'solid') {
    void persist({ bg: { ...bg, mode: 'solid', end: null } })
    return
  }
  void persist({
    bg: { ...bg, mode: 'gradient', end: bg.end ?? DEFAULT_CARD_BG.end ?? bg.start },
  })
}

function setBgStart(hex: string): void {
  const current = detail.value
  if (!current) return
  void persist({ bg: { ...current.bg, start: hex } })
}

function setBgEnd(hex: string): void {
  const current = detail.value
  if (!current) return
  void persist({ bg: { ...current.bg, end: hex } })
}

function setBgText(hex: string): void {
  const current = detail.value
  if (!current) return
  void persist({ bg: { ...current.bg, textColor: hex } })
}

function pickRandom(list: readonly string[]): string {
  return list[Math.floor(Math.random() * list.length)] ?? '#000000'
}

function randomBg(): void {
  const current = detail.value
  if (!current) return
  const bg = current.bg
  void persist({
    bg: {
      ...bg,
      start: pickRandom(BG_COLOR_PRESETS),
      end: bg.mode === 'gradient' ? pickRandom(BG_COLOR_PRESETS) : null,
      textColor: pickRandom(BG_TEXT_PRESETS),
    },
  })
}

function resetBg(): void {
  void persist({ bg: { ...DEFAULT_CARD_BG } })
}

function swatchStyle(bg: CardBg): Record<string, string> {
  return cardSurfaceStyle(bg)
}
</script>

<template>
  <div class="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-ink text-ink-foreground">
    <div class="pt-safe px-safe sticky top-0 z-20 border-b border-white/10 bg-ink/90 backdrop-blur">
      <div class="flex h-14 items-center justify-between gap-2 px-3">
        <IconButton icon="arrow-left" label="返回" variant="dark" @click="goBack" />
        <div v-if="detail" class="flex items-center gap-1.5">
          <IconButton
            icon="star"
            :label="detail.favoritedAt ? '取消收藏' : '收藏'"
            variant="dark"
            :class="detail.favoritedAt ? '!text-amber-300' : ''"
            :disabled="favoriteBusy"
            @click="void toggleFavorite()"
          />
          <IconButton icon="copy" label="复制演出" variant="dark" @click="void duplicateShow()" />
          <IconButton icon="pen" label="编辑演出" variant="dark" @click="goEdit" />
          <IconButton icon="trash" label="删除演出" variant="dark" @click="deleteOpen = true" />
        </div>
      </div>
    </div>

    <main class="flex-1 pb-12">
      <p v-if="loading && !detail" role="status" class="py-20 text-center text-sm text-ink-muted">
        正在加载…
      </p>

      <div
        v-else-if="loadError && !detail"
        class="flex flex-col items-center gap-3 px-6 py-20 text-center"
        role="alert"
      >
        <p class="text-sm text-ink-muted">{{ loadError }}</p>
        <button type="button" class="min-h-11 rounded-xl bg-white/15 px-4 text-sm" @click="goBack">
          返回
        </button>
      </div>

      <template v-else-if="detail">
        <MediaImage
          :hash="detail.coverHash"
          :alt="`${detail.title} 封面`"
          eager
          class="aspect-[3/4] w-full bg-black/40 text-white"
        />

        <div class="px-4 pt-4">
          <div v-if="editingKey === 'title'" class="flex flex-col gap-2">
            <TextField v-model="draft" placeholder="演出名称" aria-label="演出名称" />
            <button
              type="button"
              class="min-h-10 self-end rounded-xl bg-white/15 px-4 text-xs font-medium"
              @click="void toggleEdit('title')"
            >
              完成
            </button>
          </div>
          <div v-else class="flex items-start gap-2">
            <h1 class="min-w-0 flex-1 text-xl leading-snug font-semibold">{{ detail.title }}</h1>
            <button
              type="button"
              class="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full text-ink-muted active:bg-white/10"
              aria-label="编辑演出名称"
              @click="void toggleEdit('title')"
            >
              <AppIcon name="pen" class="text-xs" />
            </button>
          </div>

          <div class="mt-2 flex flex-wrap items-center gap-2">
            <span
              v-if="detail.stage === 'past' && detail.daysSinceStart !== null"
              class="rounded-full bg-white/10 px-2.5 py-1 text-xs"
            >
              已过去 {{ detail.daysSinceStart }} 天
            </span>
            <span v-if="detail.favoritedAt" class="rounded-full bg-white/10 px-2.5 py-1 text-xs">
              已收藏
            </span>
          </div>

          <div role="tablist" aria-label="演出详情页签" class="mt-4 grid grid-cols-2 gap-2">
            <button
              id="tab-info"
              type="button"
              role="tab"
              :aria-selected="activeTab === 'info'"
              aria-controls="panel-info"
              class="min-h-11 rounded-xl text-sm font-medium"
              :class="
                activeTab === 'info' ? 'bg-surface text-foreground' : 'bg-white/10 text-ink-muted'
              "
              @click="activeTab = 'info'"
            >
              演出信息
            </button>
            <button
              id="tab-setlist"
              type="button"
              role="tab"
              :aria-selected="activeTab === 'setlist'"
              aria-controls="panel-setlist"
              class="min-h-11 rounded-xl text-sm font-medium"
              :class="
                activeTab === 'setlist'
                  ? 'bg-surface text-foreground'
                  : 'bg-white/10 text-ink-muted'
              "
              @click="activeTab = 'setlist'"
            >
              演出歌单
            </button>
          </div>
        </div>

        <section
          v-if="activeTab === 'info'"
          id="panel-info"
          role="tabpanel"
          aria-labelledby="tab-info"
          class="px-4 pt-4"
        >
          <div class="rounded-2xl bg-ink-pill px-4 py-1">
            <template v-for="key in orderedFields" :key="key">
              <!-- 艺人 -->
              <DetailRow
                v-if="key === 'artists'"
                label="艺人"
                :editing="editingKey === 'artists'"
                @toggle="void toggleEdit('artists')"
              >
                <ArtistPicker
                  v-if="editingKey === 'artists'"
                  :model-value="detail.artists.map((item) => item.id)"
                  multiple
                  aria-label="艺人"
                  placeholder="选择或输入艺人"
                  @update:model-value="(ids) => void persist({ artistIds: ids })"
                />
                <span v-else>{{ joinRefs(detail.artists) }}</span>
              </DetailRow>

              <!-- 嘉宾 -->
              <DetailRow
                v-else-if="key === 'guests'"
                label="嘉宾"
                :editing="editingKey === 'guests'"
                @toggle="void toggleEdit('guests')"
              >
                <ArtistPicker
                  v-if="editingKey === 'guests'"
                  :model-value="detail.guests.map((item) => item.id)"
                  multiple
                  aria-label="嘉宾"
                  placeholder="选择或输入嘉宾"
                  @update:model-value="(ids) => void persist({ guestIds: ids })"
                />
                <span v-else>{{ joinRefs(detail.guests) }}</span>
              </DetailRow>

              <!-- 主题 / 剧目 -->
              <DetailRow
                v-else-if="key === 'theme'"
                label="主题 / 剧目"
                :editing="editingKey === 'theme'"
                @toggle="void toggleEdit('theme')"
              >
                <EnumPicker
                  v-if="editingKey === 'theme'"
                  name="theme"
                  :model-value="detail.theme ? [detail.theme.id] : []"
                  aria-label="主题 / 剧目"
                  placeholder="选择或输入主题 / 剧目"
                  @update:model-value="(ids) => void persist({ themeId: ids[0] ?? null })"
                />
                <span v-else>{{ singleRef(detail.theme) }}</span>
              </DetailRow>

              <!-- 开售时间 -->
              <DetailRow
                v-else-if="key === 'saleStartAt'"
                label="开售时间"
                :editing="editingKey === 'saleStartAt'"
                @toggle="void toggleEdit('saleStartAt')"
              >
                <div v-if="editingKey === 'saleStartAt'" class="flex flex-wrap gap-2">
                  <DateField
                    :model-value="datePart(detail.saleStartAt)"
                    aria-label="开售日期"
                    allow-clear
                    clear-label="清除开售日期"
                    @update:model-value="onSaleDate"
                  />
                  <TimeField
                    :model-value="timePart(detail.saleStartAt)"
                    aria-label="开售时间"
                    allow-clear
                    clear-label="清除开售时间"
                    @update:model-value="onSaleTime"
                  />
                </div>
                <span v-else>{{ formatWallLabel(detail.saleStartAt, '—') }}</span>
              </DetailRow>

              <!-- 演出时间 -->
              <DetailRow
                v-else-if="key === 'startAt'"
                label="演出时间"
                :editing="editingKey === 'startAt'"
                @toggle="void toggleEdit('startAt')"
              >
                <div v-if="editingKey === 'startAt'" class="flex flex-wrap gap-2">
                  <DateField
                    :model-value="datePart(detail.startAt)"
                    aria-label="演出日期"
                    @update:model-value="onStartDate"
                  />
                  <TimeField
                    :model-value="timePart(detail.startAt)"
                    aria-label="演出时间（可留空）"
                    allow-clear
                    clear-label="清除演出时间"
                    @update:model-value="onStartTime"
                  />
                </div>
                <span v-else>{{ formatWallLabel(detail.startAt, '时间待定') }}</span>
              </DetailRow>

              <!-- 结束时间 -->
              <DetailRow
                v-else-if="key === 'endAt'"
                label="结束时间"
                :editing="editingKey === 'endAt'"
                @toggle="void toggleEdit('endAt')"
              >
                <div v-if="editingKey === 'endAt'" class="flex flex-wrap gap-2">
                  <DateField
                    :model-value="datePart(detail.endAt)"
                    aria-label="结束日期（可留空）"
                    allow-clear
                    clear-label="清除结束日期"
                    @update:model-value="onEndDate"
                  />
                  <TimeField
                    :model-value="timePart(detail.endAt)"
                    aria-label="结束时间（可留空）"
                    allow-clear
                    clear-label="清除结束时间"
                    @update:model-value="onEndTime"
                  />
                </div>
                <span v-else>
                  {{ formatWallLabel(detail.endAtResolution?.at ?? null, '—') }}
                  <span v-if="detail.endAtResolution?.derived" class="ml-1 text-xs text-ink-muted">
                    （自动计算）
                  </span>
                </span>
              </DetailRow>

              <!-- 时长 -->
              <DetailRow
                v-else-if="key === 'durationMin'"
                label="时长"
                :editing="editingKey === 'durationMin'"
                @toggle="void toggleEdit('durationMin')"
              >
                <div v-if="editingKey === 'durationMin'" class="flex items-center gap-2">
                  <TextField
                    v-model="draft"
                    inputmode="numeric"
                    placeholder="如 150"
                    aria-label="时长（分钟）"
                  />
                  <span class="shrink-0 text-xs text-ink-muted">分钟</span>
                </div>
                <span v-else>{{
                  detail.durationMin === null ? '—' : `${detail.durationMin} 分钟`
                }}</span>
              </DetailRow>

              <!-- 城市 -->
              <DetailRow
                v-else-if="key === 'city'"
                label="城市"
                :editing="editingKey === 'city'"
                @toggle="void toggleEdit('city')"
              >
                <EnumPicker
                  v-if="editingKey === 'city'"
                  name="city"
                  :model-value="detail.city.id ? [detail.city.id] : []"
                  :clearable="false"
                  aria-label="城市"
                  placeholder="选择或输入城市"
                  @update:model-value="(ids) => void persist({ cityId: ids[0] ?? '' })"
                />
                <span v-else>{{ detail.city.label }}</span>
              </DetailRow>

              <!-- 演出场馆 -->
              <DetailRow
                v-else-if="key === 'venue'"
                label="场馆"
                :editing="editingKey === 'venue'"
                @toggle="void toggleEdit('venue')"
              >
                <EnumPicker
                  v-if="editingKey === 'venue'"
                  name="venue"
                  :model-value="detail.venue.id ? [detail.venue.id] : []"
                  :clearable="false"
                  aria-label="演出场馆"
                  placeholder="选择或输入演出场馆"
                  @update:model-value="(ids) => void persist({ venueId: ids[0] ?? '' })"
                />
                <span v-else>{{ detail.venue.label }}</span>
              </DetailRow>

              <!-- 演出类型 -->
              <DetailRow
                v-else-if="key === 'type'"
                label="类型"
                :editing="editingKey === 'type'"
                @toggle="void toggleEdit('type')"
              >
                <EnumPicker
                  v-if="editingKey === 'type'"
                  name="showType"
                  :model-value="detail.type.id ? [detail.type.id] : []"
                  :clearable="false"
                  aria-label="演出类型"
                  placeholder="选择或输入演出类型"
                  @update:model-value="(ids) => void persist({ typeId: ids[0] ?? '' })"
                />
                <span v-else>{{ detail.type.label }}</span>
              </DetailRow>

              <!-- 演出状态 -->
              <DetailRow
                v-else-if="key === 'status'"
                label="状态"
                :editing="editingKey === 'status'"
                @toggle="void toggleEdit('status')"
              >
                <EnumPicker
                  v-if="editingKey === 'status'"
                  name="showStatus"
                  :model-value="detail.status.id ? [detail.status.id] : []"
                  :clearable="false"
                  aria-label="演出状态"
                  placeholder="选择演出状态"
                  @update:model-value="(ids) => void persist({ statusId: ids[0] ?? '' })"
                />
                <span v-else>{{ detail.status.label }}</span>
              </DetailRow>

              <!-- 自定义纪念场次 -->
              <DetailRow
                v-else-if="key === 'memorial'"
                label="纪念场次"
                :editing="editingKey === 'memorial'"
                @toggle="void toggleEdit('memorial')"
              >
                <TextField
                  v-if="editingKey === 'memorial'"
                  v-model="draft"
                  :maxlength="50"
                  placeholder="如：第 100 场"
                  aria-label="自定义纪念场次"
                />
                <span v-else>{{ textOrDash(detail.memorialText) }}</span>
              </DetailRow>

              <!-- 标签 -->
              <DetailRow
                v-else-if="key === 'tags'"
                label="标签"
                :editing="editingKey === 'tags'"
                @toggle="void toggleEdit('tags')"
              >
                <EnumPicker
                  v-if="editingKey === 'tags'"
                  name="tag"
                  :model-value="detail.tags.map((item) => item.id)"
                  multiple
                  aria-label="标签"
                  placeholder="选择或新建标签"
                  @update:model-value="(ids) => void persist({ tagIds: ids })"
                />
                <span v-else>{{ joinRefs(detail.tags) }}</span>
              </DetailRow>

              <!-- 购买渠道 -->
              <DetailRow
                v-else-if="key === 'channel'"
                label="渠道"
                :editing="editingKey === 'channel'"
                @toggle="void toggleEdit('channel')"
              >
                <EnumPicker
                  v-if="editingKey === 'channel'"
                  name="channel"
                  :model-value="detail.channel ? [detail.channel.id] : []"
                  aria-label="购买渠道"
                  placeholder="选择或输入购买渠道"
                  @update:model-value="(ids) => void persist({ channelId: ids[0] ?? null })"
                />
                <span v-else>{{ singleRef(detail.channel) }}</span>
              </DetailRow>

              <!-- 票价 -->
              <DetailRow
                v-else-if="key === 'price'"
                label="票价"
                :editing="editingKey === 'price'"
                @toggle="void toggleEdit('price')"
              >
                <MoneyInput
                  v-if="editingKey === 'price'"
                  :model-value="detail.price"
                  aria-label="票价"
                  @update:model-value="(value) => void persist({ price: value })"
                />
                <span v-else>{{ moneyText(detail.price) }}</span>
              </DetailRow>

              <!-- 实付 -->
              <DetailRow
                v-else-if="key === 'paid'"
                label="实付"
                :editing="editingKey === 'paid'"
                @toggle="void toggleEdit('paid')"
              >
                <MoneyInput
                  v-if="editingKey === 'paid'"
                  :model-value="detail.paid"
                  aria-label="实付"
                  @update:model-value="(value) => void persist({ paid: value })"
                />
                <span v-else>{{ moneyText(detail.paid) }}</span>
              </DetailRow>

              <!-- 座位 -->
              <DetailRow
                v-else-if="key === 'seat'"
                label="座位"
                :editing="editingKey === 'seat'"
                @toggle="void toggleEdit('seat')"
              >
                <TextField
                  v-if="editingKey === 'seat'"
                  v-model="draft"
                  :maxlength="80"
                  placeholder="如：内场 A 区 1 排 1 号"
                  aria-label="座位"
                />
                <span v-else>{{ textOrDash(detail.seat) }}</span>
              </DetailRow>

              <!-- 评分 -->
              <DetailRow
                v-else-if="key === 'rating'"
                label="评分"
                :editing="editingKey === 'rating'"
                @toggle="void toggleEdit('rating')"
              >
                <StarRating
                  v-if="editingKey === 'rating'"
                  :model-value="detail.ratingHalfStars"
                  aria-label="评分"
                  @update:model-value="(value) => void persist({ ratingHalfStars: value })"
                />
                <div v-else class="flex items-center gap-2">
                  <StarRating :model-value="detail.ratingHalfStars" readonly aria-label="评分" />
                  <span class="sr-only">{{ ratingText(detail.ratingHalfStars) }}</span>
                </div>
              </DetailRow>

              <!-- 当天天气 -->
              <DetailRow
                v-else-if="key === 'weather'"
                label="当天天气"
                :editing="editingKey === 'weather'"
                @toggle="void toggleEdit('weather')"
              >
                <TextField
                  v-if="editingKey === 'weather'"
                  v-model="draft"
                  :maxlength="50"
                  placeholder="如：晴，微风"
                  aria-label="当天天气"
                />
                <span v-else>{{ textOrDash(detail.weather) }}</span>
              </DetailRow>

              <!-- 长评短说 -->
              <DetailRow
                v-else-if="key === 'oneLiner'"
                label="长评短说"
                :editing="editingKey === 'oneLiner'"
                @toggle="void toggleEdit('oneLiner')"
              >
                <TextField
                  v-if="editingKey === 'oneLiner'"
                  v-model="draft"
                  :maxlength="100"
                  placeholder="一句话记录这场演出"
                  aria-label="长评短说"
                />
                <span v-else>{{ textOrDash(detail.oneLiner) }}</span>
              </DetailRow>

              <!-- 备注 -->
              <DetailRow
                v-else-if="key === 'notes'"
                label="备注"
                :editing="editingKey === 'notes'"
                @toggle="void toggleEdit('notes')"
              >
                <TextField
                  v-if="editingKey === 'notes'"
                  v-model="draft"
                  multiline
                  :rows="4"
                  placeholder="想记下的都可以写在这里"
                  aria-label="备注"
                />
                <span v-else class="whitespace-pre-wrap">{{
                  textOrDash(detail.notes, '暂无数据')
                }}</span>
              </DetailRow>

              <!-- 感受 -->
              <DetailRow
                v-else-if="key === 'feeling'"
                label="感受"
                :editing="editingKey === 'feeling'"
                @toggle="void toggleEdit('feeling')"
              >
                <TextField
                  v-if="editingKey === 'feeling'"
                  v-model="draft"
                  multiline
                  :rows="3"
                  placeholder="看完之后的感受"
                  aria-label="感受"
                />
                <span v-else class="whitespace-pre-wrap">{{
                  textOrDash(detail.feeling, '暂无数据')
                }}</span>
              </DetailRow>

              <!-- 卡片背景色 -->
              <DetailRow
                v-else-if="key === 'bg'"
                label="背景色"
                :editing="editingKey === 'bg'"
                @toggle="void toggleEdit('bg')"
              >
                <div v-if="editingKey === 'bg'" class="flex flex-col gap-3">
                  <ChipGroup
                    :model-value="detail.bg.mode"
                    :options="bgModeOptions"
                    group-label="背景模式"
                    @update:model-value="setBgMode"
                  />
                  <ColorField
                    :model-value="detail.bg.start"
                    label="起始色"
                    :presets="BG_COLOR_PRESETS"
                    @update:model-value="setBgStart"
                  />
                  <ColorField
                    v-if="detail.bg.mode === 'gradient'"
                    :model-value="detail.bg.end ?? detail.bg.start"
                    label="结束色"
                    :presets="BG_COLOR_PRESETS"
                    @update:model-value="setBgEnd"
                  />
                  <ColorField
                    :model-value="detail.bg.textColor"
                    label="字体色"
                    :presets="BG_TEXT_PRESETS"
                    @update:model-value="setBgText"
                  />
                  <div class="flex gap-2">
                    <button
                      type="button"
                      class="min-h-10 rounded-xl bg-white/15 px-3 text-xs font-medium"
                      @click="randomBg"
                    >
                      随机配色
                    </button>
                    <button
                      type="button"
                      class="min-h-10 rounded-xl bg-white/15 px-3 text-xs font-medium"
                      @click="resetBg"
                    >
                      恢复默认
                    </button>
                  </div>
                </div>
                <div v-else class="flex items-center gap-5">
                  <div class="flex flex-col items-center gap-1">
                    <span
                      class="size-7 rounded-full border border-white/20"
                      :style="swatchStyle(detail.bg)"
                    />
                    <span class="text-[11px] text-ink-muted">渐变</span>
                  </div>
                  <div class="flex flex-col items-center gap-1">
                    <span
                      class="size-7 rounded-full border border-white/20"
                      :style="{ backgroundColor: detail.bg.textColor }"
                    />
                    <span class="text-[11px] text-ink-muted">字体色</span>
                  </div>
                </div>
              </DetailRow>

              <!-- 场馆座位图 -->
              <DetailRow
                v-else-if="key === 'seatMap'"
                label="座位图"
                :editing="editingKey === 'seatMap'"
                @toggle="void toggleEdit('seatMap')"
              >
                <ImageField
                  v-if="editingKey === 'seatMap'"
                  :model-value="detail.seatMapHash ? { hash: detail.seatMapHash } : null"
                  kind="seatMap"
                  label="场馆座位图"
                  @update:model-value="(value) => void persist({ seatMap: value })"
                />
                <MediaImage
                  v-else-if="detail.seatMapHash"
                  :hash="detail.seatMapHash"
                  alt="场馆座位图"
                  class="aspect-video w-full rounded-xl bg-black/40 text-white"
                />
                <span v-else>—</span>
              </DetailRow>
            </template>
          </div>
        </section>

        <section
          v-else
          id="panel-setlist"
          role="tabpanel"
          aria-labelledby="tab-setlist"
          class="px-4 pt-4"
        >
          <div
            v-if="!hasSetlist"
            class="rounded-2xl bg-ink-pill px-4 py-10 text-center text-sm text-ink-muted"
          >
            暂无歌单，可在编辑页添加歌曲与章节
          </div>
          <div v-else class="flex flex-col gap-4">
            <section
              v-if="unassignedSongs.length > 0"
              class="rounded-2xl bg-ink-pill px-4 py-3"
              aria-label="未分配歌曲"
            >
              <h2 class="mb-2 text-sm font-semibold text-ink-muted">未分配</h2>
              <ol class="flex flex-col gap-1.5">
                <li v-for="(song, index) in unassignedSongs" :key="song.id" class="text-sm">
                  <span class="text-ink-muted">{{ index + 1 }}.</span> {{ song.title }}
                  <span v-if="song.singers.length > 0" class="text-xs text-ink-muted">
                    — {{ song.singers.join(' / ') }}
                  </span>
                </li>
              </ol>
            </section>
            <section
              v-for="chapter in setlistChapters"
              :key="chapter.id"
              class="rounded-2xl bg-ink-pill px-4 py-3"
            >
              <h2 class="mb-2 text-sm font-semibold">{{ chapter.title }}</h2>
              <p v-if="chapter.songs.length === 0" class="text-xs text-ink-muted">暂无歌曲</p>
              <ol v-else class="flex flex-col gap-1.5">
                <li v-for="(song, index) in chapter.songs" :key="song.id" class="text-sm">
                  <span class="text-ink-muted">{{ index + 1 }}.</span> {{ song.title }}
                  <span v-if="song.singers.length > 0" class="text-xs text-ink-muted">
                    — {{ song.singers.join(' / ') }}
                  </span>
                </li>
              </ol>
            </section>
          </div>
        </section>
      </template>
    </main>

    <ConfirmDialog
      :open="deleteOpen"
      title="删除演出"
      :message="`「${detail?.title ?? ''}」将被移入回收站，可随时恢复。`"
      confirm-text="移入回收站"
      destructive
      :loading="deleting"
      @update:open="deleteOpen = $event"
      @confirm="void confirmDelete()"
    />
  </div>
</template>
