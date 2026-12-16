import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'

import { makeShow } from '@/domain/__tests__/fixtures'
import SetlistTab from '@/ui/components/SetlistTab.vue'
import { createFakeServices, FakeDictService, servicesPlugin } from '@/test/fake-services'
import type { Setlist, Show } from '@/domain/types'

const mounted: { unmount(): void }[] = []

function bodyButton(text: string): HTMLButtonElement | undefined {
  return Array.from(document.body.querySelectorAll('button')).find((button) =>
    button.textContent?.includes(text),
  )
}

function dialogText(): string {
  return document.body.querySelector('[role="dialog"]')?.textContent ?? ''
}

interface SetupOptions {
  showId?: string | null
  shows?: Show[]
}

function setup(initial: Setlist, options: SetupOptions = {}) {
  const dict = new FakeDictService()
  dict.seed('artist', [
    { id: 'artist-li', label: '李健' },
    { id: 'artist-band', label: '健哥乐队' },
  ])
  const services = createFakeServices({ dict, shows: options.shows })
  const updates: Setlist[] = []
  let applyProps: ((value: Setlist) => void) | null = null
  const wrapper = mount(SetlistTab, {
    props: {
      modelValue: initial,
      showId: options.showId ?? null,
      'onUpdate:modelValue': (value: Setlist) => {
        updates.push(value)
        applyProps?.(value)
      },
    },
    global: { plugins: [servicesPlugin(services)] },
  })
  applyProps = (value) => {
    void wrapper.setProps({ modelValue: value })
  }
  mounted.push(wrapper)
  return { wrapper, updates }
}

function lastEmitted(updates: Setlist[]): Setlist {
  const last = updates.at(-1)
  if (!last) {
    throw new Error('未触发 update:modelValue')
  }
  return last
}

async function openActionSheet(wrapper: ReturnType<typeof setup>['wrapper'], text: string) {
  const button = wrapper.findAll('button').find((item) => item.text() === text)
  if (!button) {
    throw new Error(`未找到按钮：${text}`)
  }
  await button.trigger('click')
  await flushPromises()
}

async function clickLabel(wrapper: ReturnType<typeof setup>['wrapper'], label: string) {
  await wrapper.get(`button[aria-label="${label}"]`).trigger('click')
  await flushPromises()
}

function setInput(input: HTMLInputElement | HTMLTextAreaElement | null, value: string): void {
  if (!input) {
    throw new Error('未找到输入框')
  }
  input.value = value
  input.dispatchEvent(new Event('input'))
}

afterEach(() => {
  for (const wrapper of mounted.splice(0)) {
    wrapper.unmount()
  }
  document.body.innerHTML = ''
})

describe('SetlistTab', () => {
  it('空歌单展示空态；批量添加歌曲按分隔符拆分并加入未分配区', async () => {
    const { wrapper, updates } = setup({ chapters: [], songs: [] })
    expect(wrapper.text()).toContain('歌单还是空的')

    await openActionSheet(wrapper, '添加歌曲')
    expect(dialogText()).toContain('添加歌曲')
    setInput(document.body.querySelector('textarea'), '风吹麦浪，传奇、万物安生时/贝加尔湖畔\n故乡')
    await flushPromises()
    expect(bodyButton('添加 5 首')).toBeDefined()
    bodyButton('添加 5 首')?.click()
    await flushPromises()

    const next = lastEmitted(updates)
    expect(next.songs.map((song) => song.title)).toEqual([
      '风吹麦浪',
      '传奇',
      '万物安生时',
      '贝加尔湖畔',
      '故乡',
    ])
    expect(next.songs.every((song) => song.chapterId === null)).toBe(true)
    expect(next.songs.map((song) => song.order)).toEqual([0, 1, 2, 3, 4])
    expect(next.songs.every((song) => song.id.length > 0)).toBe(true)
    expect(wrapper.text()).toContain('未分配歌曲（5 首）')
    expect(wrapper.text()).not.toContain('歌单还是空的')
  })

  it('添加歌曲弹层拦截空输入', async () => {
    const { wrapper, updates } = setup({ chapters: [], songs: [] })
    await openActionSheet(wrapper, '添加歌曲')
    bodyButton('添加')?.click()
    await flushPromises()
    expect(dialogText()).toContain('请至少输入一首歌曲名称')
    expect(updates).toHaveLength(0)
  })

  it('章节：添加（默认“第 N 章”）、重命名、上下移动；删除章节时歌曲回到未分配区', async () => {
    const initial: Setlist = {
      chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
      songs: [
        { id: 's1', title: '贝加尔湖畔', singers: ['李健'], chapterId: 'ch1', order: 0 },
        { id: 's2', title: '未分配的歌', singers: [], chapterId: null, order: 0 },
      ],
    }
    const { wrapper, updates } = setup(initial)
    expect(wrapper.text()).toContain('第一章')
    expect(wrapper.text()).toContain('（共 1 首）')
    expect(wrapper.get('button[aria-label="上移章节 第一章"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('button[aria-label="下移章节 第一章"]').attributes('disabled')).toBeDefined()

    // 添加章节：输入框预填“第二章”，直接提交
    await openActionSheet(wrapper, '添加章节')
    const chapterInput = document.body.querySelector<HTMLInputElement>('input[type="text"]')
    expect(chapterInput?.value).toBe('第二章')
    bodyButton('添加章节')?.click()
    await flushPromises()
    expect(lastEmitted(updates).chapters.map((chapter) => chapter.title)).toEqual([
      '第一章',
      '第二章',
    ])

    // 重命名
    await clickLabel(wrapper, '重命名章节 第二章')
    setInput(document.body.querySelector<HTMLInputElement>('input[type="text"]'), '安可')
    await flushPromises()
    bodyButton('保存名称')?.click()
    await flushPromises()
    expect(lastEmitted(updates).chapters.map((chapter) => chapter.title)).toEqual([
      '第一章',
      '安可',
    ])

    // 下移 / 上移
    await clickLabel(wrapper, '下移章节 第一章')
    expect(lastEmitted(updates).chapters.map((chapter) => chapter.title)).toEqual([
      '安可',
      '第一章',
    ])
    await clickLabel(wrapper, '上移章节 第一章')
    expect(lastEmitted(updates).chapters.map((chapter) => chapter.title)).toEqual([
      '第一章',
      '安可',
    ])

    // 删除带歌曲的章节：歌曲回到未分配区末尾
    await clickLabel(wrapper, '删除章节 第一章')
    const alert = document.body.querySelector('[role="alertdialog"]')
    expect(alert?.textContent).toContain('其中的 1 首歌曲会回到未分配区末尾')
    bodyButton('删除')?.click()
    await flushPromises()
    const afterDelete = lastEmitted(updates)
    expect(afterDelete.chapters.map((chapter) => chapter.title)).toEqual(['安可'])
    expect(afterDelete.songs.map((song) => `${song.id}:${song.chapterId}:${song.order}`)).toEqual([
      's2:null:0',
      's1:null:1',
    ])
  })

  it('折叠章节；编辑歌曲歌名与歌手；删除歌曲', async () => {
    const initial: Setlist = {
      chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
      songs: [
        { id: 's1', title: '贝加尔湖畔', singers: [], chapterId: 'ch1', order: 0 },
        { id: 's2', title: '传奇', singers: [], chapterId: null, order: 0 },
      ],
    }
    const { wrapper, updates } = setup(initial)
    const header = wrapper.get('button[aria-controls="setlist-chapter-songs-ch1"]')
    expect(header.attributes('aria-expanded')).toBe('true')
    await header.trigger('click')
    expect(header.attributes('aria-expanded')).toBe('false')
    expect(wrapper.get('#setlist-chapter-songs-ch1').attributes('style')).toContain('display: none')

    // 编辑未分配歌曲
    await clickLabel(wrapper, '编辑歌曲 传奇')
    const inputs = Array.from(
      document.body.querySelectorAll<HTMLInputElement>('input[type="text"]'),
    )
    expect(inputs.map((input) => input.value)).toEqual(['传奇', ''])
    setInput(inputs[0] ?? null, '传奇 (Live)')
    setInput(inputs[1] ?? null, '李健、王菲')
    await flushPromises()
    bodyButton('保存')?.click()
    await flushPromises()
    const edited = lastEmitted(updates).songs.find((song) => song.id === 's2')
    expect(edited).toMatchObject({ title: '传奇 (Live)', singers: ['李健', '王菲'] })

    // 删除歌曲
    await clickLabel(wrapper, '删除歌曲 贝加尔湖畔')
    expect(lastEmitted(updates).songs.map((song) => song.id)).toEqual(['s2'])
  })

  it('未分配歌曲分配弹层默认全选未分配歌曲，可取消勾选后分配到章节', async () => {
    const initial: Setlist = {
      chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
      songs: [
        { id: 's1', title: '贝加尔湖畔', singers: [], chapterId: 'ch1', order: 0 },
        { id: 's2', title: '传奇', singers: [], chapterId: null, order: 0 },
        { id: 's3', title: '风吹麦浪', singers: [], chapterId: null, order: 1 },
      ],
    }
    const { wrapper, updates } = setup(initial)
    const assignButton = wrapper.findAll('button').find((button) => button.text() === '分配')
    await assignButton?.trigger('click')
    await flushPromises()
    expect(dialogText()).toContain('选择歌曲（已选 2 / 共 3 首）')

    const checkbox = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button[role="checkbox"]'),
    ).find((button) => button.textContent?.includes('传奇'))
    checkbox?.click()
    await flushPromises()
    expect(dialogText()).toContain('选择歌曲（已选 1 / 共 3 首）')

    bodyButton('确认分配')?.click()
    await flushPromises()
    const assigned = lastEmitted(updates)
    expect(
      assigned.songs
        .filter((song) => song.chapterId === 'ch1')
        .sort((a, b) => a.order - b.order)
        .map((song) => song.title),
    ).toEqual(['贝加尔湖畔', '风吹麦浪'])
    expect(assigned.songs.find((song) => song.id === 's2')).toMatchObject({
      chapterId: null,
      order: 0,
    })

    // 再把剩余未分配歌曲分配到章节
    const nextAssign = wrapper.findAll('button').find((button) => button.text() === '分配')
    await nextAssign?.trigger('click')
    await flushPromises()
    bodyButton('确认分配')?.click()
    await flushPromises()
    const assignedAll = lastEmitted(updates)
    expect(assignedAll.songs.every((song) => song.chapterId === 'ch1')).toBe(true)
    expect(assignedAll.songs.find((song) => song.id === 's2')?.order).toBe(2)
    expect(wrapper.text()).not.toContain('未分配歌曲（')
  })

  it('清空未分配仅移除未分配区歌曲', async () => {
    const initial: Setlist = {
      chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
      songs: [
        { id: 's1', title: '贝加尔湖畔', singers: [], chapterId: 'ch1', order: 0 },
        { id: 's2', title: '传奇', singers: [], chapterId: null, order: 0 },
        { id: 's3', title: '风吹麦浪', singers: [], chapterId: null, order: 1 },
      ],
    }
    const { wrapper, updates } = setup(initial)
    const clearButton = wrapper.findAll('button').find((button) => button.text() === '清空')
    await clearButton?.trigger('click')
    await flushPromises()
    const alert = document.body.querySelector('[role="alertdialog"]')
    expect(alert?.textContent).toContain('将移除未分配区的 2 首歌曲')

    const confirm = Array.from(document.body.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '清空',
    )
    confirm?.click()
    await flushPromises()
    expect(lastEmitted(updates).songs.map((song) => song.id)).toEqual(['s1'])
  })

  it('一键填入歌手：范围选择 + 选艺人，仅覆盖目标范围歌曲的歌手', async () => {
    const initial: Setlist = {
      chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
      songs: [
        { id: 's1', title: '贝加尔湖畔', singers: ['旧歌手'], chapterId: 'ch1', order: 0 },
        { id: 's2', title: '传奇', singers: [], chapterId: null, order: 0 },
        { id: 's3', title: '风吹麦浪', singers: [], chapterId: null, order: 1 },
      ],
    }
    const { wrapper, updates } = setup(initial)
    await openActionSheet(wrapper, '一键填入歌手')
    expect(dialogText()).toContain('仅未分配歌曲（2 首）')
    expect(dialogText()).toContain('所有歌曲（3 首）')

    bodyButton('仅未分配歌曲')?.click()
    await flushPromises()

    const picker = document.body.querySelector<HTMLButtonElement>('button[aria-label="选择歌手"]')
    expect(picker).not.toBeNull()
    picker?.click()
    await flushPromises()
    bodyButton('李健')?.click()
    await flushPromises()
    bodyButton('完成')?.click()
    await flushPromises()

    bodyButton('确认填入')?.click()
    await flushPromises()
    const next = lastEmitted(updates)
    expect(next.songs.find((song) => song.id === 's1')?.singers).toEqual(['旧歌手'])
    expect(next.songs.find((song) => song.id === 's2')?.singers).toEqual(['李健'])
    expect(next.songs.find((song) => song.id === 's3')?.singers).toEqual(['李健'])
  })

  const sourceShow = makeShow({
    id: 'src',
    title: '来源演出',
    updatedAt: '2026-02-01T00:00:00.000Z',
    setlist: {
      chapters: [{ id: 'src-ch', title: '巡演章', order: 0 }],
      songs: [
        { id: 'src-s1', title: '传奇', singers: ['李健'], chapterId: 'src-ch', order: 0 },
        { id: 'src-s2', title: '风吹麦浪', singers: [], chapterId: null, order: 1 },
      ],
    },
  })
  const currentShow = makeShow({
    id: 'cur',
    title: '当前演出',
    setlist: {
      chapters: [{ id: 'cur-ch', title: '第一章', order: 0 }],
      songs: [{ id: 'cur-s1', title: '开场曲', singers: [], chapterId: null, order: 0 }],
    },
  })
  const deletedShow = makeShow({
    id: 'del',
    title: '已删除演出',
    deletedAt: '2026-01-02T00:00:00.000Z',
    setlist: {
      chapters: [],
      songs: [{ id: 'del-s1', title: '不该出现', singers: [], chapterId: null, order: 0 }],
    },
  })
  const emptyShow = makeShow({ id: 'empty', title: '空歌单演出' })
  const candidateShows = [currentShow, sourceShow, deletedShow, emptyShow]

  it('复用歌单：排除自身/已删除/空歌单，支持追加与覆盖并深拷贝', async () => {
    const initial: Setlist = {
      chapters: [{ id: 'cur-ch', title: '第一章', order: 0 }],
      songs: [{ id: 'cur-s1', title: '开场曲', singers: [], chapterId: null, order: 0 }],
    }
    const { wrapper, updates } = setup(initial, { showId: 'cur', shows: candidateShows })
    await openActionSheet(wrapper, '复用歌单')
    expect(dialogText()).toContain('来源演出')
    expect(dialogText()).not.toContain('当前演出')
    expect(dialogText()).not.toContain('已删除演出')
    expect(dialogText()).not.toContain('空歌单演出')

    // 追加
    bodyButton('来源演出')?.click()
    await flushPromises()
    bodyButton('确认复用')?.click()
    await flushPromises()
    const appended = lastEmitted(updates)
    expect(appended.chapters.map((chapter) => chapter.title)).toEqual(['第一章', '巡演章'])
    expect(appended.chapters[1]?.id).not.toBe('src-ch')
    expect(appended.songs.map((song) => song.title)).toEqual(['开场曲', '风吹麦浪', '传奇'])
    expect(appended.songs.find((song) => song.title === '传奇')?.chapterId).toBe(
      appended.chapters[1]?.id,
    )
    expect(sourceShow.setlist.chapters[0]?.id).toBe('src-ch')

    // 覆盖
    await openActionSheet(wrapper, '复用歌单')
    bodyButton('来源演出')?.click()
    await flushPromises()
    bodyButton('覆盖当前歌单')?.click()
    await flushPromises()
    bodyButton('确认复用')?.click()
    await flushPromises()
    const replaced = lastEmitted(updates)
    expect(replaced.chapters.map((chapter) => chapter.title)).toEqual(['巡演章'])
    expect(replaced.chapters[0]?.id).not.toBe('src-ch')
    expect(replaced.songs.map((song) => song.title)).toEqual(['风吹麦浪', '传奇'])
    expect(replaced.songs.some((song) => song.title === '开场曲')).toBe(false)
    expect(replaced.songs.find((song) => song.title === '传奇')?.chapterId).toBe(
      replaced.chapters[0]?.id,
    )
  })

  it('复用歌曲：按歌名聚合全库歌曲（忽略已删除），多选追加到未分配区', async () => {
    const { wrapper, updates } = setup({ chapters: [], songs: [] }, { shows: candidateShows })
    await openActionSheet(wrapper, '复用歌曲')
    expect(dialogText()).toContain('传奇')
    expect(dialogText()).toContain('风吹麦浪')
    expect(dialogText()).not.toContain('不该出现')

    const checkbox = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button[role="checkbox"]'),
    ).find((button) => button.textContent?.includes('传奇'))
    checkbox?.click()
    await flushPromises()
    bodyButton('追加 1 首')?.click()
    await flushPromises()

    const next = lastEmitted(updates)
    expect(next.songs.map((song) => song.title)).toEqual(['传奇'])
    expect(next.songs[0]).toMatchObject({ singers: ['李健'], chapterId: null, order: 0 })
  })
})
