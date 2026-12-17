import Dexie from 'dexie'
import { flushPromises, mount } from '@vue/test-utils'
import { h } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RouterView, createMemoryHistory, createRouter } from 'vue-router'

import { createLocalDataLayer, type LocalDataLayer } from '@/data/local'
import { servicesPlugin } from '@/test/fake-services'
import ShowDetailPage from '@/ui/pages/ShowDetailPage.vue'
import ShowEditorPage from '@/ui/pages/ShowEditorPage.vue'

let seq = 0
const layers: LocalDataLayer[] = []

async function createLayer(): Promise<LocalDataLayer> {
  seq += 1
  const layer = await createLocalDataLayer({ dbName: `test-m3-pages-${Date.now()}-${seq}` })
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

async function seedShow(layer: LocalDataLayer, title = '李健「万物安生时」') {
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
    title,
    cityId: city.id,
    venueId: venue.id,
    typeId: type.id,
    statusId: status.id,
    startAt: '2026-12-20T19:30',
    durationMin: 150,
    price: { amountMinor: 68000, currency: 'CNY' },
    setlist: {
      chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
      songs: [
        { id: 's1', title: '贝加尔湖畔', singers: ['李健'], chapterId: 'ch1', order: 0 },
        { id: 's2', title: '未分配的歌', singers: [], chapterId: null, order: 0 },
      ],
    },
  })
}

describe('M3 页面集成（真实本地数据层）', () => {
  it('详情页渲染演出信息与歌单，并支持标题就地编辑', async () => {
    const layer = await createLayer()
    const show = await seedShow(layer)
    const router = createTestRouter()
    await router.push(`/shows/${show.id}`)
    await router.isReady()

    const wrapper = mount(ShowDetailPage, {
      global: { plugins: [router, servicesPlugin(layer)] },
    })
    await settle()

    expect(wrapper.get('h1').text()).toBe('李健「万物安生时」')
    expect(wrapper.text()).toContain('梅赛德斯-奔驰文化中心')
    expect(wrapper.text()).toContain('¥680.00 CNY')
    expect(wrapper.text()).not.toContain('背景色')
    // 结束时间由时长自动派生
    expect(wrapper.text()).toContain('2026-12-20 22:00')
    expect(wrapper.text()).not.toContain('自动计算')

    // 切换到演出歌单页签
    await wrapper.get('#tab-setlist').trigger('click')
    expect(wrapper.text()).toContain('第一章')
    expect(wrapper.text()).toContain('贝加尔湖畔')
    expect(wrapper.text()).toContain('未分配')

    // 标题就地编辑
    await wrapper.get('button[aria-label="编辑演出名称"]').trigger('click')
    const titleInput = wrapper.get('input[aria-label="演出名称"]')
    await titleInput.setValue('李健「万物安生时」上海站')
    const done = wrapper.findAll('button').find((button) => button.text() === '完成')
    expect(done).toBeDefined()
    await done?.trigger('click')
    await settle()

    expect((await layer.shows.get(show.id))?.title).toBe('李健「万物安生时」上海站')
    expect(wrapper.get('h1').text()).toBe('李健「万物安生时」上海站')
    wrapper.unmount()
  })

  it('编辑页载入已有演出并可保存修改', async () => {
    const layer = await createLayer()
    const show = await seedShow(layer)
    const router = createTestRouter()
    await router.push(`/shows/${show.id}/edit`)
    await router.isReady()

    const wrapper = mount(ShowEditorPage, {
      global: { plugins: [router, servicesPlugin(layer)] },
    })
    await settle()

    const titleInput = wrapper.get('input#input-title')
    expect((titleInput.element as HTMLInputElement).value).toBe('李健「万物安生时」')
    expect(wrapper.find('input[type="date"]').exists()).toBe(true)

    // 结束时间由演出时间 + 时长直接填入输入框
    const endDate = wrapper.get('#input-endAt-date')
    const endTime = wrapper.findAll('input[type="time"]').at(-1)
    expect((endDate.element as HTMLInputElement).value).toBe('2026-12-20')
    expect((endTime?.element as HTMLInputElement | undefined)?.value).toBe('22:00')
    await wrapper.get('#input-durationMin').setValue('120')
    expect((endTime?.element as HTMLInputElement | undefined)?.value).toBe('21:30')

    await titleInput.setValue('改名后的演出')
    await wrapper.get('form').trigger('submit')
    await settle()
    await settle()

    expect((await layer.shows.get(show.id))?.title).toBe('改名后的演出')
    expect(router.currentRoute.value.path).toBe(`/shows/${show.id}`)
    wrapper.unmount()
  })

  it('编辑页有未保存修改时用原生确认框拦截离开，并触发 beforeunload', async () => {
    const layer = await createLayer()
    const show = await seedShow(layer)
    const stub = { template: '<div />' }
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: stub },
        { path: '/shows/:id', component: stub },
        { path: '/shows/:id/edit', component: ShowEditorPage },
      ],
    })
    await router.push(`/shows/${show.id}/edit`)
    await router.isReady()

    const wrapper = mount(
      { render: () => h(RouterView) },
      { global: { plugins: [router, servicesPlugin(layer)] } },
    )
    await settle()

    // 未修改时离开不提示
    await router.push(`/shows/${show.id}`)
    expect(router.currentRoute.value.path).toBe(`/shows/${show.id}`)
    await router.push(`/shows/${show.id}/edit`)
    await settle()

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await wrapper.get('input#input-title').setValue('未保存的修改')

    // 取消离开：留在编辑页
    await router.push(`/shows/${show.id}`)
    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(confirmSpy).toHaveBeenLastCalledWith('当前修改还未保存，确定要退出吗？')
    expect(router.currentRoute.value.path).toBe(`/shows/${show.id}/edit`)

    // 刷新/关闭页面：beforeunload 被阻止
    const beforeUnload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(beforeUnload)
    expect(beforeUnload.defaultPrevented).toBe(true)

    // 确认离开：成功跳转
    confirmSpy.mockReturnValue(true)
    await router.push(`/shows/${show.id}`)
    expect(confirmSpy).toHaveBeenCalledTimes(2)
    expect(router.currentRoute.value.path).toBe(`/shows/${show.id}`)
    confirmSpy.mockRestore()
    wrapper.unmount()
  })

  it('新建页展示全部默认字段，并拦截必填校验', async () => {
    const layer = await createLayer()
    const router = createTestRouter()
    await router.push('/shows/new')
    await router.isReady()

    const wrapper = mount(ShowEditorPage, {
      global: { plugins: [router, servicesPlugin(layer)] },
    })
    await settle()

    expect(wrapper.text()).toContain('演出名称')
    expect(wrapper.get('#input-title').attributes('placeholder')).toBe('请输入演出名称')
    expect(wrapper.text()).toContain('演出场馆')
    expect(wrapper.text()).toContain('同步到系统日历')
    expect(wrapper.text()).toContain('自定义纪念场次')
    expect(wrapper.text()).toContain('场馆座位图')
    expect(wrapper.text()).not.toContain('长边压缩至')
    expect(wrapper.text()).not.toContain('系统原生控件')
    expect(wrapper.text()).not.toContain('不写回结束时间')
    expect(wrapper.text()).not.toContain('建议渠道')

    await wrapper.get('form').trigger('submit')
    await settle()
    expect(wrapper.text()).toContain('请填写演出名称')
    expect(await layer.shows.listAll()).toHaveLength(0)
    expect(router.currentRoute.value.path).toBe('/shows/new')
    wrapper.unmount()
  })

  it('详情页在同一路由切换演出 id 时重新加载并更新标题', async () => {
    const layer = await createLayer()
    const first = await seedShow(layer, '第一场演出')
    const second = await seedShow(layer, '第二场演出')
    const router = createTestRouter()
    await router.push(`/shows/${first.id}`)
    await router.isReady()

    const wrapper = mount(ShowDetailPage, {
      global: { plugins: [router, servicesPlugin(layer)] },
    })
    await settle()
    expect(wrapper.get('h1').text()).toBe('第一场演出')
    expect(document.title).toBe('第一场演出 · 观历')

    await router.push(`/shows/${second.id}`)
    await settle()
    expect(wrapper.get('h1').text()).toBe('第二场演出')
    expect(document.title).toBe('第二场演出 · 观历')
    wrapper.unmount()
  })
})
