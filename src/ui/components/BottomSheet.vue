<script setup lang="ts">
import { nextTick, onBeforeUnmount, useTemplateRef, watch } from 'vue'

import IconButton from '@/ui/components/IconButton.vue'
import { useBackHandler } from '@/ui/composables/use-back-handler'

defineProps<{
  title?: string
  description?: string
}>()

const open = defineModel<boolean>('open', { required: true })

const panel = useTemplateRef<HTMLElement>('panel')
let previousFocus: HTMLElement | null = null
let keydownAttached = false

function close(): void {
  open.value = false
}

useBackHandler(
  () => open.value,
  () => close(),
)

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'textarea:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function focusableElements(): HTMLElement[] {
  if (!panel.value) {
    return []
  }
  return Array.from(panel.value.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.getAttribute('aria-hidden') !== 'true' && el.tabIndex !== -1,
  )
}

function onKeydown(event: KeyboardEvent): void {
  if (!open.value) {
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
    return
  }
  if (event.key !== 'Tab' || !panel.value) {
    return
  }
  const focusables = focusableElements()
  if (focusables.length === 0) {
    event.preventDefault()
    panel.value.focus()
    return
  }
  const first = focusables[0]
  const last = focusables[focusables.length - 1]
  if (!first || !last) {
    return
  }
  const active = document.activeElement
  const insidePanel = active instanceof Node && panel.value.contains(active)
  if (event.shiftKey) {
    if (!insidePanel || active === first || active === panel.value) {
      event.preventDefault()
      last.focus()
    }
  } else if (active === last || !insidePanel) {
    event.preventDefault()
    first.focus()
  }
}

function detach(): void {
  if (!keydownAttached) {
    return
  }
  document.removeEventListener('keydown', onKeydown, true)
  keydownAttached = false
}

watch(open, async (isOpen) => {
  if (isOpen) {
    const active = document.activeElement
    previousFocus = active instanceof HTMLElement ? active : null
    document.body.style.overflow = 'hidden'
    if (!keydownAttached) {
      document.addEventListener('keydown', onKeydown, true)
      keydownAttached = true
    }
    await nextTick()
    panel.value?.focus()
  } else {
    detach()
    document.body.style.overflow = ''
    const target = previousFocus
    previousFocus = null
    if (target && document.contains(target)) {
      target.focus()
    }
  }
})

onBeforeUnmount(() => {
  detach()
  if (open.value) {
    document.body.style.overflow = ''
  }
})
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="关闭弹层"
        tabindex="-1"
        class="absolute inset-0 cursor-default bg-black/45"
        @click="close"
      />
      <div
        ref="panel"
        role="dialog"
        aria-modal="true"
        :aria-label="title"
        tabindex="-1"
        class="relative z-10 flex max-h-[88dvh] w-full max-w-md flex-col rounded-t-3xl bg-card text-card-foreground shadow-xl outline-none sm:rounded-3xl"
      >
        <div class="flex items-start justify-between gap-2 px-4 pt-4 pb-2">
          <div class="min-w-0 flex-1">
            <h2 v-if="title" class="truncate text-base font-semibold">{{ title }}</h2>
            <p v-if="description" class="mt-0.5 text-xs text-muted-foreground">{{ description }}</p>
          </div>
          <slot name="header-action" />
          <IconButton icon="xmark" label="关闭" size="sm" class="-mt-1 -mr-1" @click="close" />
        </div>
        <div
          class="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
        >
          <slot />
        </div>
      </div>
    </div>
  </Teleport>
</template>
