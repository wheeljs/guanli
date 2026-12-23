<script setup lang="ts">
import AppIcon from '@/ui/components/AppIcon.vue'
import { useMediaUrl } from '@/ui/composables/use-media'

const props = withDefaults(
  defineProps<{
    hash: string | null | undefined
    alt: string
    /** 首屏主图可设为 eager；列表等默认懒加载（同时配合远端图片懒下载） */
    eager?: boolean
    /** cover：填满容器（可能裁剪）；contain：完整展示（可能留白） */
    fit?: 'cover' | 'contain'
  }>(),
  { eager: false, fit: 'cover' },
)

const { url } = useMediaUrl(() => props.hash ?? null)
</script>

<template>
  <div class="relative flex items-center justify-center overflow-hidden bg-black/15">
    <template v-if="url">
      <img
        :src="url"
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        class="absolute inset-0 size-full scale-110 object-cover opacity-45 blur-xl"
      />
      <img
        :src="url"
        :alt="alt"
        :loading="eager ? 'eager' : 'lazy'"
        decoding="async"
        class="absolute inset-0 size-full"
        :class="fit === 'contain' ? 'object-contain' : 'object-cover'"
      />
    </template>
    <AppIcon v-else name="image" class="text-lg text-current opacity-30" />
  </div>
</template>
