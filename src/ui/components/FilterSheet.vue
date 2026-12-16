<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'

import { useServices } from '@/app/providers'
import AppSwitch from '@/ui/components/AppSwitch.vue'
import BottomSheet from '@/ui/components/BottomSheet.vue'
import ChipGroup from '@/ui/components/ChipGroup.vue'
import { useDictVersion } from '@/ui/composables/use-dict'
import { ALL_FILTER_VALUE, defaultFilterCriteria } from '@/domain/filter'
import { STAGE_GROUP_ORDER, STAGE_LABELS } from '@/domain/stage'
import type { Facets, ShowFilterCriteria } from '@/domain/filter'
import type { ChipOption } from '@/ui/components/chip-option'
import type { DictName } from '@/domain/types'

const DICT_NAMES: readonly DictName[] = [
  'showStatus',
  'showType',
  'channel',
  'city',
  'venue',
  'tag',
  'theme',
  'artist',
]

const props = defineProps<{
  open: boolean
  criteria: ShowFilterCriteria
  showMemorialBadge: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  'update:criteria': [value: ShowFilterCriteria]
  'update:showMemorialBadge': [value: boolean]
}>()

const services = useServices()
const dictVersion = useDictVersion(DICT_NAMES)
const facets = ref<Facets | null>(null)
const labels = reactive<Record<string, string>>({})
const loading = ref(false)

interface FilterSection {
  key: keyof ShowFilterCriteria
  label: string
  options: ChipOption[]
}

let loadSequence = 0

async function loadFacets(): Promise<void> {
  const sequence = ++loadSequence
  loading.value = true
  try {
    const result = await services.queries.facets()
    const dims: { name: DictName; ids: string[] }[] = [
      { name: 'showStatus', ids: result.statusIds },
      { name: 'showType', ids: result.typeIds },
      { name: 'channel', ids: result.channelIds },
      { name: 'city', ids: result.cityIds },
      { name: 'venue', ids: result.venueIds },
      { name: 'tag', ids: result.tagIds },
      { name: 'theme', ids: result.themeIds },
      { name: 'artist', ids: result.artistIds },
    ]
    const nextLabels: Record<string, string> = {}
    await Promise.all(
      dims.map(async ({ name, ids }) => {
        const resolved = await services.dict.resolveMany(name, ids)
        for (const id of ids) {
          nextLabels[`${name}:${id}`] = resolved[id]?.label ?? '已删除项'
        }
      }),
    )
    if (sequence !== loadSequence) {
      return
    }
    for (const key of Object.keys(labels)) {
      delete labels[key]
    }
    Object.assign(labels, nextLabels)
    facets.value = result
  } catch {
    if (sequence === loadSequence) {
      facets.value = {
        years: [],
        statusIds: [],
        typeIds: [],
        channelIds: [],
        cityIds: [],
        venueIds: [],
        tagIds: [],
        themeIds: [],
        artistIds: [],
        hasMemorial: false,
      }
    }
  } finally {
    if (sequence === loadSequence) {
      loading.value = false
    }
  }
}

watch(
  [() => props.open, dictVersion],
  ([open]) => {
    if (open) {
      void loadFacets()
    }
  },
  { immediate: true },
)

function idOptions(name: DictName, ids: string[]): ChipOption[] {
  return ids.map((id) => ({ value: id, label: labels[`${name}:${id}`] ?? '已删除项' }))
}

function withAll(options: ChipOption[]): ChipOption[] {
  return [{ value: ALL_FILTER_VALUE, label: '不限' }, ...options]
}

const sections = computed<FilterSection[]>(() => {
  const data = facets.value
  if (!data) {
    return []
  }
  const result: FilterSection[] = [
    {
      key: 'memorial',
      label: '纪念场次',
      options: [
        { value: 'all', label: '不限' },
        { value: 'only', label: '仅纪念场次' },
        { value: 'exclude', label: '不含纪念场次' },
      ],
    },
    {
      key: 'year',
      label: '年份',
      options: withAll(data.years.map((year) => ({ value: year, label: `${year} 年` }))),
    },
    {
      key: 'stage',
      label: '阶段',
      options: [
        { value: 'all', label: '不限' },
        ...STAGE_GROUP_ORDER.map((stage) => ({ value: stage, label: STAGE_LABELS[stage] })),
      ],
    },
  ]
  const push = (key: keyof ShowFilterCriteria, label: string, options: ChipOption[]): void => {
    if (options.length > 0) {
      result.push({ key, label, options: withAll(options) })
    }
  }
  push('statusId', '状态', idOptions('showStatus', data.statusIds))
  push('typeId', '类型', idOptions('showType', data.typeIds))
  push('channelId', '渠道', idOptions('channel', data.channelIds))
  push('cityId', '城市', idOptions('city', data.cityIds))
  push('venueId', '场馆', idOptions('venue', data.venueIds))
  push('tagId', '标签', idOptions('tag', data.tagIds))
  push('themeId', '主题', idOptions('theme', data.themeIds))
  push('artistId', '艺人', idOptions('artist', data.artistIds))
  return result
})

function sectionValue(key: keyof ShowFilterCriteria): string | number {
  return props.criteria[key]
}

function setDimension(key: keyof ShowFilterCriteria, value: string | number): void {
  const next: ShowFilterCriteria = { ...props.criteria, [key]: value }
  emit('update:criteria', next)
}

function reset(): void {
  emit('update:criteria', defaultFilterCriteria())
}
</script>

<template>
  <BottomSheet :open="open" title="筛选" @update:open="(value) => emit('update:open', value)">
    <div class="flex flex-col gap-5 pb-2">
      <section class="flex items-center justify-between gap-3 rounded-xl bg-secondary/70 px-3 py-2">
        <div class="min-w-0">
          <p class="text-sm font-medium">显示纪念场次标识</p>
          <p class="text-xs text-muted-foreground">仅影响列表是否展示纪念标识，不修改演出数据</p>
        </div>
        <AppSwitch
          :model-value="showMemorialBadge"
          label="显示纪念场次标识"
          @update:model-value="(value) => emit('update:showMemorialBadge', value)"
        />
      </section>

      <p v-if="loading && !facets" class="py-8 text-center text-sm text-muted-foreground">
        正在加载筛选项…
      </p>

      <section v-for="section in sections" :key="section.key" class="flex flex-col gap-2">
        <h3 class="text-sm font-semibold">{{ section.label }}</h3>
        <ChipGroup
          :model-value="sectionValue(section.key)"
          :options="section.options"
          :group-label="section.label"
          @update:model-value="(value) => setDimension(section.key, value)"
        />
      </section>

      <div class="flex gap-3 pt-1">
        <button
          type="button"
          class="min-h-11 flex-1 rounded-xl bg-secondary px-4 text-sm font-medium text-secondary-foreground active:bg-secondary/70"
          @click="reset"
        >
          重置筛选
        </button>
        <button
          type="button"
          class="min-h-11 flex-1 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground"
          @click="emit('update:open', false)"
        >
          完成
        </button>
      </div>
    </div>
  </BottomSheet>
</template>
