<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'

import { useServices } from '@/app/providers'
import AppBar from '@/ui/components/AppBar.vue'
import AppIcon from '@/ui/components/AppIcon.vue'
import AppSwitch from '@/ui/components/AppSwitch.vue'
import ArtistPicker from '@/ui/components/ArtistPicker.vue'
import ChipGroup from '@/ui/components/ChipGroup.vue'
import ColorField from '@/ui/components/ColorField.vue'
import DateField from '@/ui/components/DateField.vue'
import EnumPicker from '@/ui/components/EnumPicker.vue'
import FormField from '@/ui/components/FormField.vue'
import IconButton from '@/ui/components/IconButton.vue'
import ImageField from '@/ui/components/ImageField.vue'
import MoneyInput from '@/ui/components/MoneyInput.vue'
import SetlistTab from '@/ui/components/SetlistTab.vue'
import StarRating from '@/ui/components/StarRating.vue'
import TextField from '@/ui/components/TextField.vue'
import TimeField from '@/ui/components/TimeField.vue'
import Button from '@/ui/components/ui/button/Button.vue'
import { showToast } from '@/ui/composables/use-toast'
import {
  BG_COLOR_PRESETS,
  BG_TEXT_PRESETS,
  DEFAULT_CARD_BG,
  DEFAULT_STATUS_CODE,
} from '@/domain/constants'
import { joinWallDateTime, splitWallDateTime } from '@/domain/datetime'
import { defaultFieldConfig, normalizeFieldConfig, visibleFields } from '@/domain/fields'
import { resolveEndAt } from '@/domain/stage'
import { errorMessage } from '@/ui/lib/errors'
import { extractCoverPrimaryColor, gradientEndColor, readableTextColor } from '@/ui/lib/cover-color'
import { cardSurfaceStyle, formatWallLabel } from '@/ui/lib/format'
import {
  createEmptyShowForm,
  formToInput,
  formToPatch,
  parseDurationText,
  setDateTimePart,
  showToForm,
  validateShowForm,
  type ShowFormErrors,
  type ShowFormState,
} from '@/ui/lib/show-form'
import type { ISODate, Settings, Show } from '@/domain/types'
import type { ChipOption } from '@/ui/components/chip-option'

const route = useRoute()
const router = useRouter()
const services = useServices()

const showId = computed<string | null>(() => {
  const param = route.params.id
  return typeof param === 'string' && param ? param : null
})
const isEdit = computed(() => showId.value !== null)

// 表单加载
const loading = ref(true)
const loadError = ref<string | null>(null)
const settings = ref<Settings | null>(null)
const original = ref<Show | null>(null)
const errors = ref<ShowFormErrors>({})
const activeTab = ref<'info' | 'setlist'>('info')
const form = reactive<ShowFormState>(createEmptyShowForm({ normalStatusId: '', currency: 'CNY' }))
let loadSequence = 0
const savedSnapshot = ref<string | null>(null)
let skipLeaveGuard = false

function snapshotForm(): string {
  return JSON.stringify(form)
}

function markFormSaved(): void {
  savedSnapshot.value = snapshotForm()
}

/** 加载完成前的 null 快照视为无未保存修改，避免加载中/加载失败误提示 */
const hasUnsavedChanges = computed(
  () => savedSnapshot.value !== null && snapshotForm() !== savedSnapshot.value,
)

function confirmLeave(): boolean {
  if (skipLeaveGuard || !hasUnsavedChanges.value) {
    return true
  }
  return window.confirm('当前修改还未保存，确定要退出吗？')
}

function onBeforeUnload(event: BeforeUnloadEvent): void {
  if (skipLeaveGuard || !hasUnsavedChanges.value) {
    return
  }
  event.preventDefault()
  event.returnValue = ''
}

onMounted(() => {
  window.addEventListener('beforeunload', onBeforeUnload)
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
})

onBeforeRouteLeave(() => confirmLeave())

async function leaveTo(path: string): Promise<void> {
  skipLeaveGuard = true
  try {
    await router.replace(path)
  } finally {
    skipLeaveGuard = false
  }
}

async function loadNormalStatusId(): Promise<string> {
  const items = await services.dict.list('showStatus', { includeHidden: true })
  return items.find((item) => item.builtinCode === DEFAULT_STATUS_CODE)?.id ?? ''
}

async function loadForm(): Promise<void> {
  const sequence = ++loadSequence
  loading.value = true
  loadError.value = null
  errors.value = {}
  activeTab.value = 'info'
  savedSnapshot.value = null
  try {
    const [loadedSettings, normalStatusId] = await Promise.all([
      services.settings.get(),
      loadNormalStatusId(),
    ])
    if (sequence !== loadSequence) {
      return
    }
    settings.value = loadedSettings
    if (showId.value) {
      const show = await services.shows.get(showId.value)
      if (sequence !== loadSequence) {
        return
      }
      if (!show || show.deletedAt) {
        original.value = null
        loadError.value = '演出不存在或已移入回收站'
        return
      }
      original.value = show
      Object.assign(form, showToForm(show))
    } else {
      original.value = null
      Object.assign(
        form,
        createEmptyShowForm({ normalStatusId, currency: loadedSettings.currency }),
      )
    }
    markFormSaved()
  } catch (err) {
    if (sequence === loadSequence) {
      loadError.value = errorMessage(err, '加载失败，请重试')
    }
  } finally {
    if (sequence === loadSequence) {
      loading.value = false
    }
  }
}

watch(
  showId,
  () => {
    void loadForm()
  },
  { immediate: true },
)

// 字段配置与输入定位
const fieldConfig = computed(() =>
  normalizeFieldConfig(settings.value?.showFieldConfig ?? defaultFieldConfig()),
)
const orderedFields = computed(() => visibleFields(fieldConfig.value))

function fieldId(key: string): string {
  return `field-${key}`
}

function inputId(key: string): string {
  return `input-${key}`
}

// 时长与结束时间推导
const parsedDuration = computed(() => parseDurationText(form.durationText))
const durationError = computed(() => parsedDuration.value.error)
const derivedEnd = computed(() =>
  resolveEndAt({
    startAt: form.startAt,
    endAt: form.endAt,
    durationMin: parsedDuration.value.value,
  }),
)
const endAtDisplay = computed<ISODate | null>(() => {
  if (form.endAt) {
    return form.endAt
  }
  const resolution = derivedEnd.value
  return resolution?.derived ? resolution.at : null
})

function datePart(value: ISODate | null): string {
  return splitWallDateTime(value).date
}

function timePart(value: ISODate | null): string {
  return splitWallDateTime(value).time
}

function onDatePart(field: 'saleStartAt' | 'startAt' | 'endAt', date: string): void {
  if (field === 'endAt') {
    form.endAt = joinWallDateTime(date, timePart(endAtDisplay.value))
    return
  }
  form[field] = setDateTimePart(form[field], 'date', date)
}

function onTimePart(field: 'saleStartAt' | 'startAt' | 'endAt', time: string): void {
  if (field === 'endAt') {
    form.endAt = joinWallDateTime(datePart(endAtDisplay.value), time)
    return
  }
  form[field] = setDateTimePart(form[field], 'time', time)
}

// 卡片样式与背景
const cardStyleOptions: ChipOption[] = [
  { value: 'standard', label: '标准' },
  { value: 'emphasis', label: '强化' },
  { value: 'faded', label: '淡化' },
]
const bgModeOptions: ChipOption[] = [
  { value: 'gradient', label: '渐变' },
  { value: 'solid', label: '纯色' },
]
const bgPreviewStyle = computed(() => cardSurfaceStyle(form.bg))

function setCardStyle(value: string | number): void {
  form.cardStyle = value === 'emphasis' || value === 'faded' ? value : 'standard'
}

function setBgMode(value: string | number): void {
  if (value === 'solid') {
    form.bg = { ...form.bg, mode: 'solid', end: null }
    return
  }
  form.bg = {
    ...form.bg,
    mode: 'gradient',
    end: form.bg.end ?? DEFAULT_CARD_BG.end ?? form.bg.start,
  }
}

function setBgStart(hex: string): void {
  form.bg = { ...form.bg, start: hex }
}

function setBgEnd(hex: string): void {
  form.bg = { ...form.bg, end: hex }
}

function setBgText(hex: string): void {
  form.bg = { ...form.bg, textColor: hex }
}

function pickRandom(list: readonly string[]): string {
  const index = Math.floor(Math.random() * list.length)
  return list[index] ?? '#000000'
}

function randomBg(): void {
  form.bg = {
    ...form.bg,
    start: pickRandom(BG_COLOR_PRESETS),
    end: form.bg.mode === 'gradient' ? pickRandom(BG_COLOR_PRESETS) : null,
    textColor: pickRandom(BG_TEXT_PRESETS),
  }
}

function resetBg(): void {
  form.bg = { ...DEFAULT_CARD_BG }
}

// 读取封面主色作为卡片配色
const pickingCoverColor = ref(false)

function applyCoverPrimaryColor(primary: string): void {
  form.bg = {
    ...form.bg,
    start: primary,
    end: form.bg.mode === 'gradient' ? gradientEndColor(primary) : null,
    textColor: readableTextColor(primary),
  }
}

async function pickCoverColor(): Promise<void> {
  const cover = form.cover
  if (!cover || pickingCoverColor.value) {
    return
  }
  pickingCoverColor.value = true
  try {
    const blob = await services.media.get(cover.hash)
    if (!blob) {
      throw new Error('封面图片尚未就绪，请稍后重试')
    }
    const primary = await extractCoverPrimaryColor(blob)
    applyCoverPrimaryColor(primary)
    showToast('已读取封面主色')
  } catch (err) {
    showToast(errorMessage(err, '读取封面颜色失败，请重试'), 'error')
  } finally {
    pickingCoverColor.value = false
  }
}

function onCalendarSyncToggle(): void {
  showToast('该功能敬请期待')
}

// 保存与复制
const saving = ref(false)

async function duplicate(): Promise<void> {
  const id = showId.value
  if (!id || saving.value) {
    return
  }
  if (
    hasUnsavedChanges.value &&
    !window.confirm('当前修改还未保存，复制将丢弃未保存的修改，是否继续？')
  ) {
    return
  }
  saving.value = true
  try {
    const copied = await services.shows.copy(id)
    showToast('已复制演出')
    await leaveTo(`/shows/${copied.id}/edit`)
  } catch (err) {
    showToast(errorMessage(err, '复制失败'), 'error')
  } finally {
    saving.value = false
  }
}

async function save(): Promise<void> {
  if (saving.value) {
    return
  }
  const nextErrors = validateShowForm(form)
  errors.value = nextErrors
  const firstKey = Object.keys(nextErrors)[0]
  if (firstKey) {
    activeTab.value = 'info'
    showToast('请检查标红的必填项或格式', 'error')
    await nextTick()
    const element = document.getElementById(fieldId(firstKey))
    if (element && typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
    return
  }
  saving.value = true
  try {
    if (isEdit.value && showId.value) {
      const updated = await services.shows.update(showId.value, formToPatch(form))
      showToast('已保存')
      markFormSaved()
      await leaveTo(`/shows/${updated.id}`)
    } else {
      const created = await services.shows.create(formToInput(form))
      showToast('已创建演出')
      markFormSaved()
      await leaveTo(`/shows/${created.id}`)
    }
  } catch (err) {
    showToast(errorMessage(err, '保存失败'), 'error')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="mx-auto flex min-h-dvh w-full max-w-md flex-col">
    <AppBar
      :title="isEdit ? '编辑演出' : '新建演出'"
      :fallback-to="isEdit && showId ? `/shows/${showId}` : '/'"
    >
      <template #actions>
        <IconButton
          v-if="isEdit && !loadError"
          icon="copy"
          label="复制演出"
          variant="plain"
          :disabled="saving"
          @click="void duplicate()"
        />
        <IconButton
          icon="gear"
          label="页面字段配置"
          variant="plain"
          @click="void router.push('/settings/fields')"
        />
      </template>
    </AppBar>

    <main class="flex-1 pb-32">
      <p v-if="loading" role="status" class="px-4 py-16 text-center text-sm text-muted-foreground">
        正在加载…
      </p>

      <div
        v-else-if="loadError"
        class="mx-4 flex flex-col items-center gap-3 rounded-2xl bg-surface px-6 py-12 text-center"
        role="alert"
      >
        <p class="text-sm text-destructive">{{ loadError }}</p>
        <button
          type="button"
          class="min-h-11 rounded-xl bg-secondary px-4 text-sm font-medium"
          @click="void router.replace(showId ? `/shows/${showId}` : '/')"
        >
          返回
        </button>
      </div>

      <template v-else>
        <div class="px-4 pt-3">
          <div
            role="tablist"
            aria-label="演出编辑页签"
            class="flex gap-1 rounded-2xl bg-surface p-1"
          >
            <button
              id="editor-tab-info"
              type="button"
              role="tab"
              :aria-selected="activeTab === 'info'"
              aria-controls="editor-panel-info"
              class="min-h-11 flex-1 rounded-xl text-sm font-medium transition-colors"
              :class="
                activeTab === 'info'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground'
              "
              @click="activeTab = 'info'"
            >
              演出信息
            </button>
            <button
              id="editor-tab-setlist"
              type="button"
              role="tab"
              :aria-selected="activeTab === 'setlist'"
              aria-controls="editor-panel-setlist"
              class="min-h-11 flex-1 rounded-xl text-sm font-medium transition-colors"
              :class="
                activeTab === 'setlist'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground'
              "
              @click="activeTab = 'setlist'"
            >
              演出歌单
            </button>
          </div>
        </div>

        <form class="flex flex-col gap-3.5 px-4 pt-3" novalidate @submit.prevent="void save()">
          <div
            v-show="activeTab === 'info'"
            id="editor-panel-info"
            role="tabpanel"
            aria-labelledby="editor-tab-info"
            class="flex flex-col gap-3.5"
          >
            <template v-for="key in orderedFields" :key="key">
              <!-- 封面图 -->
              <div v-if="key === 'cover'" :id="fieldId('cover')" class="rounded-2xl bg-surface p-4">
                <FormField label="封面图">
                  <ImageField v-model="form.cover" kind="cover" label="封面图" />
                </FormField>
              </div>

              <!-- 演出名称 -->
              <div
                v-else-if="key === 'title'"
                :id="fieldId('title')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField
                  label="演出名称"
                  required
                  :for-id="inputId('title')"
                  :error="errors.title"
                >
                  <TextField
                    :id="inputId('title')"
                    v-model="form.title"
                    placeholder="请输入演出名称"
                    :maxlength="120"
                    :aria-invalid="Boolean(errors.title)"
                  />
                </FormField>
              </div>

              <!-- 艺人 -->
              <div
                v-else-if="key === 'artists'"
                :id="fieldId('artists')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="艺人">
                  <ArtistPicker
                    v-model="form.artistIds"
                    multiple
                    aria-label="艺人"
                    placeholder="选择或输入艺人"
                  />
                </FormField>
              </div>

              <!-- 嘉宾 -->
              <div
                v-else-if="key === 'guests'"
                :id="fieldId('guests')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="嘉宾">
                  <ArtistPicker
                    v-model="form.guestIds"
                    multiple
                    aria-label="嘉宾"
                    placeholder="选择或输入嘉宾"
                  />
                </FormField>
              </div>

              <!-- 主题 / 剧目 -->
              <div
                v-else-if="key === 'theme'"
                :id="fieldId('theme')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="主题 / 剧目">
                  <EnumPicker
                    name="theme"
                    :model-value="form.themeId ? [form.themeId] : []"
                    aria-label="主题 / 剧目"
                    placeholder="选择或输入主题 / 剧目"
                    @update:model-value="(ids) => (form.themeId = ids[0] ?? null)"
                  />
                </FormField>
              </div>

              <!-- 开售时间 -->
              <div
                v-else-if="key === 'saleStartAt'"
                :id="fieldId('saleStartAt')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="开售时间">
                  <div class="flex flex-col gap-2">
                    <DateField
                      :model-value="datePart(form.saleStartAt)"
                      aria-label="开售日期"
                      allow-clear
                      clear-label="清除开售日期"
                      @update:model-value="(value) => onDatePart('saleStartAt', value)"
                    />
                    <TimeField
                      :model-value="timePart(form.saleStartAt)"
                      aria-label="开售时间"
                      allow-clear
                      clear-label="清除开售时间"
                      @update:model-value="(value) => onTimePart('saleStartAt', value)"
                    />
                  </div>
                </FormField>
              </div>

              <!-- 演出时间 -->
              <div
                v-else-if="key === 'startAt'"
                :id="fieldId('startAt')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField
                  label="演出时间"
                  required
                  :for-id="inputId('startAt-date')"
                  :error="errors.startAt"
                  hint="日期必填；时间留空表示时间待定"
                >
                  <div class="flex flex-col gap-2">
                    <DateField
                      :id="inputId('startAt-date')"
                      :model-value="datePart(form.startAt)"
                      aria-label="演出日期"
                      :aria-invalid="Boolean(errors.startAt)"
                      @update:model-value="(value) => onDatePart('startAt', value)"
                    />
                    <TimeField
                      :model-value="timePart(form.startAt)"
                      aria-label="演出时间（可留空）"
                      allow-clear
                      clear-label="清除演出时间"
                      @update:model-value="(value) => onTimePart('startAt', value)"
                    />
                  </div>
                </FormField>
              </div>

              <!-- 结束时间 -->
              <div
                v-else-if="key === 'endAt'"
                :id="fieldId('endAt')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="结束时间" :for-id="inputId('endAt-date')" :error="errors.endAt">
                  <div class="flex flex-col gap-2">
                    <DateField
                      :id="inputId('endAt-date')"
                      :model-value="datePart(endAtDisplay)"
                      aria-label="结束日期（可留空）"
                      :allow-clear="form.endAt !== null"
                      clear-label="清除结束日期"
                      @update:model-value="(value) => onDatePart('endAt', value)"
                    />
                    <TimeField
                      :model-value="timePart(endAtDisplay)"
                      aria-label="结束时间（可留空）"
                      :allow-clear="form.endAt !== null"
                      clear-label="清除结束时间"
                      @update:model-value="(value) => onTimePart('endAt', value)"
                    />
                  </div>
                </FormField>
              </div>

              <!-- 时长 -->
              <div
                v-else-if="key === 'durationMin'"
                :id="fieldId('durationMin')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField
                  label="时长（分钟）"
                  :for-id="inputId('durationMin')"
                  :error="errors.durationMin ?? durationError ?? undefined"
                >
                  <div class="flex items-center gap-2">
                    <TextField
                      :id="inputId('durationMin')"
                      v-model="form.durationText"
                      inputmode="numeric"
                      placeholder="如 150"
                      :aria-invalid="Boolean(errors.durationMin ?? durationError)"
                    />
                    <span class="shrink-0 text-sm text-muted-foreground">分钟</span>
                  </div>
                </FormField>
              </div>

              <!-- 同步到系统日历（禁用占位） -->
              <div
                v-else-if="key === 'calendarSync'"
                :id="fieldId('calendarSync')"
                class="rounded-2xl bg-surface p-4"
              >
                <div class="flex items-center justify-between gap-3">
                  <div class="min-w-0">
                    <p class="text-sm font-medium">同步到系统日历</p>
                    <p class="text-xs text-muted-foreground">该功能敬请期待</p>
                  </div>
                  <AppSwitch
                    :model-value="false"
                    label="同步到系统日历（该功能敬请期待）"
                    @update:model-value="onCalendarSyncToggle"
                  />
                </div>
              </div>

              <!-- 城市 -->
              <div
                v-else-if="key === 'city'"
                :id="fieldId('city')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="城市" required :error="errors.city">
                  <EnumPicker
                    name="city"
                    :model-value="form.cityId ? [form.cityId] : []"
                    :clearable="false"
                    aria-label="城市"
                    placeholder="选择或输入城市"
                    @update:model-value="(ids) => (form.cityId = ids[0] ?? '')"
                  />
                </FormField>
              </div>

              <!-- 演出场馆 -->
              <div
                v-else-if="key === 'venue'"
                :id="fieldId('venue')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="演出场馆" required :error="errors.venue">
                  <EnumPicker
                    name="venue"
                    :model-value="form.venueId ? [form.venueId] : []"
                    :clearable="false"
                    aria-label="演出场馆"
                    placeholder="选择或输入演出场馆"
                    @update:model-value="(ids) => (form.venueId = ids[0] ?? '')"
                  />
                </FormField>
              </div>

              <!-- 演出类型 -->
              <div
                v-else-if="key === 'type'"
                :id="fieldId('type')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="演出类型" required :error="errors.type">
                  <EnumPicker
                    name="showType"
                    :model-value="form.typeId ? [form.typeId] : []"
                    :clearable="false"
                    aria-label="演出类型"
                    placeholder="选择或输入演出类型"
                    @update:model-value="(ids) => (form.typeId = ids[0] ?? '')"
                  />
                </FormField>
              </div>

              <!-- 演出状态 -->
              <div
                v-else-if="key === 'status'"
                :id="fieldId('status')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="演出状态">
                  <EnumPicker
                    name="showStatus"
                    :model-value="form.statusId ? [form.statusId] : []"
                    :clearable="false"
                    aria-label="演出状态"
                    placeholder="选择演出状态"
                    @update:model-value="(ids) => (form.statusId = ids[0] ?? '')"
                  />
                </FormField>
              </div>

              <!-- 自定义纪念场次 -->
              <div
                v-else-if="key === 'memorial'"
                :id="fieldId('memorial')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField
                  label="自定义纪念场次"
                  :for-id="inputId('memorial')"
                  hint="填写后该场次将标记为纪念场次，并在列表展示纪念标识"
                >
                  <TextField
                    :id="inputId('memorial')"
                    v-model="form.memorialText"
                    placeholder="如：第 100 场、第一次看演唱会"
                    :maxlength="50"
                  />
                </FormField>
              </div>

              <!-- 标签 -->
              <div
                v-else-if="key === 'tags'"
                :id="fieldId('tags')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="标签">
                  <EnumPicker
                    name="tag"
                    :model-value="form.tagIds"
                    multiple
                    aria-label="标签"
                    placeholder="选择或新建标签"
                    @update:model-value="(ids) => (form.tagIds = ids)"
                  />
                </FormField>
              </div>

              <!-- 购买渠道 -->
              <div
                v-else-if="key === 'channel'"
                :id="fieldId('channel')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="购买渠道">
                  <EnumPicker
                    name="channel"
                    :model-value="form.channelId ? [form.channelId] : []"
                    aria-label="购买渠道"
                    placeholder="选择或输入购买渠道"
                    @update:model-value="(ids) => (form.channelId = ids[0] ?? null)"
                  />
                </FormField>
              </div>

              <!-- 票价 -->
              <div
                v-else-if="key === 'price'"
                :id="fieldId('price')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="票价" :error="errors.price" hint="点击币种可切换，不自动换算">
                  <MoneyInput
                    v-model="form.price"
                    :default-currency="settings?.currency ?? 'CNY'"
                    aria-label="票价"
                  />
                </FormField>
              </div>

              <!-- 实付 -->
              <div
                v-else-if="key === 'paid'"
                :id="fieldId('paid')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="实付" :error="errors.paid">
                  <MoneyInput
                    v-model="form.paid"
                    :default-currency="settings?.currency ?? 'CNY'"
                    aria-label="实付"
                  />
                </FormField>
              </div>

              <!-- 座位 -->
              <div
                v-else-if="key === 'seat'"
                :id="fieldId('seat')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="座位" :for-id="inputId('seat')">
                  <TextField
                    :id="inputId('seat')"
                    v-model="form.seat"
                    placeholder="如：内场 A 区 1 排 1 号"
                    :maxlength="80"
                  />
                </FormField>
              </div>

              <!-- 评分 -->
              <div
                v-else-if="key === 'rating'"
                :id="fieldId('rating')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="评分" :error="errors.rating">
                  <StarRating v-model="form.ratingHalfStars" aria-label="评分" />
                </FormField>
              </div>

              <!-- 当天天气 -->
              <div
                v-else-if="key === 'weather'"
                :id="fieldId('weather')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="当天天气" :for-id="inputId('weather')">
                  <TextField
                    :id="inputId('weather')"
                    v-model="form.weather"
                    placeholder="如：晴，微风"
                    :maxlength="50"
                  />
                </FormField>
              </div>

              <!-- 长评短说 -->
              <div
                v-else-if="key === 'oneLiner'"
                :id="fieldId('oneLiner')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="长评短说" :for-id="inputId('oneLiner')">
                  <TextField
                    :id="inputId('oneLiner')"
                    v-model="form.oneLiner"
                    placeholder="一句话记录这场演出"
                    :maxlength="100"
                  />
                </FormField>
              </div>

              <!-- 备注 -->
              <div
                v-else-if="key === 'notes'"
                :id="fieldId('notes')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="备注" :for-id="inputId('notes')">
                  <TextField
                    :id="inputId('notes')"
                    v-model="form.notes"
                    multiline
                    :rows="4"
                    placeholder="想记下的都可以写在这里"
                  />
                </FormField>
              </div>

              <!-- 感受 -->
              <div
                v-else-if="key === 'feeling'"
                :id="fieldId('feeling')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="感受" :for-id="inputId('feeling')">
                  <TextField
                    :id="inputId('feeling')"
                    v-model="form.feeling"
                    multiline
                    :rows="3"
                    placeholder="看完之后的感受"
                  />
                </FormField>
              </div>

              <!-- 卡片样式 -->
              <div
                v-else-if="key === 'cardStyle'"
                :id="fieldId('cardStyle')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField
                  label="卡片样式"
                  hint="标准：默认样式；强化：加粗字体与边框；淡化：整体更透明"
                >
                  <ChipGroup
                    :model-value="form.cardStyle"
                    :options="cardStyleOptions"
                    group-label="卡片样式"
                    @update:model-value="setCardStyle"
                  />
                </FormField>
              </div>

              <!-- 卡片背景色 -->
              <div v-else-if="key === 'bg'" :id="fieldId('bg')" class="rounded-2xl bg-surface p-4">
                <FormField label="卡片背景色">
                  <div class="flex flex-col gap-3">
                    <ChipGroup
                      :model-value="form.bg.mode"
                      :options="bgModeOptions"
                      group-label="背景模式"
                      @update:model-value="setBgMode"
                    />
                    <div class="flex flex-col gap-2">
                      <div class="flex flex-col gap-1">
                        <span class="text-xs text-muted-foreground">
                          {{ form.bg.mode === 'gradient' ? '起始色' : '背景色' }}
                        </span>
                        <ColorField
                          :model-value="form.bg.start"
                          label="起始色"
                          :presets="BG_COLOR_PRESETS"
                          @update:model-value="setBgStart"
                        />
                      </div>
                      <div v-if="form.bg.mode === 'gradient'" class="flex flex-col gap-1">
                        <span class="text-xs text-muted-foreground">结束色</span>
                        <ColorField
                          :model-value="form.bg.end ?? form.bg.start"
                          label="结束色"
                          :presets="BG_COLOR_PRESETS"
                          @update:model-value="setBgEnd"
                        />
                      </div>
                      <div class="flex flex-col gap-1">
                        <span class="text-xs text-muted-foreground">字体色</span>
                        <ColorField
                          :model-value="form.bg.textColor"
                          label="字体色"
                          :presets="BG_TEXT_PRESETS"
                          @update:model-value="setBgText"
                        />
                      </div>
                    </div>
                    <div class="flex flex-wrap gap-2">
                      <button
                        type="button"
                        class="flex min-h-11 items-center gap-1.5 rounded-xl bg-secondary px-3 text-sm font-medium active:bg-secondary/70 disabled:opacity-50"
                        :disabled="!form.cover || pickingCoverColor"
                        @click="void pickCoverColor()"
                      >
                        <AppIcon name="image" class="text-xs" />
                        {{ pickingCoverColor ? '读取中…' : '读取封面主色' }}
                      </button>
                      <button
                        type="button"
                        class="flex min-h-11 items-center gap-1.5 rounded-xl bg-secondary px-3 text-sm font-medium active:bg-secondary/70"
                        @click="randomBg"
                      >
                        <AppIcon name="shuffle" class="text-xs" />
                        随机配色
                      </button>
                      <button
                        type="button"
                        class="min-h-11 rounded-xl bg-secondary px-3 text-sm font-medium active:bg-secondary/70"
                        @click="resetBg"
                      >
                        恢复默认
                      </button>
                    </div>
                    <div
                      class="rounded-2xl border p-3"
                      :style="{ ...bgPreviewStyle, borderColor: `${form.bg.textColor}33` }"
                      aria-hidden="true"
                    >
                      <p class="text-sm font-semibold">{{ form.title || '演出名称预览' }}</p>
                      <p class="mt-1 text-xs opacity-80">
                        {{ formatWallLabel(form.startAt, '时间待定') }}
                      </p>
                    </div>
                  </div>
                </FormField>
              </div>

              <!-- 场馆座位图 -->
              <div
                v-else-if="key === 'seatMap'"
                :id="fieldId('seatMap')"
                class="rounded-2xl bg-surface p-4"
              >
                <FormField label="场馆座位图">
                  <ImageField v-model="form.seatMap" kind="seatMap" label="场馆座位图" />
                </FormField>
              </div>
            </template>
          </div>

          <div
            v-show="activeTab === 'setlist'"
            id="editor-panel-setlist"
            role="tabpanel"
            aria-labelledby="editor-tab-setlist"
          >
            <SetlistTab v-model="form.setlist" :show-id="showId" />
          </div>

          <div
            class="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-md border-t border-border/60 bg-background/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur"
          >
            <Button
              type="submit"
              class="h-12 w-full rounded-xl bg-primary text-base font-semibold text-primary-foreground hover:bg-brand active:bg-brand-strong"
              :disabled="saving"
            >
              {{ saving ? '保存中…' : '保存' }}
            </Button>
          </div>
        </form>
      </template>
    </main>
  </div>
</template>
