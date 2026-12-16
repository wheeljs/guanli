import { defaultIdFactory, type IdFactory } from './ids'
import type { Chapter, Setlist, Show, Song } from './types'

const UNASSIGNED_KEY = '\u0000unassigned'

function byOrder<T extends { order: number }>(items: readonly T[]): T[] {
  // Array.prototype.sort 稳定：order 相同保持原相对顺序
  return items.slice().sort((a, b) => a.order - b.order)
}

/** 规范化歌单：章节按 order 排序并重排为 0..n-1；歌曲按分组（未分配在前、再按章节顺序）排序并重排 order；指向不存在章节的歌曲归为未分配 */
export function normalizeSetlist(setlist: Setlist): Setlist {
  const chapters = byOrder(setlist.chapters).map((chapter, index) => ({
    ...chapter,
    order: index,
  }))
  const chapterIds = new Set(chapters.map((chapter) => chapter.id))

  const groups = new Map<string, { song: Song; index: number }[]>()
  const addToGroup = (key: string, song: Song, index: number) => {
    const list = groups.get(key)
    if (list) {
      list.push({ song, index })
    } else {
      groups.set(key, [{ song, index }])
    }
  }

  setlist.songs.forEach((song, index) => {
    const key =
      song.chapterId !== null && chapterIds.has(song.chapterId) ? song.chapterId : UNASSIGNED_KEY
    addToGroup(key, song, index)
  })

  const orderedKeys = [UNASSIGNED_KEY, ...chapters.map((chapter) => chapter.id)]
  const songs: Song[] = []
  for (const key of orderedKeys) {
    const entries = groups.get(key)
    if (!entries) {
      continue
    }
    entries.sort((a, b) => a.song.order - b.song.order || a.index - b.index)
    entries.forEach((entry, order) => {
      songs.push({
        ...entry.song,
        chapterId: key === UNASSIGNED_KEY ? null : key,
        order,
      })
    })
  }

  return { chapters, songs }
}

export function listChapters(setlist: Setlist): Chapter[] {
  return byOrder(setlist.chapters).map((chapter, order) => ({ ...chapter, order }))
}

export function listUnassignedSongs(setlist: Setlist): Song[] {
  return byOrder(setlist.songs.filter((song) => song.chapterId === null))
}

export function listChapterSongs(setlist: Setlist, chapterId: string): Song[] {
  return byOrder(setlist.songs.filter((song) => song.chapterId === chapterId))
}

/** 空白歌单 */
export function emptySetlist(): Setlist {
  return { chapters: [], songs: [] }
}

const CN_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九']

function chineseNumber(n: number): string {
  if (n <= 0) {
    return String(n)
  }
  if (n < 10) {
    return CN_DIGITS[n] ?? String(n)
  }
  if (n === 10) {
    return '十'
  }
  if (n < 20) {
    return `十${CN_DIGITS[n - 10] ?? ''}`
  }
  if (n < 100) {
    const tens = Math.floor(n / 10)
    const ones = n % 10
    return `${CN_DIGITS[tens] ?? ''}十${ones === 0 ? '' : (CN_DIGITS[ones] ?? '')}`
  }
  if (n < 1000) {
    const hundreds = Math.floor(n / 100)
    const rest = n % 100
    const prefix = `${CN_DIGITS[hundreds] ?? ''}百`
    if (rest === 0) {
      return prefix
    }
    if (rest < 10) {
      return `${prefix}零${CN_DIGITS[rest] ?? ''}`
    }
    return `${prefix}${chineseNumber(rest)}`
  }
  return String(n)
}

/** 默认章节名：第 1 章 → “第一章”，第 12 章 → “第十二章” */
export function nextChapterTitle(existingCount: number): string {
  return `第${chineseNumber(existingCount + 1)}章`
}

/** 批量输入拆分：支持英文逗号、中文逗号、顿号、正/全角斜杠与换行；去空白、去空项 */
export function parseSongTitles(text: string): string[] {
  return text
    .split(/[,，、/／\r\n]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

function normalizeSingers(singers: readonly string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of singers) {
    const name = raw.trim()
    if (!name || seen.has(name)) {
      continue
    }
    seen.add(name)
    result.push(name)
  }
  return result
}

function maxOrderInGroup(songs: readonly Song[], chapterId: string | null): number {
  let max = -1
  for (const song of songs) {
    if (song.chapterId === chapterId && song.order > max) {
      max = song.order
    }
  }
  return max
}

export interface AddSongsResult {
  setlist: Setlist
  added: Song[]
}

/**
 * 追加歌曲到未分配区。
 * `entries` 支持纯歌名或带歌手的条目；空白标题忽略。
 */
export function addSongs(
  setlist: Setlist,
  entries: readonly (string | { title: string; singers?: readonly string[] })[],
  newId: IdFactory = defaultIdFactory,
): AddSongsResult {
  const base = normalizeSetlist(setlist)
  let nextOrder = maxOrderInGroup(base.songs, null) + 1
  const added: Song[] = []
  for (const entry of entries) {
    const title = (typeof entry === 'string' ? entry : entry.title).trim()
    if (!title) {
      continue
    }
    const singers = typeof entry === 'string' ? [] : normalizeSingers(entry.singers ?? [])
    added.push({
      id: newId(),
      title,
      singers,
      chapterId: null,
      order: nextOrder,
    })
    nextOrder += 1
  }
  if (added.length === 0) {
    return { setlist: base, added }
  }
  return {
    setlist: normalizeSetlist({ ...base, songs: [...base.songs, ...added] }),
    added,
  }
}

/** 便捷入口：直接解析批量文本并加入未分配区 */
export function addSongsFromText(
  setlist: Setlist,
  text: string,
  newId: IdFactory = defaultIdFactory,
): AddSongsResult {
  return addSongs(setlist, parseSongTitles(text), newId)
}

export interface AddChapterResult {
  setlist: Setlist
  chapter: Chapter
}

/** 添加章节；标题留空时按已有章节数生成“第 N 章” */
export function addChapter(
  setlist: Setlist,
  title: string | null | undefined,
  newId: IdFactory = defaultIdFactory,
): AddChapterResult {
  const base = normalizeSetlist(setlist)
  const finalTitle = title?.trim() || nextChapterTitle(base.chapters.length)
  const chapter: Chapter = {
    id: newId(),
    title: finalTitle,
    order: base.chapters.length,
  }
  return {
    setlist: normalizeSetlist({ chapters: [...base.chapters, chapter], songs: base.songs }),
    chapter,
  }
}

export function renameChapter(setlist: Setlist, chapterId: string, title: string): Setlist {
  const nextTitle = title.trim()
  if (!nextTitle) {
    return normalizeSetlist(setlist)
  }
  return normalizeSetlist({
    chapters: setlist.chapters.map((chapter) =>
      chapter.id === chapterId ? { ...chapter, title: nextTitle } : chapter,
    ),
    songs: setlist.songs,
  })
}

/** 删除章节：章内歌曲回到未分配区末尾（保持相对顺序） */
export function removeChapter(setlist: Setlist, chapterId: string): Setlist {
  const base = normalizeSetlist(setlist)
  if (!base.chapters.some((chapter) => chapter.id === chapterId)) {
    return base
  }
  const chapters = base.chapters.filter((chapter) => chapter.id !== chapterId)
  let nextOrder = listUnassignedSongs(base).length
  const orphaned = listChapterSongs(base, chapterId).map((song) => ({
    ...song,
    chapterId: null,
    order: nextOrder++,
  }))
  const remaining = base.songs.filter((song) => song.chapterId !== chapterId)
  return normalizeSetlist({ chapters, songs: [...remaining, ...orphaned] })
}

/** 上移 / 下移章节 */
export function moveChapter(
  setlist: Setlist,
  chapterId: string,
  direction: 'up' | 'down',
): Setlist {
  const base = normalizeSetlist(setlist)
  const index = base.chapters.findIndex((chapter) => chapter.id === chapterId)
  if (index < 0) {
    return base
  }
  const target = direction === 'up' ? index - 1 : index + 1
  if (target < 0 || target >= base.chapters.length) {
    return base
  }
  const chapters = base.chapters.slice()
  const a = chapters[index]
  const b = chapters[target]
  if (!a || !b) {
    return base
  }
  chapters[index] = b
  chapters[target] = a
  const reordered = chapters.map((chapter, order) => ({ ...chapter, order }))
  return normalizeSetlist({ chapters: reordered, songs: base.songs })
}

/**
 * 把选中的歌曲分配到指定章节末尾（按 songIds 的顺序）；
 * 已在其他分组的歌曲会被移走，原分组自动压缩序号。
 */
export function assignSongsToChapter(
  setlist: Setlist,
  chapterId: string,
  songIds: readonly string[],
): Setlist {
  const base = normalizeSetlist(setlist)
  if (!base.chapters.some((chapter) => chapter.id === chapterId)) {
    return base
  }
  const selected = new Set(songIds)
  if (selected.size === 0) {
    return base
  }
  const orderedIds = songIds.filter((id, index) => songIds.indexOf(id) === index)
  const targets = orderedIds
    .map((id) => base.songs.find((song) => song.id === id))
    .filter((song): song is Song => song !== undefined)
  if (targets.length === 0) {
    return base
  }

  const remaining = base.songs.filter((song) => !selected.has(song.id))
  let nextOrder = maxOrderInGroup(remaining, chapterId) + 1
  const moved = targets.map((song) => ({
    ...song,
    chapterId,
    order: nextOrder++,
  }))
  return normalizeSetlist({ chapters: base.chapters, songs: [...remaining, ...moved] })
}

/** 清空未分配区：删除所有未分配歌曲（已分配章节的不受影响） */
export function clearUnassigned(setlist: Setlist): Setlist {
  const base = normalizeSetlist(setlist)
  return normalizeSetlist({
    chapters: base.chapters,
    songs: base.songs.filter((song) => song.chapterId !== null),
  })
}

export function updateSong(
  setlist: Setlist,
  songId: string,
  patch: { title?: string; singers?: readonly string[] },
): Setlist {
  const base = normalizeSetlist(setlist)
  const songs = base.songs.map((song) => {
    if (song.id !== songId) {
      return song
    }
    const nextTitle = patch.title === undefined ? song.title : patch.title.trim() || song.title
    const nextSingers = patch.singers === undefined ? song.singers : normalizeSingers(patch.singers)
    return { ...song, title: nextTitle, singers: nextSingers }
  })
  return normalizeSetlist({ chapters: base.chapters, songs })
}

export function removeSong(setlist: Setlist, songId: string): Setlist {
  const base = normalizeSetlist(setlist)
  return normalizeSetlist({
    chapters: base.chapters,
    songs: base.songs.filter((song) => song.id !== songId),
  })
}

export interface ApplySingersOptions {
  /** 仅未分配歌曲 / 所有歌曲 */
  scope: 'unassigned' | 'all'
  singers: readonly string[]
}

export interface ApplySingersResult {
  setlist: Setlist
  updatedCount: number
}

/** 一键填入歌手：把指定歌手覆盖写入目标范围歌曲 */
export function applySingers(setlist: Setlist, options: ApplySingersOptions): ApplySingersResult {
  const base = normalizeSetlist(setlist)
  const singers = normalizeSingers(options.singers)
  if (singers.length === 0) {
    return { setlist: base, updatedCount: 0 }
  }
  let updatedCount = 0
  const songs = base.songs.map((song) => {
    const inScope = options.scope === 'all' || song.chapterId === null
    if (!inScope) {
      return song
    }
    updatedCount += 1
    return { ...song, singers: singers.slice() }
  })
  return {
    setlist: updatedCount > 0 ? normalizeSetlist({ chapters: base.chapters, songs }) : base,
    updatedCount,
  }
}

/** 深拷贝歌单并重新生成章节与歌曲 id（复用歌单 / 复制演出用） */
export function cloneSetlist(setlist: Setlist, newId: IdFactory = defaultIdFactory): Setlist {
  const base = normalizeSetlist(setlist)
  const idMap = new Map<string, string>()
  const chapters = base.chapters.map((chapter) => {
    const id = newId()
    idMap.set(chapter.id, id)
    return { id, title: chapter.title, order: chapter.order }
  })
  const songs = base.songs.map((song) => ({
    id: newId(),
    title: song.title,
    singers: song.singers.slice(),
    chapterId: song.chapterId === null ? null : (idMap.get(song.chapterId) ?? null),
    order: song.order,
  }))
  return normalizeSetlist({ chapters, songs })
}

/** 复用歌单·追加：把来源歌单的章节与歌曲追加到当前歌单（生成新 id，不影响来源） */
export function appendSetlist(
  target: Setlist,
  source: Setlist,
  newId: IdFactory = defaultIdFactory,
): Setlist {
  const base = normalizeSetlist(target)
  const incoming = cloneSetlist(source, newId)
  if (incoming.chapters.length === 0 && incoming.songs.length === 0) {
    return base
  }

  let nextChapterOrder = base.chapters.length
  const chapters = [
    ...base.chapters,
    ...incoming.chapters.map((chapter) => ({ ...chapter, order: nextChapterOrder++ })),
  ]
  const unassignedOffset = listUnassignedSongs(base).length
  const songs = [
    ...base.songs,
    ...incoming.songs.map((song) => ({
      ...song,
      order: song.chapterId === null ? song.order + unassignedOffset : song.order,
    })),
  ]
  return normalizeSetlist({ chapters, songs })
}

export interface SongLibraryEntry {
  title: string
  /** 常见歌手（按出现次数降序） */
  singers: string[]
  /** 该歌名在库里出现的次数（场次 / 歌单条目数） */
  count: number
}

/** 全库歌曲候选：按歌名去重、聚合常见歌手；按出现次数降序、歌名升序 */
export function buildSongLibrary(shows: readonly Show[]): SongLibraryEntry[] {
  interface Bucket {
    title: string
    count: number
    singerCounts: Map<string, number>
    firstIndex: number
  }
  const buckets = new Map<string, Bucket>()
  let index = 0
  for (const show of shows) {
    if (show.deletedAt) {
      continue
    }
    for (const song of show.setlist.songs) {
      const key = song.title.trim()
      if (!key) {
        continue
      }
      let bucket = buckets.get(key)
      if (!bucket) {
        bucket = { title: key, count: 0, singerCounts: new Map(), firstIndex: index }
        buckets.set(key, bucket)
      }
      index += 1
      bucket.count += 1
      for (const singer of normalizeSingers(song.singers)) {
        bucket.singerCounts.set(singer, (bucket.singerCounts.get(singer) ?? 0) + 1)
      }
    }
  }

  return Array.from(buckets.values())
    .map((bucket) => ({
      title: bucket.title,
      count: bucket.count,
      firstIndex: bucket.firstIndex,
      singers: Array.from(bucket.singerCounts.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hans-CN'))
        .map(([name]) => name),
    }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        a.title.localeCompare(b.title, 'zh-Hans-CN') ||
        a.firstIndex - b.firstIndex,
    )
    .map(({ title, singers, count }) => ({ title, singers, count }))
}

/** 可复用歌单的来源演出：排除已删除、排除自身、歌单非空；按最近更新在前 */
export function reusableSetlistSources(shows: readonly Show[], excludeShowId?: string): Show[] {
  return shows
    .filter(
      (show) =>
        !show.deletedAt &&
        show.id !== excludeShowId &&
        (show.setlist.chapters.length > 0 || show.setlist.songs.length > 0),
    )
    .slice()
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))
}
