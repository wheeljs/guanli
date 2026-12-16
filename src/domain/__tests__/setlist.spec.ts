import { describe, expect, it } from 'vitest'

import {
  addChapter,
  addSongs,
  addSongsFromText,
  appendSetlist,
  applySingers,
  assignSongsToChapter,
  buildSongLibrary,
  clearUnassigned,
  cloneSetlist,
  emptySetlist,
  listChapterSongs,
  listChapters,
  listUnassignedSongs,
  moveChapter,
  nextChapterTitle,
  normalizeSetlist,
  parseSongTitles,
  removeChapter,
  removeSong,
  renameChapter,
  reusableSetlistSources,
  updateSong,
} from '../setlist'
import { makeShow, seqIds } from './fixtures'
import type { Setlist } from '../types'

function sampleSetlist(): Setlist {
  return {
    chapters: [
      { id: 'ch1', title: '第一章', order: 0 },
      { id: 'ch2', title: '第二章', order: 1 },
    ],
    songs: [
      { id: 'u1', title: '未分配一', singers: [], chapterId: null, order: 0 },
      { id: 'u2', title: '未分配二', singers: [], chapterId: null, order: 1 },
      { id: 'c1', title: '章一一', singers: ['甲'], chapterId: 'ch1', order: 0 },
      { id: 'c2', title: '章一二', singers: ['甲'], chapterId: 'ch1', order: 1 },
      { id: 'd1', title: '章二一', singers: [], chapterId: 'ch2', order: 0 },
    ],
  }
}

describe('parseSongTitles', () => {
  it('按逗号、中文逗号、顿号、斜杠、换行拆分并去空白', () => {
    expect(parseSongTitles('晴天, 七里香，稻香、夜曲/告白气球\n简单爱')).toEqual([
      '晴天',
      '七里香',
      '稻香',
      '夜曲',
      '告白气球',
      '简单爱',
    ])
    expect(parseSongTitles('  A /  / B 、 、')).toEqual(['A', 'B'])
    expect(parseSongTitles('')).toEqual([])
    expect(parseSongTitles('  ，、 ')).toEqual([])
  })
})

describe('nextChapterTitle / 章节', () => {
  it('默认章节名按中文数字递增', () => {
    expect(nextChapterTitle(0)).toBe('第一章')
    expect(nextChapterTitle(1)).toBe('第二章')
    expect(nextChapterTitle(9)).toBe('第十章')
    expect(nextChapterTitle(10)).toBe('第十一章')
    expect(nextChapterTitle(11)).toBe('第十二章')
    expect(nextChapterTitle(19)).toBe('第二十章')
    expect(nextChapterTitle(20)).toBe('第二十一章')
    expect(nextChapterTitle(99)).toBe('第一百章')
  })

  it('添加章节：默认名与自定义名', () => {
    const ids = seqIds('c')
    const first = addChapter(emptySetlist(), '   ', ids)
    expect(first.chapter).toEqual({ id: 'c-1', title: '第一章', order: 0 })
    const second = addChapter(first.setlist, null, ids)
    expect(second.chapter.title).toBe('第二章')
    expect(second.setlist.chapters.map((c) => c.order)).toEqual([0, 1])
    const third = addChapter(second.setlist, ' 安可 ', ids)
    expect(third.chapter.title).toBe('安可')
    expect(listChapters(third.setlist)).toHaveLength(3)
  })

  it('重命名章节：去空白，空名忽略，不存在的忽略', () => {
    const renamed = renameChapter(sampleSetlist(), 'ch1', '  开篇 ')
    expect(renamed.chapters.find((c) => c.id === 'ch1')?.title).toBe('开篇')
    expect(renameChapter(sampleSetlist(), 'ch1', '   ').chapters).toEqual(sampleSetlist().chapters)
    expect(renameChapter(sampleSetlist(), 'nope', 'X').chapters).toEqual(sampleSetlist().chapters)
  })

  it('章节上移下移与边界', () => {
    const moved = moveChapter(sampleSetlist(), 'ch2', 'up')
    expect(moved.chapters.map((c) => [c.id, c.order])).toEqual([
      ['ch2', 0],
      ['ch1', 1],
    ])
    expect(moveChapter(sampleSetlist(), 'ch1', 'up').chapters).toEqual(sampleSetlist().chapters)
    expect(moveChapter(sampleSetlist(), 'ch2', 'down').chapters).toEqual(sampleSetlist().chapters)
    expect(moveChapter(moved, 'ch1', 'up').chapters.map((c) => c.id)).toEqual(['ch1', 'ch2'])
  })

  it('删除章节：章内歌曲回到未分配区末尾并保持相对顺序', () => {
    const removed = removeChapter(sampleSetlist(), 'ch1')
    expect(removed.chapters.map((c) => c.id)).toEqual(['ch2'])
    expect(removed.chapters[0]?.order).toBe(0)
    expect(listUnassignedSongs(removed).map((s) => [s.id, s.order])).toEqual([
      ['u1', 0],
      ['u2', 1],
      ['c1', 2],
      ['c2', 3],
    ])
    expect(listChapterSongs(removed, 'ch2').map((s) => s.id)).toEqual(['d1'])
    expect(removeChapter(sampleSetlist(), 'nope').chapters).toHaveLength(2)
  })
})

describe('歌曲与分配', () => {
  it('批量添加歌曲到未分配区，忽略空白、保留空歌手', () => {
    const ids = seqIds('s')
    const first = addSongsFromText(emptySetlist(), 'A, B，C', ids)
    expect(first.added.map((s) => [s.title, s.order, s.chapterId])).toEqual([
      ['A', 0, null],
      ['B', 1, null],
      ['C', 2, null],
    ])
    const second = addSongs(
      first.setlist,
      ['', '  ', { title: 'D', singers: [' 甲 ', '甲', '乙'] }],
      ids,
    )
    expect(second.added).toHaveLength(1)
    expect(second.added[0]?.singers).toEqual(['甲', '乙'])
    expect(second.added[0]?.order).toBe(3)
    expect(listUnassignedSongs(second.setlist).map((s) => s.title)).toEqual(['A', 'B', 'C', 'D'])
  })

  it('把歌曲分配到章节末尾，原分组自动压缩序号', () => {
    const assigned = assignSongsToChapter(sampleSetlist(), 'ch2', ['u1', 'c1'])
    expect(listChapterSongs(assigned, 'ch2').map((s) => [s.id, s.order])).toEqual([
      ['d1', 0],
      ['u1', 1],
      ['c1', 2],
    ])
    expect(listUnassignedSongs(assigned).map((s) => [s.id, s.order])).toEqual([['u2', 0]])
    expect(listChapterSongs(assigned, 'ch1').map((s) => [s.id, s.order])).toEqual([['c2', 0]])
  })

  it('分配调用的边界：章节不存在、空列表、未知歌曲 id', () => {
    expect(assignSongsToChapter(sampleSetlist(), 'nope', ['u1'])).toEqual(
      normalizeSetlist(sampleSetlist()),
    )
    expect(assignSongsToChapter(sampleSetlist(), 'ch1', [])).toEqual(
      normalizeSetlist(sampleSetlist()),
    )
    expect(assignSongsToChapter(sampleSetlist(), 'ch1', ['ghost'])).toEqual(
      normalizeSetlist(sampleSetlist()),
    )
  })

  it('清空未分配区只删除未分配歌曲', () => {
    const cleared = clearUnassigned(sampleSetlist())
    expect(listUnassignedSongs(cleared)).toEqual([])
    expect(cleared.songs.map((s) => s.id).sort()).toEqual(['c1', 'c2', 'd1'])
    expect(listChapterSongs(cleared, 'ch1').map((s) => s.order)).toEqual([0, 1])
  })

  it('修改歌曲：标题去空白、空标题保留原值；歌手去重去空白', () => {
    const updated = updateSong(sampleSetlist(), 'u1', {
      title: '  新歌名 ',
      singers: [' 张三 ', '张三', '', '李四'],
    })
    const song = updated.songs.find((s) => s.id === 'u1')
    expect(song?.title).toBe('新歌名')
    expect(song?.singers).toEqual(['张三', '李四'])
    expect(
      updateSong(updated, 'u1', { title: '   ' }).songs.find((s) => s.id === 'u1')?.title,
    ).toBe('新歌名')
    expect(updateSong(sampleSetlist(), 'ghost', { title: 'X' })).toEqual(
      normalizeSetlist(sampleSetlist()),
    )
  })

  it('删除歌曲并压缩序号', () => {
    const removed = removeSong(sampleSetlist(), 'c1')
    expect(listChapterSongs(removed, 'ch1').map((s) => [s.id, s.order])).toEqual([['c2', 0]])
    expect(listUnassignedSongs(removed).map((s) => [s.id, s.order])).toEqual([
      ['u1', 0],
      ['u2', 1],
    ])
  })

  it('一键填入歌手：按范围覆盖写入', () => {
    const onlyUnassigned = applySingers(sampleSetlist(), {
      scope: 'unassigned',
      singers: [' 李健 ', '李健'],
    })
    expect(onlyUnassigned.updatedCount).toBe(2)
    expect(
      onlyUnassigned.setlist.songs.filter((s) => s.chapterId === null).map((s) => s.singers),
    ).toEqual([['李健'], ['李健']])
    expect(listChapterSongs(onlyUnassigned.setlist, 'ch1')[0]?.singers).toEqual(['甲'])

    const all = applySingers(sampleSetlist(), { scope: 'all', singers: ['乐队A', '成员B'] })
    expect(all.updatedCount).toBe(5)
    expect(all.setlist.songs.every((s) => s.singers.length === 2 && s.singers[0] === '乐队A')).toBe(
      true,
    )

    const empty = applySingers(sampleSetlist(), { scope: 'all', singers: ['  '] })
    expect(empty.updatedCount).toBe(0)
    expect(empty.setlist).toEqual(normalizeSetlist(sampleSetlist()))
  })

  it('指向不存在章节的歌曲在规范化时归为未分配', () => {
    const broken: Setlist = {
      chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
      songs: [{ id: 'x', title: 'X', singers: [], chapterId: 'ghost', order: 0 }],
    }
    const normalized = normalizeSetlist(broken)
    expect(normalized.songs[0]?.chapterId).toBeNull()
    expect(listUnassignedSongs(normalized).map((s) => s.id)).toEqual(['x'])
  })
})

describe('复用歌单 / 歌曲', () => {
  it('cloneSetlist 生成全新 id 并保持章节归属与顺序，来源不变', () => {
    const source = sampleSetlist()
    const ids = seqIds('new')
    const cloned = cloneSetlist(source, ids)
    expect(cloned.chapters).toHaveLength(2)
    expect(cloned.chapters.every((c) => !['ch1', 'ch2'].includes(c.id))).toBe(true)
    expect(cloned.songs).toHaveLength(5)
    expect(cloned.songs.some((s) => ['u1', 'u2', 'c1', 'c2', 'd1'].includes(s.id))).toBe(false)
    // 第 3、4 首（c1、c2）仍归属第一章的新 id
    expect(cloned.songs[2]?.chapterId).toBe(cloned.chapters[0]?.id)
    expect(cloned.songs[3]?.chapterId).toBe(cloned.chapters[0]?.id)
    expect(cloned.songs[4]?.chapterId).toBe(cloned.chapters[1]?.id)
    expect(cloned.songs[0]?.chapterId).toBeNull()
    expect(source.chapters[0]?.id).toBe('ch1')
    expect(listChapterSongs(cloned, cloned.chapters[0]?.id ?? '').map((s) => s.title)).toEqual([
      '章一一',
      '章一二',
    ])
  })

  it('appendSetlist 追加章节与歌曲，未分配歌曲接在原未分配之后', () => {
    const target: Setlist = {
      chapters: [{ id: 't-ch', title: '原章节', order: 0 }],
      songs: [
        { id: 't-u', title: '原未分配', singers: [], chapterId: null, order: 0 },
        { id: 't-c', title: '原章节歌', singers: [], chapterId: 't-ch', order: 0 },
      ],
    }
    const ids = seqIds('ap')
    const merged = appendSetlist(target, sampleSetlist(), ids)
    expect(merged.chapters.map((c) => c.title)).toEqual(['原章节', '第一章', '第二章'])
    expect(merged.chapters.map((c) => c.order)).toEqual([0, 1, 2])
    expect(listUnassignedSongs(merged).map((s) => s.title)).toEqual([
      '原未分配',
      '未分配一',
      '未分配二',
    ])
    expect(listUnassignedSongs(merged).map((s) => s.order)).toEqual([0, 1, 2])
    const newCh1 = merged.chapters[1]
    expect(listChapterSongs(merged, newCh1?.id ?? '').map((s) => s.title)).toEqual([
      '章一一',
      '章一二',
    ])
    // 原 target 未被修改
    expect(target.chapters).toHaveLength(1)
  })

  it('appendSetlist 追加空歌单时保持不变', () => {
    const target = sampleSetlist()
    expect(appendSetlist(target, emptySetlist(), seqIds('x'))).toEqual(normalizeSetlist(target))
  })

  it('buildSongLibrary 按歌名去重、聚合常见歌手、忽略已删除演出', () => {
    const showA = makeShow({
      id: 'a',
      setlist: {
        chapters: [],
        songs: [
          { id: '1', title: '晴天', singers: ['周杰伦'], chapterId: null, order: 0 },
          { id: '2', title: '稻香', singers: ['周杰伦'], chapterId: null, order: 1 },
        ],
      },
    })
    const showB = makeShow({
      id: 'b',
      setlist: {
        chapters: [],
        songs: [
          { id: '3', title: '晴天', singers: ['周杰伦', 'Guest'], chapterId: null, order: 0 },
          { id: '4', title: '夜曲', singers: [], chapterId: null, order: 1 },
        ],
      },
    })
    const showDeleted = makeShow({
      id: 'c',
      deletedAt: '2026-01-01T00:00:00.000Z',
      setlist: {
        chapters: [],
        songs: [{ id: '5', title: '夜曲', singers: [], chapterId: null, order: 0 }],
      },
    })
    const library = buildSongLibrary([showA, showB, showDeleted])
    expect(library.map((entry) => [entry.title, entry.count])).toEqual([
      ['晴天', 2],
      ['稻香', 1],
      ['夜曲', 1],
    ])
    expect(library[0]?.singers).toEqual(['周杰伦', 'Guest'])
  })

  it('reusableSetlistSources 排除自身、已删除与空歌单，按更新时间倒序', () => {
    const withSetlist = (id: string, updatedAt: string) =>
      makeShow({
        id,
        updatedAt,
        setlist: {
          chapters: [],
          songs: [{ id: `${id}-s`, title: '歌', singers: [], chapterId: null, order: 0 }],
        },
      })
    const shows = [
      withSetlist('old', '2026-01-01T00:00:00.000Z'),
      withSetlist('new', '2026-06-01T00:00:00.000Z'),
      withSetlist('self', '2026-12-01T00:00:00.000Z'),
      makeShow({ id: 'empty' }),
      makeShow({
        id: 'deleted',
        ...{ deletedAt: '2026-01-01T00:00:00.000Z' },
        setlist: withSetlist('x', '').setlist,
      }),
    ]
    expect(reusableSetlistSources(shows, 'self').map((s) => s.id)).toEqual(['new', 'old'])
  })
})
