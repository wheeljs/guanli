<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import AppIcon from '@/ui/components/AppIcon.vue'
import ArtistPicker from '@/ui/components/ArtistPicker.vue'
import BottomSheet from '@/ui/components/BottomSheet.vue'
import { useDictList } from '@/ui/composables/use-dict'

const props = defineProps<{
  open: boolean
  unassignedCount: number
  totalCount: number
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  submit: [payload: { scope: 'unassigned' | 'all'; singers: string[] }]
}>()

const { items } = useDictList('artist', { includeHidden: true })

const scope = ref<'unassigned' | 'all'>('all')
const selectedArtistIds = ref<string[]>([])
const error = ref<string | null>(null)

const selectedSingers = computed(() =>
  selectedArtistIds.value
    .map((id) => items.value.find((item) => item.id === id)?.label)
    .filter((label): label is string => Boolean(label)),
)
const targetCount = computed(() =>
  scope.value === 'all' ? props.totalCount : props.unassignedCount,
)
const scopeOptions = computed<{ value: 'unassigned' | 'all'; label: string; count: number }[]>(
  () => [
    { value: 'unassigned', label: '仅未分配歌曲', count: props.unassignedCount },
    { value: 'all', label: '所有歌曲', count: props.totalCount },
  ],
)

watch(
  () => props.open,
  (open) => {
    if (!open) {
      return
    }
    scope.value = 'all'
    selectedArtistIds.value = []
    error.value = null
  },
)

function close(): void {
  emit('update:open', false)
}

function confirm(): void {
  if (selectedSingers.value.length === 0) {
    error.value = '请选择至少一位歌手'
    return
  }
  emit('submit', { scope: scope.value, singers: selectedSingers.value.slice() })
  emit('update:open', false)
}
</script>

<template>
  <BottomSheet
    :open="open"
    title="一键填入歌手"
    description="如选择团队，则无需选择团队成员，以免重复统计"
    @update:open="emit('update:open', $event)"
  >
    <div class="flex flex-col gap-4 pb-2">
      <div class="flex flex-col gap-1.5">
        <span id="apply-scope-label" class="text-sm font-medium">应用范围</span>
        <div role="radiogroup" aria-labelledby="apply-scope-label" class="flex flex-col gap-0.5">
          <button
            v-for="option in scopeOptions"
            :key="option.value"
            type="button"
            role="radio"
            :aria-checked="scope === option.value"
            :disabled="option.count === 0"
            class="flex min-h-11 items-center gap-2 rounded-xl px-2 text-left text-sm active:bg-secondary disabled:opacity-50"
            @click="scope = option.value"
          >
            <span
              class="flex size-5 shrink-0 items-center justify-center rounded-full border"
              :class="
                scope === option.value
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-input bg-transparent'
              "
              aria-hidden="true"
            >
              <AppIcon v-if="scope === option.value" name="check" class="text-[10px]" />
            </span>
            <span>{{ option.label }}（{{ option.count }} 首）</span>
          </button>
        </div>
      </div>

      <div class="flex flex-col gap-1.5">
        <span class="text-sm font-medium">选择歌手组合</span>
        <p class="text-xs leading-relaxed text-muted-foreground">
          将覆盖所选范围内歌曲原有的歌手；已有歌手信息会被替换。
        </p>
        <ArtistPicker
          v-model="selectedArtistIds"
          multiple
          aria-label="选择歌手"
          placeholder="选择艺人或团队"
        />
        <p v-if="error" class="text-xs text-destructive" role="alert">{{ error }}</p>
      </div>

      <div
        class="sticky bottom-0 -mx-4 flex items-center gap-3 border-t border-border/60 bg-card px-4 pt-3 pb-1"
      >
        <button
          type="button"
          class="min-h-11 flex-1 rounded-xl bg-secondary px-4 text-sm font-medium text-secondary-foreground active:bg-secondary/70"
          @click="close"
        >
          取消
        </button>
        <button
          type="button"
          class="min-h-11 flex-1 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
          :disabled="targetCount === 0"
          @click="confirm"
        >
          确认填入
        </button>
      </div>
    </div>
  </BottomSheet>
</template>
