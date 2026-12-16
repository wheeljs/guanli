<script setup lang="ts">
import 'vanilla-colorful/hex-color-picker.js'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

import BottomSheet from '@/ui/components/BottomSheet.vue'

type PickerElement = HTMLElement & { color: string }

const props = withDefaults(
  defineProps<{
    /** 小写 #rrggbb */
    modelValue: string
    label: string
    presets?: readonly string[]
  }>(),
  { presets: () => [] },
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

// 颜色值归一化
const HEX_RE = /^#[0-9a-f]{6}$/

function normalizeHex(value: string): string | null {
  const normalized = value.trim().toLowerCase()
  if (HEX_RE.test(normalized)) {
    return normalized
  }
  if (/^[0-9a-f]{6}$/.test(normalized)) {
    return `#${normalized}`
  }
  return null
}

// 弹层与草稿
const open = ref(false)
const draft = ref(props.modelValue)
const hexInput = ref(props.modelValue)
const current = computed(() => normalizeHex(props.modelValue) ?? '#000000')
const hexError = computed(() => (normalizeHex(hexInput.value) ? '' : '请输入 #rrggbb 格式的颜色值'))

watch(draft, (value) => {
  if (picker && picker.color !== value) {
    picker.color = value
  }
})

watch(hexInput, (value) => {
  const hex = normalizeHex(value)
  if (hex) {
    draft.value = hex
  }
})

function choosePreset(hex: string): void {
  const normalized = normalizeHex(hex)
  if (!normalized) {
    return
  }
  draft.value = normalized
  hexInput.value = normalized
}

function cancel(): void {
  open.value = false
}

function confirm(): void {
  const hex = normalizeHex(hexInput.value)
  if (!hex) {
    return
  }
  emit('update:modelValue', hex)
  open.value = false
}

function onSheetOpen(value: boolean): void {
  open.value = value
}

// 选择器实例挂载与清理
const pickerHost = ref<HTMLElement | null>(null)
let picker: PickerElement | null = null

function handlePickerChange(event: Event): void {
  const detail = (event as CustomEvent<{ value?: string }>).detail
  const hex = normalizeHex(detail?.value ?? '')
  if (!hex) {
    return
  }
  draft.value = hex
  hexInput.value = hex
}

function mountPicker(): void {
  const host = pickerHost.value
  if (!host) {
    return
  }
  if (!picker) {
    const element = document.createElement('hex-color-picker') as PickerElement
    element.setAttribute('color', draft.value)
    element.style.width = '100%'
    element.style.height = '14rem'
    element.addEventListener('color-changed', handlePickerChange)
    picker = element
  }
  if (!host.contains(picker)) {
    host.appendChild(picker)
  }
  picker.color = draft.value
}

function openSheet(): void {
  draft.value = current.value
  hexInput.value = current.value
  open.value = true
  void nextTick(mountPicker)
}

onBeforeUnmount(() => {
  picker?.removeEventListener('color-changed', handlePickerChange)
  picker = null
})
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <button
      type="button"
      class="flex min-h-11 w-full items-center gap-3 rounded-xl bg-secondary px-3 text-left active:bg-secondary/70"
      :aria-label="`${label}：${current}`"
      @click="openSheet"
    >
      <span
        class="size-7 shrink-0 rounded-lg border border-black/10"
        :style="{ backgroundColor: current }"
      />
      <span class="font-mono text-sm uppercase text-foreground">{{ current }}</span>
    </button>

    <BottomSheet :open="open" :title="label" @update:open="onSheetOpen">
      <div class="flex flex-col gap-4 pb-2">
        <div ref="pickerHost" class="overflow-hidden rounded-2xl bg-secondary p-2" />

        <div v-if="presets.length > 0" class="flex flex-wrap gap-2">
          <button
            v-for="preset in presets"
            :key="preset"
            type="button"
            class="size-11 rounded-xl border-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="preset === draft ? 'border-primary' : 'border-transparent'"
            :style="{ backgroundColor: preset }"
            :aria-label="`选择颜色 ${preset}`"
            :aria-pressed="preset === draft"
            @click="choosePreset(preset)"
          />
        </div>

        <div class="flex flex-col gap-1.5">
          <span class="text-sm font-medium">HEX 值</span>
          <input
            v-model="hexInput"
            type="text"
            inputmode="text"
            maxlength="7"
            aria-label="HEX 值"
            placeholder="#rrggbb"
            class="min-h-11 w-full rounded-xl border border-transparent bg-secondary px-3 font-mono text-base text-foreground focus:border-primary focus:bg-surface focus:outline-none"
          />
          <span v-if="hexError" class="text-xs text-destructive" role="alert">{{ hexError }}</span>
        </div>

        <div class="flex gap-3">
          <button
            type="button"
            class="min-h-11 flex-1 rounded-xl bg-secondary px-4 text-sm font-medium text-secondary-foreground active:bg-secondary/70"
            @click="cancel"
          >
            取消
          </button>
          <button
            type="button"
            class="min-h-11 flex-1 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
            :disabled="Boolean(hexError)"
            @click="confirm"
          >
            确定
          </button>
        </div>
      </div>
    </BottomSheet>
  </div>
</template>
