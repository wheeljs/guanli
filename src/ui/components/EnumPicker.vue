<script setup lang="ts">
import { computed, ref } from 'vue'

import { useServices } from '@/app/providers'
import BottomSheet from '@/ui/components/BottomSheet.vue'
import ConfirmDialog from '@/ui/components/ConfirmDialog.vue'
import IconButton from '@/ui/components/IconButton.vue'
import AppIcon from '@/ui/components/AppIcon.vue'
import { useDictList } from '@/ui/composables/use-dict'
import { showToast } from '@/ui/composables/use-toast'
import { errorMessage } from '@/ui/lib/errors'
import type { DictItem } from '@/data/ports/dict'
import type { EnumField } from '@/domain/types'

const FIELD_TITLES: Record<EnumField, string> = {
  showType: '演出类型',
  showStatus: '演出状态',
  channel: '购买渠道',
  city: '城市',
  venue: '演出场馆',
  theme: '主题 / 剧目',
  tag: '标签',
}

const props = withDefaults(
  defineProps<{
    name: EnumField
    /** 单选或已选 id 列表；单选模式也使用数组（长度 ≤ 1） */
    modelValue: string[]
    multiple?: boolean
    clearable?: boolean
    placeholder?: string
    ariaLabel?: string
  }>(),
  { multiple: false, clearable: true, placeholder: '请选择或输入新选项' },
)

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()

const services = useServices()
const { items } = useDictList(() => props.name, { includeHidden: true })

// 弹层打开与选项选择
const open = ref(false)
const keyword = ref('')
const view = ref<'select' | 'manage'>('select')
const managingId = ref<string | null>(null)
const title = computed(() => FIELD_TITLES[props.name])

const selectedSet = computed(() => new Set(props.modelValue))
const keywordTrimmed = computed(() => keyword.value.trim())
const candidates = computed(() => {
  const kw = keywordTrimmed.value.toLowerCase()
  return items.value.filter(
    (item) => !item.hidden && (!kw || item.label.toLowerCase().includes(kw)),
  )
})
const hiddenItems = computed(() => items.value.filter((item) => item.hidden))
const exactExists = computed(() => {
  const kw = keywordTrimmed.value.toLowerCase()
  return kw.length > 0 && items.value.some((item) => item.label.toLowerCase() === kw)
})
const canCreate = computed(() => keywordTrimmed.value.length > 0 && !exactExists.value)
const selectedLabels = computed(() =>
  props.modelValue.map((id) => items.value.find((item) => item.id === id)?.label ?? '已删除项'),
)

function openSheet(): void {
  keyword.value = ''
  view.value = 'select'
  managingId.value = null
  manageError.value = null
  open.value = true
}

function selectItem(item: DictItem): void {
  if (props.multiple) {
    const next = selectedSet.value.has(item.id)
      ? props.modelValue.filter((id) => id !== item.id)
      : [...props.modelValue, item.id]
    emit('update:modelValue', next)
    return
  }
  emit('update:modelValue', [item.id])
  open.value = false
}

function clearSelection(): void {
  emit('update:modelValue', [])
  if (!props.multiple) {
    open.value = false
  }
}

// 新建、重命名与隐藏选项
const manageLabel = ref('')
const manageError = ref<string | null>(null)
const busy = ref(false)
const managing = computed(() => items.value.find((item) => item.id === managingId.value) ?? null)
const sheetTitle = computed(() =>
  view.value === 'manage'
    ? `管理「${managing.value?.label ?? ''}」`
    : props.multiple
      ? `选择${title.value}`
      : title.value,
)

async function createNew(): Promise<void> {
  const label = keywordTrimmed.value
  if (!label || busy.value) {
    return
  }
  busy.value = true
  manageError.value = null
  try {
    const [item] = await services.dict.ensure(props.name, [label])
    if (!item) {
      return
    }
    keyword.value = ''
    if (props.multiple) {
      if (!props.modelValue.includes(item.id)) {
        emit('update:modelValue', [...props.modelValue, item.id])
      }
    } else {
      emit('update:modelValue', [item.id])
      open.value = false
    }
  } catch (err) {
    manageError.value = errorMessage(err, '新建失败')
  } finally {
    busy.value = false
  }
}

function startManage(item: DictItem): void {
  view.value = 'manage'
  managingId.value = item.id
  manageLabel.value = item.label
  manageError.value = null
}

function backToSelect(): void {
  view.value = 'select'
  managingId.value = null
  manageError.value = null
}

async function saveLabel(): Promise<void> {
  const item = managing.value
  if (!item || busy.value) {
    return
  }
  busy.value = true
  manageError.value = null
  try {
    await services.dict.update(props.name, item.id, { label: manageLabel.value })
    showToast('名称已保存')
  } catch (err) {
    manageError.value = errorMessage(err, '保存失败')
  } finally {
    busy.value = false
  }
}

async function toggleHidden(item: DictItem): Promise<void> {
  if (busy.value) {
    return
  }
  busy.value = true
  manageError.value = null
  try {
    await services.dict.update(props.name, item.id, { hidden: !item.hidden })
    showToast(item.hidden ? '已取消隐藏' : '已隐藏，不再出现在候选中')
  } catch (err) {
    manageError.value = errorMessage(err, '操作失败')
  } finally {
    busy.value = false
  }
}

// 删除选项
const pendingDelete = ref<{ id: string; label: string; count: number } | null>(null)
const deleting = ref(false)
const deleteMessage = computed(() => {
  const target = pendingDelete.value
  if (!target) {
    return ''
  }
  if (target.count > 0) {
    return `「${target.label}」正被 ${target.count} 场演出使用。删除后将从这些演出中移除该选项，是否继续？`
  }
  return `确定删除「${target.label}」吗？`
})

async function askDelete(item: DictItem): Promise<void> {
  try {
    const count = await services.dict.impactCount(props.name, item.id)
    pendingDelete.value = { id: item.id, label: item.label, count }
  } catch (err) {
    manageError.value = errorMessage(err, '操作失败')
  }
}

async function confirmDelete(): Promise<void> {
  const target = pendingDelete.value
  if (!target || deleting.value) {
    return
  }
  deleting.value = true
  try {
    const result = await services.dict.remove(props.name, target.id)
    pendingDelete.value = null
    emit(
      'update:modelValue',
      props.modelValue.filter((id) => id !== target.id),
    )
    showToast(
      result.affectedShows > 0
        ? `已删除「${target.label}」，并从 ${result.affectedShows} 场演出中移除引用`
        : `已删除「${target.label}」`,
    )
    if (managingId.value === target.id) {
      backToSelect()
    }
  } catch (err) {
    pendingDelete.value = null
    manageError.value = errorMessage(err, '删除失败')
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <button
    type="button"
    class="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl bg-secondary px-3 py-2 text-left active:bg-secondary/70"
    :aria-label="ariaLabel ?? title"
    @click="openSheet"
  >
    <span
      class="min-w-0 flex-1 truncate text-base"
      :class="selectedLabels.length > 0 ? 'text-foreground' : 'text-muted-foreground'"
    >
      {{ selectedLabels.length > 0 ? selectedLabels.join('、') : placeholder }}
    </span>
    <AppIcon name="chevron-right" class="shrink-0 text-xs text-muted-foreground" />
  </button>

  <BottomSheet :open="open" :title="sheetTitle" @update:open="open = $event">
    <!-- 选择视图 -->
    <div v-if="view === 'select'" class="flex flex-col gap-3 pb-2">
      <div class="flex items-center gap-2 rounded-xl bg-secondary px-3">
        <AppIcon name="magnifying-glass" class="text-sm text-muted-foreground" />
        <input
          v-model="keyword"
          type="text"
          :aria-label="`搜索或输入新${title}`"
          :placeholder="`搜索或输入新${title}`"
          class="min-h-11 min-w-0 flex-1 bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      </div>

      <p v-if="manageError" class="text-xs text-destructive" role="alert">{{ manageError }}</p>

      <button
        v-if="canCreate"
        type="button"
        class="flex min-h-11 items-center gap-2 rounded-xl border border-dashed border-primary/50 px-3 text-sm font-medium text-primary active:bg-brand-soft"
        :disabled="busy"
        @click="void createNew()"
      >
        <AppIcon name="plus" class="text-xs" />
        <span class="truncate">新建「{{ keywordTrimmed }}」</span>
      </button>

      <ul v-if="candidates.length > 0" class="flex flex-col">
        <li v-for="item in candidates" :key="item.id" class="flex items-center gap-1">
          <button
            type="button"
            class="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-2 text-left text-base active:bg-secondary"
            :aria-pressed="selectedSet.has(item.id)"
            @click="selectItem(item)"
          >
            <span
              class="flex size-5 shrink-0 items-center justify-center rounded-md border"
              :class="
                selectedSet.has(item.id)
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-input bg-transparent'
              "
              aria-hidden="true"
            >
              <AppIcon v-if="selectedSet.has(item.id)" name="check" class="text-[10px]" />
            </span>
            <span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
            <span v-if="item.builtin" class="shrink-0 text-[10px] text-muted-foreground">内置</span>
          </button>
          <IconButton
            icon="ellipsis"
            :label="`管理 ${item.label}`"
            size="sm"
            @click="startManage(item)"
          />
        </li>
      </ul>
      <p v-else-if="!canCreate" class="py-6 text-center text-sm text-muted-foreground">
        没有匹配的选项
      </p>

      <div
        v-if="hiddenItems.length > 0"
        class="mt-1 flex flex-col gap-1 border-t border-border pt-3"
      >
        <p class="text-xs font-medium text-muted-foreground">已隐藏（{{ hiddenItems.length }}）</p>
        <div v-for="item in hiddenItems" :key="item.id" class="flex items-center gap-2">
          <span class="min-w-0 flex-1 truncate px-2 text-sm text-muted-foreground">
            {{ item.label }}
          </span>
          <button
            type="button"
            class="min-h-9 shrink-0 rounded-lg px-2 text-xs text-primary active:bg-brand-soft"
            :aria-label="`取消隐藏 ${item.label}`"
            @click="void toggleHidden(item)"
          >
            取消隐藏
          </button>
        </div>
      </div>

      <div class="flex items-center gap-3 pt-1">
        <button
          v-if="clearable && modelValue.length > 0"
          type="button"
          class="min-h-11 flex-1 rounded-xl bg-secondary px-4 text-sm font-medium text-secondary-foreground active:bg-secondary/70"
          @click="clearSelection"
        >
          清除选择
        </button>
        <button
          type="button"
          class="min-h-11 flex-1 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground"
          @click="open = false"
        >
          完成
        </button>
      </div>
    </div>

    <!-- 管理视图 -->
    <div v-else class="flex flex-col gap-4 pb-2">
      <button
        type="button"
        class="flex min-h-9 w-fit items-center gap-1 rounded-lg pr-2 text-sm text-primary active:bg-brand-soft"
        @click="backToSelect"
      >
        <AppIcon name="arrow-left" class="text-xs" />
        返回列表
      </button>

      <template v-if="managing">
        <div class="flex flex-col gap-1.5">
          <span class="text-sm font-medium">名称</span>
          <div class="flex gap-2">
            <input
              v-model="manageLabel"
              type="text"
              maxlength="50"
              aria-label="名称"
              class="min-h-11 min-w-0 flex-1 rounded-xl border border-transparent bg-secondary px-3 text-base text-foreground focus:border-primary focus:bg-surface focus:outline-none"
              @keydown.enter.prevent="void saveLabel()"
            />
            <button
              type="button"
              class="min-h-11 shrink-0 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
              :disabled="busy"
              @click="void saveLabel()"
            >
              保存名称
            </button>
          </div>
        </div>
        <p class="text-xs leading-relaxed text-muted-foreground">
          名称只有一份，改名后所有引用该选项的演出会同步显示新名称。
        </p>

        <div class="flex items-center justify-between gap-3 rounded-xl bg-secondary/70 px-3 py-2">
          <div class="min-w-0">
            <p class="text-sm font-medium">在候选中隐藏</p>
            <p class="text-xs text-muted-foreground">
              隐藏后不再出现在选择列表，已有演出仍正常显示
            </p>
          </div>
          <button
            type="button"
            class="min-h-11 shrink-0 rounded-xl bg-card px-3 text-sm font-medium active:bg-card/70"
            :aria-pressed="managing.hidden"
            :disabled="busy"
            @click="void toggleHidden(managing)"
          >
            {{ managing.hidden ? '取消隐藏' : '隐藏' }}
          </button>
        </div>

        <button
          v-if="!managing.builtin"
          type="button"
          class="min-h-11 rounded-xl bg-destructive/10 px-4 text-sm font-medium text-destructive active:bg-destructive/20 disabled:opacity-50"
          :disabled="busy"
          @click="void askDelete(managing)"
        >
          删除该选项
        </button>
        <p v-else class="text-xs text-muted-foreground">内置选项不可删除，可选择隐藏。</p>

        <p v-if="manageError" class="text-xs text-destructive" role="alert">{{ manageError }}</p>
      </template>
    </div>
  </BottomSheet>

  <ConfirmDialog
    :open="pendingDelete !== null"
    title="删除选项"
    :message="deleteMessage"
    confirm-text="删除"
    destructive
    :loading="deleting"
    @update:open="
      (value) => {
        if (!value) pendingDelete = null
      }
    "
    @confirm="void confirmDelete()"
  />
</template>
