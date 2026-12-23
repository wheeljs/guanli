<script setup lang="ts">
import { nextTick, onBeforeUnmount, useTemplateRef, watch } from 'vue'

import { useBackHandler } from '@/ui/composables/use-back-handler'

const props = withDefaults(
  defineProps<{
    title: string
    message: string
    confirmText?: string
    cancelText?: string
    destructive?: boolean
    loading?: boolean
  }>(),
  { confirmText: '确定', cancelText: '取消', destructive: false, loading: false },
)

const emit = defineEmits<{ confirm: [] }>()

const open = defineModel<boolean>('open', { required: true })

const panel = useTemplateRef<HTMLElement>('panel')
let previousFocus: HTMLElement | null = null
let keydownAttached = false

function close(): void {
  if (props.loading) {
    return
  }
  open.value = false
}

useBackHandler(
  () => open.value,
  () => close(),
)

function onKeydown(event: KeyboardEvent): void {
  if (!open.value) {
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
  }
}

watch(open, async (isOpen) => {
  if (isOpen) {
    const active = document.activeElement
    previousFocus = active instanceof HTMLElement ? active : null
    if (!keydownAttached) {
      document.addEventListener('keydown', onKeydown, true)
      keydownAttached = true
    }
    await nextTick()
    panel.value?.focus()
  } else {
    if (keydownAttached) {
      document.removeEventListener('keydown', onKeydown, true)
      keydownAttached = false
    }
    const target = previousFocus
    previousFocus = null
    if (target && document.contains(target)) {
      target.focus()
    }
  }
})

onBeforeUnmount(() => {
  if (keydownAttached) {
    document.removeEventListener('keydown', onKeydown, true)
  }
})
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-[60] flex items-center justify-center px-6">
      <button
        type="button"
        aria-label="关闭对话框"
        tabindex="-1"
        class="absolute inset-0 cursor-default bg-black/45"
        @click="close"
      />
      <div
        ref="panel"
        role="alertdialog"
        aria-modal="true"
        :aria-label="title"
        :aria-describedby="message ? 'confirm-message' : undefined"
        tabindex="-1"
        class="relative z-10 w-full max-w-sm rounded-2xl bg-card p-5 text-card-foreground shadow-xl outline-none"
      >
        <h2 class="text-base font-semibold">{{ title }}</h2>
        <p id="confirm-message" class="mt-2 text-sm leading-relaxed text-muted-foreground">
          {{ message }}
        </p>
        <div class="mt-5 flex gap-3">
          <button
            type="button"
            class="min-h-11 flex-1 rounded-xl bg-secondary px-4 text-sm font-medium text-secondary-foreground active:bg-secondary/70 disabled:opacity-50"
            :disabled="loading"
            @click="close"
          >
            {{ cancelText }}
          </button>
          <button
            type="button"
            class="min-h-11 flex-1 rounded-xl px-4 text-sm font-medium disabled:opacity-50"
            :class="
              destructive
                ? 'bg-destructive text-destructive-foreground'
                : 'bg-primary text-primary-foreground'
            "
            :disabled="loading"
            @click="emit('confirm')"
          >
            {{ loading ? '处理中…' : confirmText }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
