<script setup lang="ts">
import IconButton from '@/ui/components/IconButton.vue'
import type { Song } from '@/domain/types'

defineProps<{
  song: Song
  index: number
}>()

const emit = defineEmits<{ edit: []; remove: [] }>()
</script>

<template>
  <li class="flex items-center gap-1 rounded-xl bg-background px-3 py-1.5">
    <span class="w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
      {{ index + 1 }}.
    </span>
    <div class="min-w-0 flex-1 py-1">
      <p class="truncate text-sm text-foreground">{{ song.title }}</p>
      <p v-if="song.singers.length > 0" class="truncate text-xs text-muted-foreground">
        {{ song.singers.join('、') }}
      </p>
    </div>
    <IconButton
      icon="pen"
      :label="`编辑歌曲 ${song.title}`"
      size="sm"
      class="text-primary"
      @click="emit('edit')"
    />
    <IconButton
      icon="trash"
      :label="`删除歌曲 ${song.title}`"
      size="sm"
      class="text-destructive"
      @click="emit('remove')"
    />
  </li>
</template>
