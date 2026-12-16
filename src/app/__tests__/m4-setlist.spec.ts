import Dexie from 'dexie'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { createLocalDataLayer, type LocalDataLayer } from '@/data/local'
import { servicesPlugin } from '@/test/fake-services'
import ShowEditorPage from '@/ui/pages/ShowEditorPage.vue'

let seq = 0
const layers: LocalDataLayer[] = []

async function createLayer(): Promise<LocalDataLayer> {
  seq += 1
  const layer = await createLocalDataLayer({ dbName: `test-m4-setlist-${Date.now()}-${seq}` })
  layers.push(layer)
  return layer
}

afterEach(async () => {
  document.body.innerHTML = ''
  for (const layer of layers.splice(0)) {
    const name = layer.db.name
    layer.close()
    await Dexie.delete(name).catch(() => undefined)
  }
})

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

function createTestRouter() {
  const stub = { template: '<div />' }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: stub },
      { path: '/shows/new', component: stub },
      { path: '/shows/:id', component: stub },
      { path: '/shows/:id/edit', component: stub },
      { path: '/trash', component: stub },
      { path: '/settings/fields', component: stub },
      { path: '/:pathMatch(.*)*', component: stub },
    ],
  })
}

async function seedShow(layer: LocalDataLayer) {
  const [city] = await layer.dict.ensure('city', ['上海'])
  const [venue] = await layer.dict.ensure('venue', ['梅赛德斯-奔驰文化中心'])
  const types = await layer.dict.list('showType', { includeHidden: true })
  const statuses = await layer.dict.list('showStatus', { includeHidden: true })
  const type = types.find((item) => item.label === '演唱会') ?? types[0]
  const status = statuses.find((item) => item.builtinCode === 'status.normal')
  if (!city || !venue || !type || !status) {
    throw new Error('基础枚举未就绪')
  }
  return layer.shows.create({
    title: '李健「万物安生时」',
    cityId: city.id,
    venueId: venue.id,
    typeId: type.id,
    statusId: status.id,
    startAt: '2026-12-20T19:30',
    setlist: {
      chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
      songs: [
        { id: 's1', title: '贝加尔湖畔', singers: ['李健'], chapterId: 'ch1', order: 0 },
        { id: 's2', title: '未分配的歌', singers: [], chapterId: null, order: 0 },
      ],
    },
  })
}

describe('M4 歌单编辑页签集成（真实本地数据层）', () => {
  it('编辑页可切换到演出歌单页签，添加歌曲后随表单保存', async () => {
    const layer = await createLayer()
    const show = await seedShow(layer)
    const router = createTestRouter()
    await router.push(`/shows/${show.id}/edit`)
    await router.isReady()

    const wrapper = mount(ShowEditorPage, {
      global: { plugins: [router, servicesPlugin(layer)] },
    })
    await settle()

    // 默认在演出信息页签
    expect(wrapper.get('#editor-tab-info').attributes('aria-selected')).toBe('true')
    expect(wrapper.get('#editor-panel-setlist').attributes('style')).toContain('display: none')

    await wrapper.get('#editor-tab-setlist').trigger('click')
    expect(wrapper.get('#editor-tab-setlist').attributes('aria-selected')).toBe('true')
    expect(wrapper.text()).toContain('未分配歌曲（1 首）')
    expect(wrapper.text()).toContain('贝加尔湖畔')

    // 添加歌曲
    const addButton = wrapper.findAll('button').find((button) => button.text() === '添加歌曲')
    await addButton?.trigger('click')
    await flushPromises()
    const textarea = document.body.querySelector('textarea')
    expect(textarea).not.toBeNull()
    if (textarea) {
      textarea.value = '新歌'
      textarea.dispatchEvent(new Event('input'))
    }
    await flushPromises()
    const confirm = Array.from(document.body.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('添加 1 首'),
    )
    confirm?.click()
    await flushPromises()
    expect(wrapper.text()).toContain('新歌')

    // 保存后写回演出并跳转详情
    await wrapper.get('form').trigger('submit')
    await settle()
    await settle()

    const saved = await layer.shows.get(show.id)
    expect(saved?.setlist.songs.map((song) => song.title)).toEqual([
      '未分配的歌',
      '新歌',
      '贝加尔湖畔',
    ])
    expect(saved?.setlist.chapters.map((chapter) => chapter.title)).toEqual(['第一章'])
    expect(router.currentRoute.value.path).toBe(`/shows/${show.id}`)
    wrapper.unmount()
  })

  it('在歌单页签提交缺少必填项的演出时自动切回演出信息页签提示', async () => {
    const layer = await createLayer()
    const router = createTestRouter()
    await router.push('/shows/new')
    await router.isReady()

    const wrapper = mount(ShowEditorPage, {
      global: { plugins: [router, servicesPlugin(layer)] },
    })
    await settle()

    await wrapper.get('#editor-tab-setlist').trigger('click')
    expect(wrapper.get('#editor-tab-setlist').attributes('aria-selected')).toBe('true')

    await wrapper.get('form').trigger('submit')
    await settle()

    expect(wrapper.get('#editor-tab-info').attributes('aria-selected')).toBe('true')
    expect(wrapper.text()).toContain('请填写演出名称')
    expect(await layer.shows.listAll()).toHaveLength(0)
    wrapper.unmount()
  })
})
