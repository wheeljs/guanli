<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { useServices } from '@/app/providers'
import AppBar from '@/ui/components/AppBar.vue'
import ConfirmDialog from '@/ui/components/ConfirmDialog.vue'
import EmptyState from '@/ui/components/EmptyState.vue'
import { useDataChanged } from '@/ui/composables/use-data-events'
import { showToast } from '@/ui/composables/use-toast'
import { errorMessage } from '@/ui/lib/errors'
import { formatIsoDateTime } from '@/ui/lib/format'
import type { ShowCardVM } from '@/data/ports/show'

const services = useServices()

// 回收站列表加载
const cards = ref<ShowCardVM[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)

async function load(): Promise<void> {
  loading.value = true
  try {
    cards.value = await services.queries.listTrashCards()
    loadError.value = null
  } catch (err) {
    loadError.value = errorMessage(err, '加载失败，请重试')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  document.title = '回收站 · 观历'
  void load()
})

useDataChanged(() => load())

// 恢复与彻底删除
const busy = ref(false)
const purgeTarget = ref<{ mode: 'single' | 'all'; card: ShowCardVM | null } | null>(null)

async function restore(card: ShowCardVM): Promise<void> {
  if (busy.value) {
    return
  }
  busy.value = true
  try {
    await services.shows.restore(card.id)
    showToast('已恢复演出')
    await load()
  } catch (err) {
    showToast(errorMessage(err, '恢复失败'), 'error')
  } finally {
    busy.value = false
  }
}

function askPurge(card: ShowCardVM): void {
  purgeTarget.value = { mode: 'single', card }
}

function askClearAll(): void {
  if (cards.value.length === 0) {
    return
  }
  purgeTarget.value = { mode: 'all', card: null }
}

async function confirmPurge(): Promise<void> {
  const target = purgeTarget.value
  if (!target || busy.value) {
    return
  }
  busy.value = true
  try {
    if (target.mode === 'all') {
      const count = cards.value.length
      await services.shows.purgeTrashed()
      showToast(`已彻底删除 ${count} 场演出`)
    } else if (target.card) {
      await services.shows.purge(target.card.id)
      showToast('已彻底删除')
    }
    purgeTarget.value = null
    await load()
  } catch (err) {
    showToast(errorMessage(err, '删除失败'), 'error')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="mx-auto flex min-h-dvh w-full max-w-md flex-col">
    <AppBar title="回收站">
      <template #actions>
        <button
          v-if="cards.length > 0"
          type="button"
          class="min-h-11 rounded-xl px-3 text-sm font-medium text-destructive active:bg-destructive/10"
          @click="askClearAll"
        >
          清空
        </button>
      </template>
    </AppBar>

    <main class="flex-1 px-4 pt-4 pb-10">
      <p
        v-if="loading && cards.length === 0"
        role="status"
        class="py-16 text-center text-sm text-muted-foreground"
      >
        正在加载…
      </p>

      <div
        v-else-if="loadError"
        class="flex flex-col items-center gap-3 rounded-2xl bg-surface px-6 py-12 text-center"
        role="alert"
      >
        <p class="text-sm text-destructive">{{ loadError }}</p>
        <button
          type="button"
          class="min-h-11 rounded-xl bg-secondary px-4 text-sm font-medium"
          @click="void load()"
        >
          重试
        </button>
      </div>

      <EmptyState
        v-else-if="cards.length === 0"
        title="回收站是空的"
        description="在首页卡片菜单中选择删除后，演出会暂存在这里"
      />

      <ul v-else class="flex flex-col gap-3">
        <li
          v-for="card in cards"
          :key="card.id"
          class="flex flex-col gap-2 rounded-2xl bg-surface p-4"
        >
          <div class="flex items-start justify-between gap-2">
            <p class="min-w-0 flex-1 text-sm font-semibold break-words">{{ card.title }}</p>
            <span
              class="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground"
            >
              {{ card.statusLabel }}
            </span>
          </div>
          <p class="text-xs text-muted-foreground">{{ card.cityLabel }} | {{ card.venueLabel }}</p>
          <p class="text-xs text-muted-foreground">
            删除于 {{ formatIsoDateTime(card.deletedAt, '—') }}
          </p>
          <div class="mt-1 flex gap-2">
            <button
              type="button"
              class="min-h-11 flex-1 rounded-xl bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-50"
              :disabled="busy"
              @click="void restore(card)"
            >
              恢复
            </button>
            <button
              type="button"
              class="min-h-11 flex-1 rounded-xl bg-destructive/10 px-3 text-sm font-medium text-destructive disabled:opacity-50"
              :disabled="busy"
              @click="askPurge(card)"
            >
              彻底删除
            </button>
          </div>
        </li>
      </ul>
    </main>

    <ConfirmDialog
      :open="purgeTarget !== null"
      title="彻底删除"
      :message="
        purgeTarget?.mode === 'all'
          ? `清空回收站将彻底删除 ${cards.length} 场演出，删除后无法恢复。`
          : `彻底删除「${purgeTarget?.card?.title ?? ''}」后无法恢复，也不会再同步到其他设备。`
      "
      confirm-text="彻底删除"
      destructive
      :loading="busy"
      @update:open="
        (value) => {
          if (!value) purgeTarget = null
        }
      "
      @confirm="void confirmPurge()"
    />
  </div>
</template>
