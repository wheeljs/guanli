<script setup lang="ts">
import { computed, ref } from 'vue'

import { useServices } from '@/app/providers'
import AppIcon from '@/ui/components/AppIcon.vue'
import BottomSheet from '@/ui/components/BottomSheet.vue'
import ConfirmDialog from '@/ui/components/ConfirmDialog.vue'
import IconButton from '@/ui/components/IconButton.vue'
import { useDictList } from '@/ui/composables/use-dict'
import { showToast } from '@/ui/composables/use-toast'
import { errorMessage } from '@/ui/lib/errors'
import type { DictItem } from '@/data/ports/dict'
import type { ArtistMember } from '@/domain/types'

const props = withDefaults(
  defineProps<{
    /** 已选艺人 id 列表；单选模式也使用数组（长度 ≤ 1） */
    modelValue: string[]
    multiple?: boolean
    placeholder?: string
    ariaLabel?: string
  }>(),
  { multiple: false, placeholder: '请选择或输入艺人' },
)

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()

const services = useServices()
const { items } = useDictList('artist', { includeHidden: true })

// 弹层打开与选项选择
const open = ref(false)
const keyword = ref('')
const view = ref<'select' | 'edit'>('select')
const editId = ref<string | null>(null)
const title = computed(() => (props.multiple ? '选择艺人' : '艺人'))

const selectedSet = computed(() => new Set(props.modelValue))
const keywordTrimmed = computed(() => keyword.value.trim())
const candidates = computed(() => {
  const kw = keywordTrimmed.value.toLowerCase()
  return items.value.filter(
    (item) =>
      !kw ||
      item.label.toLowerCase().includes(kw) ||
      (item.profile?.note ?? '').toLowerCase().includes(kw),
  )
})
const exactExists = computed(() => {
  const kw = keywordTrimmed.value.toLowerCase()
  return kw.length > 0 && items.value.some((item) => item.label.toLowerCase() === kw)
})
const canCreate = computed(() => keywordTrimmed.value.length > 0 && !exactExists.value)
const selectedLabels = computed(() =>
  props.modelValue.map((id) => {
    const item = items.value.find((entry) => entry.id === id)
    if (!item) {
      return '已删除项'
    }
    const note = item.profile?.note
    return note ? `${item.label}（${note}）` : item.label
  }),
)

function artistDisplay(item: DictItem): string {
  const note = item.profile?.note
  return note ? `${item.label}（${note}）` : item.label
}

function openSheet(): void {
  keyword.value = ''
  view.value = 'select'
  editId.value = null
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

// 新建艺人
const manageError = ref<string | null>(null)
const busy = ref(false)

async function createNew(): Promise<void> {
  const label = keywordTrimmed.value
  if (!label || busy.value) {
    return
  }
  busy.value = true
  manageError.value = null
  try {
    const [item] = await services.dict.ensure('artist', [label])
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

// 编辑艺人信息与成员的来源
const editName = ref('')
const editNote = ref('')
const editMembers = ref<ArtistMember[]>([])
const memberInput = ref('')
const importSourceId = ref('')
const editing = computed(() => items.value.find((item) => item.id === editId.value) ?? null)
const memberSources = computed(() =>
  items.value.filter((item) => item.id !== editId.value && (item.profile?.members.length ?? 0) > 0),
)
const sheetTitle = computed(() =>
  view.value === 'edit' ? `编辑艺人「${editing.value?.label ?? ''}」` : title.value,
)

function startEdit(item: DictItem): void {
  view.value = 'edit'
  editId.value = item.id
  editName.value = item.label
  editNote.value = item.profile?.note ?? ''
  editMembers.value = (item.profile?.members ?? []).map((member) => ({ ...member }))
  memberInput.value = ''
  importSourceId.value = ''
  manageError.value = null
}

function backToSelect(): void {
  view.value = 'select'
  editId.value = null
  manageError.value = null
}

function addMembersFromText(): void {
  const names = memberInput.value
    .split(/[\n,，、/]+/)
    .map((name) => name.trim())
    .filter(Boolean)
  if (names.length === 0) {
    return
  }
  const existing = new Set(editMembers.value.map((member) => member.name))
  const next = editMembers.value.slice()
  for (const name of names) {
    if (existing.has(name)) {
      continue
    }
    existing.add(name)
    next.push({ id: crypto.randomUUID(), name })
  }
  editMembers.value = next
  memberInput.value = ''
}

function removeMember(id: string): void {
  editMembers.value = editMembers.value.filter((member) => member.id !== id)
}

function onImportChange(event: Event): void {
  const target = event.target
  if (!(target instanceof HTMLSelectElement)) {
    return
  }
  const source = items.value.find((item) => item.id === target.value)
  importSourceId.value = ''
  if (!source?.profile) {
    return
  }
  const existing = new Set(editMembers.value.map((member) => member.name))
  const next = editMembers.value.slice()
  for (const member of source.profile.members) {
    if (existing.has(member.name)) {
      continue
    }
    existing.add(member.name)
    next.push({ id: crypto.randomUUID(), name: member.name })
  }
  editMembers.value = next
}

async function saveArtist(): Promise<void> {
  const id = editId.value
  if (!id || busy.value) {
    return
  }
  const name = editName.value.trim()
  if (!name) {
    manageError.value = '名称不能为空'
    return
  }
  busy.value = true
  manageError.value = null
  try {
    await services.dict.update('artist', id, {
      label: name,
      profile: {
        note: editNote.value.trim() ? editNote.value.trim() : null,
        members: editMembers.value,
      },
    })
    showToast('艺人信息已保存')
    view.value = 'select'
    editId.value = null
  } catch (err) {
    manageError.value = errorMessage(err, '保存失败')
  } finally {
    busy.value = false
  }
}

// 删除艺人
const pendingDelete = ref<{ id: string; label: string; count: number } | null>(null)
const deleting = ref(false)
const deleteMessage = computed(() => {
  const target = pendingDelete.value
  if (!target) {
    return ''
  }
  if (target.count > 0) {
    return `「${target.label}」正被 ${target.count} 场演出使用（含嘉宾）。删除后将从这些演出中移除该艺人，是否继续？`
  }
  return `确定删除艺人「${target.label}」吗？`
})

async function askDelete(): Promise<void> {
  const item = editing.value
  if (!item) {
    return
  }
  try {
    const count = await services.dict.impactCount('artist', item.id)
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
    const result = await services.dict.remove('artist', target.id)
    pendingDelete.value = null
    emit(
      'update:modelValue',
      props.modelValue.filter((id) => id !== target.id),
    )
    showToast(
      result.affectedShows > 0
        ? `已删除「${target.label}」，并从 ${result.affectedShows} 场演出中移除`
        : `已删除「${target.label}」`,
    )
    if (editId.value === target.id) {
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
          aria-label="搜索或输入新艺人"
          placeholder="搜索或输入新艺人"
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
        <span class="truncate">新建艺人「{{ keywordTrimmed }}」</span>
      </button>

      <ul v-if="candidates.length > 0" class="flex flex-col">
        <li v-for="item in candidates" :key="item.id" class="flex items-center gap-1">
          <button
            type="button"
            class="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-2 text-left active:bg-secondary"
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
            <span class="min-w-0 flex-1 truncate">{{ artistDisplay(item) }}</span>
            <span
              v-if="(item.profile?.members.length ?? 0) > 0"
              class="shrink-0 text-[10px] text-muted-foreground"
            >
              成员 {{ item.profile?.members.length }}
            </span>
          </button>
          <IconButton
            icon="ellipsis"
            :label="`管理 ${item.label}`"
            size="sm"
            @click="startEdit(item)"
          />
        </li>
      </ul>
      <p v-else-if="!canCreate" class="py-6 text-center text-sm text-muted-foreground">
        没有匹配的艺人
      </p>

      <div class="flex items-center gap-3 pt-1">
        <button
          v-if="modelValue.length > 0"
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

    <!-- 编辑艺人信息视图 -->
    <div v-else class="flex flex-col gap-4 pb-2">
      <button
        type="button"
        class="flex min-h-9 w-fit items-center gap-1 rounded-lg pr-2 text-sm text-primary active:bg-brand-soft"
        @click="backToSelect"
      >
        <AppIcon name="arrow-left" class="text-xs" />
        返回列表
      </button>

      <div class="flex flex-col gap-1.5">
        <span class="text-sm font-medium">艺人名称</span>
        <input
          v-model="editName"
          type="text"
          maxlength="50"
          aria-label="艺人名称"
          class="min-h-11 w-full rounded-xl border border-transparent bg-secondary px-3 text-base text-foreground focus:border-primary focus:bg-surface focus:outline-none"
        />
      </div>

      <div class="flex flex-col gap-1.5">
        <span class="text-sm font-medium">备注</span>
        <input
          v-model="editNote"
          type="text"
          maxlength="50"
          aria-label="备注"
          placeholder="选填，展示为「名称（备注）」"
          class="min-h-11 w-full rounded-xl border border-transparent bg-secondary px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:bg-surface focus:outline-none"
        />
      </div>

      <div class="flex flex-col gap-2">
        <p class="text-sm font-medium">成员</p>
        <ul v-if="editMembers.length > 0" class="flex flex-wrap gap-2">
          <li
            v-for="member in editMembers"
            :key="member.id"
            class="flex items-center gap-1 rounded-full bg-secondary py-0.5 pr-1 pl-3 text-sm"
          >
            <span>{{ member.name }}</span>
            <button
              type="button"
              class="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground active:bg-black/10"
              :aria-label="`移除成员 ${member.name}`"
              @click="removeMember(member.id)"
            >
              <AppIcon name="xmark" class="text-xs" />
            </button>
          </li>
        </ul>
        <p v-else class="text-xs text-muted-foreground">暂无成员</p>

        <textarea
          v-model="memberInput"
          rows="2"
          aria-label="批量录入成员"
          placeholder="批量录入：每行一个，或用逗号 / 顿号分隔"
          class="min-h-16 w-full resize-y rounded-xl border border-transparent bg-secondary px-3 py-2.5 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:bg-surface focus:outline-none"
        />
        <button
          type="button"
          class="min-h-11 rounded-xl bg-secondary px-4 text-sm font-medium text-secondary-foreground active:bg-secondary/70"
          @click="addMembersFromText"
        >
          添加成员
        </button>

        <div v-if="memberSources.length > 0" class="flex flex-col gap-1.5">
          <span class="text-xs text-muted-foreground">从已有艺人带入成员</span>
          <select
            :value="importSourceId"
            aria-label="从已有艺人带入成员"
            class="min-h-11 w-full rounded-xl bg-secondary px-3 text-base text-foreground focus:border-primary focus:outline-none"
            @change="onImportChange"
          >
            <option value="">选择艺人…</option>
            <option v-for="source in memberSources" :key="source.id" :value="source.id">
              {{ source.label }}（{{ source.profile?.members.length }} 人）
            </option>
          </select>
        </div>
      </div>

      <button
        type="button"
        class="min-h-11 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
        :disabled="busy"
        @click="void saveArtist()"
      >
        保存
      </button>

      <button
        type="button"
        class="min-h-11 rounded-xl bg-destructive/10 px-4 text-sm font-medium text-destructive active:bg-destructive/20 disabled:opacity-50"
        :disabled="busy"
        @click="void askDelete()"
      >
        删除该艺人
      </button>

      <p v-if="manageError" class="text-xs text-destructive" role="alert">{{ manageError }}</p>
    </div>
  </BottomSheet>

  <ConfirmDialog
    :open="pendingDelete !== null"
    title="删除艺人"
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
