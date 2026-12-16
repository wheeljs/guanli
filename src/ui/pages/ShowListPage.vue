<script setup lang="ts">
import AppIcon from '@/ui/components/AppIcon.vue'
import { showListChips } from '@/ui/pages/show-list-chips'
</script>

<template>
  <div class="mx-auto flex min-h-dvh w-full max-w-md flex-col">
    <header class="pt-safe px-safe sticky top-0 z-10 bg-background/95 backdrop-blur">
      <div class="flex h-14 items-center px-4">
        <h1 class="text-xl font-bold tracking-tight">演迹</h1>
      </div>
      <nav aria-label="快捷状态" class="px-4 pb-3">
        <ul class="flex gap-2 overflow-x-auto">
          <li v-for="chip in showListChips" :key="chip.key" class="shrink-0">
            <button
              type="button"
              class="min-h-11 rounded-xl px-4 text-sm font-medium transition-colors"
              :class="
                chip.active
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-surface text-muted-foreground active:bg-secondary'
              "
              :aria-pressed="chip.active"
            >
              {{ chip.label }}
            </button>
          </li>
        </ul>
      </nav>
    </header>

    <main class="flex-1 px-4 pt-2 pb-28">
      <div class="flex flex-col items-center gap-2 rounded-2xl bg-surface px-6 py-16 text-center">
        <p class="text-base font-semibold">还没有演出记录</p>
        <p class="text-sm text-muted-foreground">点右下角「＋」，记录你去看的第一场演出</p>
      </div>
    </main>

    <!-- 新建入口：M3 接入新建演出页 -->
    <div
      class="pointer-events-none fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-md justify-end px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
    >
      <button
        type="button"
        aria-label="新建演出"
        class="pointer-events-auto flex size-14 items-center justify-center rounded-full bg-fab text-fab-foreground shadow-lg shadow-black/15 transition-transform active:scale-95"
      >
        <AppIcon name="plus" class="size-6" />
      </button>
    </div>
  </div>
</template>
