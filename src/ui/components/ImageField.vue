<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue'

import AppIcon from '@/ui/components/AppIcon.vue'
import IconButton from '@/ui/components/IconButton.vue'
import MediaImage from '@/ui/components/MediaImage.vue'
import { useServices } from '@/app/providers'
import { errorMessage } from '@/ui/lib/errors'
import type { MediaKind } from '@/data/ports/media'
import type { MediaRef } from '@/domain/types'

const props = defineProps<{
  kind: MediaKind
  label: string
}>()

const model = defineModel<MediaRef | null>({ required: true })

const previewClass = computed(() =>
  props.kind === 'cover' ? 'aspect-[3/4] w-24' : 'aspect-video w-56 max-w-full',
)

const services = useServices()
const inputRef = useTemplateRef<HTMLInputElement>('inputRef')
const busy = ref(false)
const error = ref<string | null>(null)

function pick(): void {
  inputRef.value?.click()
}

async function onFileChange(event: Event): Promise<void> {
  const target = event.target
  if (!(target instanceof HTMLInputElement)) {
    return
  }
  const file = target.files?.[0]
  target.value = ''
  if (!file) {
    return
  }
  busy.value = true
  error.value = null
  try {
    const saved = await services.media.save(file, props.kind)
    model.value = saved
  } catch (err) {
    error.value = errorMessage(err, '图片处理失败，请重试')
  } finally {
    busy.value = false
  }
}

function remove(): void {
  error.value = null
  model.value = null
}
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <div class="relative overflow-hidden rounded-xl bg-secondary" :class="previewClass">
      <template v-if="model">
        <MediaImage
          :hash="model.hash"
          :alt="`${label}预览`"
          :fit="kind === 'cover' ? 'cover' : 'contain'"
          class="size-full"
        />
        <button
          type="button"
          class="absolute inset-0 flex items-end justify-center bg-black/0 pb-1.5 text-xs font-medium text-white opacity-0 transition-opacity focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:opacity-100 hover:opacity-100"
          :aria-label="`更换${label}`"
          :disabled="busy"
          @click="pick"
        >
          <span class="rounded-full bg-black/60 px-2 py-0.5">更换</span>
        </button>
        <IconButton
          icon="xmark"
          :label="`删除${label}`"
          size="sm"
          class="absolute top-1 right-1 !bg-black/55 !text-white"
          :disabled="busy"
          @click="remove"
        />
      </template>
      <button
        v-else
        type="button"
        class="flex size-full flex-col items-center justify-center gap-1 text-muted-foreground active:bg-secondary/70"
        :aria-label="`添加${label}`"
        :disabled="busy"
        @click="pick"
      >
        <AppIcon name="plus" class="text-lg" />
        <span class="text-xs">{{ busy ? '处理中…' : '添加图片' }}</span>
      </button>
      <span
        v-if="busy && model"
        class="absolute inset-0 flex items-center justify-center bg-black/50 text-xs text-white"
        role="status"
      >
        处理中…
      </span>
    </div>
    <p v-if="error" class="text-xs text-destructive" role="alert">{{ error }}</p>
    <input
      ref="inputRef"
      type="file"
      accept="image/*"
      class="hidden"
      tabindex="-1"
      aria-hidden="true"
      @change="onFileChange"
    />
  </div>
</template>
