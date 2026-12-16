<script setup lang="ts">
import { computed, ref } from 'vue'

import { useServices } from '@/app/providers'
import AppIcon from '@/ui/components/AppIcon.vue'
import ConfirmDialog from '@/ui/components/ConfirmDialog.vue'
import EmptyState from '@/ui/components/EmptyState.vue'
import IconButton from '@/ui/components/IconButton.vue'
import AddSongsSheet from '@/ui/components/setlist/AddSongsSheet.vue'
import ApplySingersSheet from '@/ui/components/setlist/ApplySingersSheet.vue'
import AssignSongsSheet from '@/ui/components/setlist/AssignSongsSheet.vue'
import ChapterSheet from '@/ui/components/setlist/ChapterSheet.vue'
import ReuseSetlistSheet from '@/ui/components/setlist/ReuseSetlistSheet.vue'
import ReuseSongsSheet from '@/ui/components/setlist/ReuseSongsSheet.vue'
import SetlistSongRow from '@/ui/components/setlist/SetlistSongRow.vue'
import SongEditSheet from '@/ui/components/setlist/SongEditSheet.vue'
import { showToast } from '@/ui/composables/use-toast'
import {
  addChapter,
  addSongs,
  addSongsFromText,
  appendSetlist,
  applySingers,
  assignSongsToChapter,
  clearUnassigned,
  cloneSetlist,
  listChapterSongs,
  listChapters,
  listUnassignedSongs,
  moveChapter,
  nextChapterTitle,
  removeChapter,
  removeSong,
  renameChapter,
  updateSong,
  type SongLibraryEntry,
} from '@/domain/setlist'
import { errorMessage } from '@/ui/lib/errors'
import type { Chapter, Setlist, Show, Song } from '@/domain/types'

const props = withDefaults(
  defineProps<{
    modelValue: Setlist
    /** 当前演出 id（编辑态）；复用歌单时排除自身 */
    showId?: string | null
  }>(),
  { showId: null },
)

const emit = defineEmits<{ 'update:modelValue': [value: Setlist] }>()

const services = useServices()

// 歌单派生视图
const chapters = computed(() => listChapters(props.modelValue))
const unassigned = computed(() => listUnassignedSongs(props.modelValue))
const totalSongs = computed(() => props.modelValue.songs.length)
const isCompletelyEmpty = computed(() => chapters.value.length === 0 && totalSongs.value === 0)
const songsByChapter = computed(() => {
  const map = new Map<string, Song[]>()
  for (const chapter of chapters.value) {
    map.set(chapter.id, listChapterSongs(props.modelValue, chapter.id))
  }
  return map
})

function songsInChapter(chapterId: string): Song[] {
  return songsByChapter.value.get(chapterId) ?? []
}

function update(next: Setlist): void {
  emit('update:modelValue', next)
}

// 章节折叠
const collapsed = ref<Record<string, boolean>>({})

function isCollapsed(chapterId: string): boolean {
  return collapsed.value[chapterId] === true
}

function toggleChapter(chapterId: string): void {
  collapsed.value = { ...collapsed.value, [chapterId]: !isCollapsed(chapterId) }
}

// 添加歌曲
const addSongsOpen = ref(false)

function onAddSongs(text: string): void {
  const result = addSongsFromText(props.modelValue, text)
  if (result.added.length === 0) {
    return
  }
  update(result.setlist)
  showToast(`已添加 ${result.added.length} 首歌曲`)
}

// 章节增删改与排序
const chapterOpen = ref(false)
const chapterMode = ref<'add' | 'rename'>('add')
const chapterTarget = ref<Chapter | null>(null)
const chapterInitialTitle = ref('')
const pendingChapterDelete = ref<Chapter | null>(null)

const chapterDeleteMessage = computed(() => {
  const chapter = pendingChapterDelete.value
  if (!chapter) {
    return ''
  }
  const count = songsInChapter(chapter.id).length
  if (count > 0) {
    return `删除「${chapter.title}」后，其中的 ${count} 首歌曲会回到未分配区末尾。`
  }
  return `确定删除章节「${chapter.title}」吗？`
})

function openAddChapter(): void {
  chapterMode.value = 'add'
  chapterTarget.value = null
  chapterInitialTitle.value = nextChapterTitle(chapters.value.length)
  chapterOpen.value = true
}

function openRenameChapter(chapter: Chapter): void {
  chapterMode.value = 'rename'
  chapterTarget.value = chapter
  chapterInitialTitle.value = chapter.title
  chapterOpen.value = true
}

function onChapterSubmit(title: string): void {
  if (chapterMode.value === 'rename' && chapterTarget.value) {
    update(renameChapter(props.modelValue, chapterTarget.value.id, title))
    showToast('已重命名章节')
    return
  }
  const result = addChapter(props.modelValue, title)
  update(result.setlist)
  showToast(`已添加章节「${result.chapter.title}」`)
}

function onMoveChapter(chapterId: string, direction: 'up' | 'down'): void {
  update(moveChapter(props.modelValue, chapterId, direction))
}

function confirmChapterDelete(): void {
  const chapter = pendingChapterDelete.value
  if (!chapter) {
    return
  }
  update(removeChapter(props.modelValue, chapter.id))
  pendingChapterDelete.value = null
  showToast(`已删除章节「${chapter.title}」`)
}

// 分配歌曲到章节
const assignOpen = ref(false)
const assignChapterId = ref<string | null>(null)
const assignSelectedIds = ref<string[]>([])

function openAssign(chapterId: string | null): void {
  assignChapterId.value = chapterId
  assignSelectedIds.value = unassigned.value.map((song) => song.id)
  assignOpen.value = true
}

function onAssign(payload: { chapterId: string; songIds: string[] }): void {
  update(assignSongsToChapter(props.modelValue, payload.chapterId, payload.songIds))
  showToast(`已分配 ${payload.songIds.length} 首歌曲`)
}

// 编辑与删除歌曲
const songEditOpen = ref(false)
const editingSong = ref<Song | null>(null)

function openEditSong(song: Song): void {
  editingSong.value = song
  songEditOpen.value = true
}

function onSongSubmit(payload: { title: string; singers: string[] }): void {
  const song = editingSong.value
  if (!song) {
    return
  }
  update(updateSong(props.modelValue, song.id, payload))
  editingSong.value = null
  showToast('已保存歌曲')
}

function onRemoveSong(song: Song): void {
  update(removeSong(props.modelValue, song.id))
  showToast(`已删除歌曲「${song.title}」`)
}

// 清空未分配歌曲与批量填入歌手
const applySingersOpen = ref(false)
const clearConfirmOpen = ref(false)

function confirmClearUnassigned(): void {
  const count = unassigned.value.length
  update(clearUnassigned(props.modelValue))
  clearConfirmOpen.value = false
  showToast(`已清空 ${count} 首未分配歌曲`)
}

function onApplySingers(payload: { scope: 'unassigned' | 'all'; singers: string[] }): void {
  const result = applySingers(props.modelValue, payload)
  update(result.setlist)
  showToast(
    result.updatedCount > 0 ? `已为 ${result.updatedCount} 首歌曲填入歌手` : '没有需要更新的歌曲',
  )
}

// 复用已有演出的歌单或歌曲
const reuseSetlistOpen = ref(false)
const reuseSongsOpen = ref(false)
const candidateShows = ref<Show[]>([])
const candidateShowsLoading = ref(false)

async function loadCandidateShows(): Promise<void> {
  if (candidateShowsLoading.value) {
    return
  }
  candidateShowsLoading.value = true
  try {
    const shows = await services.shows.listAll()
    candidateShows.value = shows
  } catch (err) {
    showToast(errorMessage(err, '读取已有演出失败'), 'error')
  } finally {
    candidateShowsLoading.value = false
  }
}

function openReuseSetlist(): void {
  reuseSetlistOpen.value = true
  void loadCandidateShows()
}

function openReuseSongs(): void {
  reuseSongsOpen.value = true
  void loadCandidateShows()
}

function onReuseSetlist(payload: { source: Show; mode: 'append' | 'replace' }): void {
  const next =
    payload.mode === 'replace'
      ? cloneSetlist(payload.source.setlist)
      : appendSetlist(props.modelValue, payload.source.setlist)
  update(next)
  showToast(
    payload.mode === 'replace'
      ? `已用「${payload.source.title}」的歌单覆盖当前歌单`
      : `已追加「${payload.source.title}」的歌单`,
  )
}

function onReuseSongs(entries: SongLibraryEntry[]): void {
  const result = addSongs(
    props.modelValue,
    entries.map((entry) => ({ title: entry.title, singers: entry.singers })),
  )
  if (result.added.length === 0) {
    return
  }
  update(result.setlist)
  showToast(`已追加 ${result.added.length} 首歌曲`)
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <!-- 操作条 -->
    <div class="flex flex-wrap gap-2">
      <button
        type="button"
        class="min-h-10 rounded-full bg-brand-soft px-3.5 text-sm font-medium text-primary active:bg-primary/15"
        @click="addSongsOpen = true"
      >
        添加歌曲
      </button>
      <button
        type="button"
        class="min-h-10 rounded-full bg-brand-soft px-3.5 text-sm font-medium text-primary active:bg-primary/15"
        @click="openAddChapter"
      >
        添加章节
      </button>
      <button
        type="button"
        class="min-h-10 rounded-full bg-brand-soft px-3.5 text-sm font-medium text-primary active:bg-primary/15"
        @click="openReuseSetlist"
      >
        复用歌单
      </button>
      <button
        type="button"
        class="min-h-10 rounded-full bg-brand-soft px-3.5 text-sm font-medium text-primary active:bg-primary/15"
        @click="openReuseSongs"
      >
        复用歌曲
      </button>
      <button
        type="button"
        class="min-h-10 rounded-full bg-brand-soft px-3.5 text-sm font-medium text-primary active:bg-primary/15 disabled:opacity-40"
        :disabled="totalSongs === 0"
        @click="applySingersOpen = true"
      >
        一键填入歌手
      </button>
    </div>

    <ul class="list-none text-xs leading-relaxed text-muted-foreground">
      <li>建议顺序：添加歌曲 → 一键填入歌手 → 添加章节 → 分配歌曲</li>
      <li>修改歌单后请点击底部「保存」才会写入演出</li>
    </ul>

    <EmptyState
      v-if="isCompletelyEmpty"
      title="歌单还是空的"
      description="点击上方「添加歌曲」批量录入，或从已有演出「复用歌单」「复用歌曲」"
    />

    <template v-else>
      <!-- 未分配区 -->
      <section
        v-if="unassigned.length > 0"
        aria-labelledby="setlist-unassigned-heading"
        class="rounded-2xl bg-surface p-4"
      >
        <div class="flex items-center justify-between gap-2">
          <h3 id="setlist-unassigned-heading" class="text-sm font-semibold">
            未分配歌曲（{{ unassigned.length }} 首）
          </h3>
          <div class="flex shrink-0 items-center gap-1">
            <button
              v-if="chapters.length > 0"
              type="button"
              class="min-h-9 rounded-lg px-2 text-xs font-medium text-primary active:bg-brand-soft"
              @click="openAssign(null)"
            >
              分配
            </button>
            <button
              type="button"
              class="min-h-9 rounded-lg px-2 text-xs font-medium text-destructive active:bg-destructive/10"
              @click="clearConfirmOpen = true"
            >
              清空
            </button>
          </div>
        </div>
        <ol class="mt-2 flex flex-col gap-1.5">
          <SetlistSongRow
            v-for="(song, index) in unassigned"
            :key="song.id"
            :song="song"
            :index="index"
            @edit="openEditSong(song)"
            @remove="onRemoveSong(song)"
          />
        </ol>
      </section>

      <!-- 章节列表 -->
      <section aria-labelledby="setlist-chapters-heading" class="flex flex-col gap-2">
        <div class="flex items-center justify-between gap-2">
          <h3 id="setlist-chapters-heading" class="text-sm font-semibold">章节列表</h3>
          <span class="text-xs text-muted-foreground">共 {{ totalSongs }} 首</span>
        </div>

        <p
          v-if="chapters.length === 0"
          class="rounded-2xl bg-surface px-4 py-6 text-center text-sm text-muted-foreground"
        >
          还没有章节；添加章节后可把未分配歌曲归入章节
        </p>

        <article
          v-for="(chapter, chapterIndex) in chapters"
          :key="chapter.id"
          class="rounded-2xl bg-surface"
        >
          <div class="flex items-center gap-0.5 px-2 py-1.5">
            <button
              type="button"
              class="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-xl px-2 text-left"
              :aria-expanded="!isCollapsed(chapter.id)"
              :aria-controls="`setlist-chapter-songs-${chapter.id}`"
              @click="toggleChapter(chapter.id)"
            >
              <AppIcon
                :name="isCollapsed(chapter.id) ? 'chevron-right' : 'chevron-down'"
                class="shrink-0 text-xs text-muted-foreground"
              />
              <span class="min-w-0 flex-1 truncate text-sm font-semibold">
                {{ chapter.title }}
                <span class="ml-1 text-xs font-normal text-muted-foreground">
                  （共 {{ songsInChapter(chapter.id).length }} 首）
                </span>
              </span>
            </button>
            <button
              v-if="unassigned.length > 0"
              type="button"
              class="min-h-9 shrink-0 rounded-lg px-2 text-xs font-medium text-primary active:bg-brand-soft"
              :aria-label="`分配歌曲到 ${chapter.title}`"
              @click="openAssign(chapter.id)"
            >
              分配
            </button>
            <IconButton
              icon="arrow-up"
              :label="`上移章节 ${chapter.title}`"
              size="sm"
              :disabled="chapterIndex === 0"
              @click="onMoveChapter(chapter.id, 'up')"
            />
            <IconButton
              icon="arrow-down"
              :label="`下移章节 ${chapter.title}`"
              size="sm"
              :disabled="chapterIndex === chapters.length - 1"
              @click="onMoveChapter(chapter.id, 'down')"
            />
            <IconButton
              icon="pen"
              :label="`重命名章节 ${chapter.title}`"
              size="sm"
              class="text-primary"
              @click="openRenameChapter(chapter)"
            />
            <IconButton
              icon="trash"
              :label="`删除章节 ${chapter.title}`"
              size="sm"
              class="text-destructive"
              @click="pendingChapterDelete = chapter"
            />
          </div>

          <ol
            v-show="!isCollapsed(chapter.id)"
            :id="`setlist-chapter-songs-${chapter.id}`"
            class="flex flex-col gap-1.5 px-3 pb-3"
          >
            <template v-if="songsInChapter(chapter.id).length === 0">
              <li class="rounded-xl bg-background px-3 py-2 text-xs text-muted-foreground">
                章节内还没有歌曲
              </li>
            </template>
            <template v-else>
              <SetlistSongRow
                v-for="(song, songIndex) in songsInChapter(chapter.id)"
                :key="song.id"
                :song="song"
                :index="songIndex"
                @edit="openEditSong(song)"
                @remove="onRemoveSong(song)"
              />
            </template>
          </ol>
        </article>
      </section>
    </template>

    <!-- 歌单各弹层 -->
    <AddSongsSheet v-model:open="addSongsOpen" @submit="onAddSongs" />

    <ChapterSheet
      v-model:open="chapterOpen"
      :mode="chapterMode"
      :initial-title="chapterInitialTitle"
      @submit="onChapterSubmit"
    />

    <AssignSongsSheet
      v-model:open="assignOpen"
      :chapters="chapters"
      :songs="modelValue.songs"
      :default-chapter-id="assignChapterId"
      :default-selected-ids="assignSelectedIds"
      @submit="onAssign"
    />

    <SongEditSheet v-model:open="songEditOpen" :song="editingSong" @submit="onSongSubmit" />

    <ApplySingersSheet
      v-model:open="applySingersOpen"
      :unassigned-count="unassigned.length"
      :total-count="totalSongs"
      @submit="onApplySingers"
    />

    <ReuseSetlistSheet
      v-model:open="reuseSetlistOpen"
      :shows="candidateShows"
      :exclude-show-id="showId"
      :loading="candidateShowsLoading"
      @submit="onReuseSetlist"
    />

    <ReuseSongsSheet
      v-model:open="reuseSongsOpen"
      :shows="candidateShows"
      :loading="candidateShowsLoading"
      @submit="onReuseSongs"
    />

    <!-- 删除章节确认 -->
    <ConfirmDialog
      :open="pendingChapterDelete !== null"
      title="删除章节"
      :message="chapterDeleteMessage"
      confirm-text="删除"
      destructive
      @update:open="
        (open) => {
          if (!open) pendingChapterDelete = null
        }
      "
      @confirm="confirmChapterDelete"
    />

    <!-- 清空未分配确认 -->
    <ConfirmDialog
      v-model:open="clearConfirmOpen"
      title="清空未分配歌曲"
      :message="`将移除未分配区的 ${unassigned.length} 首歌曲（已分配章节的歌曲不受影响），是否继续？`"
      confirm-text="清空"
      destructive
      @confirm="confirmClearUnassigned"
    />
  </div>
</template>
