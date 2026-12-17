import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, afterEach } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import ShowListPage from '@/ui/pages/ShowListPage.vue'
import { useToasts } from '@/ui/composables/use-toast'
import { createFakeServices, makeCard, servicesPlugin } from '@/test/fake-services'

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/shows/new', component: { template: '<div />' } },
      { path: '/shows/:id', component: { template: '<div />' } },
      { path: '/trash', component: { template: '<div />' } },
      { path: '/settings', component: { template: '<div />' } },
      { path: '/:pathMatch(.*)*', component: { template: '<div />' } },
    ],
  })
}

async function mountListPage(services: ReturnType<typeof createFakeServices>) {
  const router = createTestRouter()
  await router.push('/')
  await router.isReady()
  return mount(ShowListPage, {
    global: { plugins: [router, servicesPlugin(services)] },
  })
}

async function chooseView(
  wrapper: Awaited<ReturnType<typeof mountListPage>>,
  label: string,
): Promise<void> {
  await wrapper.get('button[aria-label^="切换视图"]').trigger('click')
  await flushPromises()
  await wrapper
    .get(`[role="group"][aria-label="切换视图"] button[aria-label="${label}"]`)
    .trigger('click')
  await flushPromises()
}

afterEach(() => {
  document.body.innerHTML = ''
  localStorage.clear()
})

describe('ShowListPage', () => {
  it('渲染标题、快捷状态条与新建入口', async () => {
    const services = createFakeServices()
    const wrapper = await mountListPage(services)
    await flushPromises()

    expect(wrapper.get('h1').text()).toContain('观历')

    const chips = wrapper.findAll('nav button')
    expect(chips.map((chip) => chip.text())).toEqual([
      '全部',
      '已开演',
      '待开演',
      '未开售',
      '收藏夹',
    ])
    expect(chips[0]?.attributes('aria-pressed')).toBe('true')
    expect(chips[1]?.attributes('aria-pressed')).toBe('false')

    const fab = wrapper.get('button[aria-label="新建演出"]')
    expect(fab.attributes('type')).toBe('button')
  })

  it('按阶段分组渲染卡片，并支持快捷状态条切换', async () => {
    const services = createFakeServices({
      cards: [
        makeCard({ id: 'past-1', title: '去年那场', stage: 'past', daysSinceStart: 30 }),
        makeCard({ id: 'up-1', title: '下一场', stage: 'upcoming' }),
        makeCard({ id: 'pending-1', title: '还没开售', stage: 'pending' }),
      ],
    })
    const wrapper = await mountListPage(services)
    await flushPromises()

    const headings = wrapper.findAll('main h2').map((heading) => heading.text())
    expect(headings).toEqual(['已开演', '待开演', '未开售'])
    expect(wrapper.text()).toContain('已过去 30 天')
    expect(wrapper.text()).toContain('去年那场')

    const chips = wrapper.findAll('nav button')
    await chips[1]?.trigger('click')
    await flushPromises()
    expect(services.listCardsQueries.at(-1)?.chip?.key).toBe('past')
    expect(wrapper.text()).toContain('去年那场')
    expect(wrapper.text()).not.toContain('下一场')
  })

  it('空态展示新建引导', async () => {
    const services = createFakeServices()
    const wrapper = await mountListPage(services)
    await flushPromises()
    expect(wrapper.text()).toContain('还没有演出记录')
  })

  it('数据变化事件会触发列表静默刷新', async () => {
    const services = createFakeServices({
      cards: [makeCard({ id: 'past-1', title: '旧演出', stage: 'past' })],
    })
    const wrapper = await mountListPage(services)
    await flushPromises()
    const before = services.listCardsQueries.length
    expect(wrapper.text()).toContain('旧演出')

    services.events.emit()
    await flushPromises()
    expect(services.listCardsQueries.length).toBe(before + 1)
  })

  it('右上角设置入口跳转到设置页', async () => {
    const services = createFakeServices()
    const router = createTestRouter()
    await router.push('/')
    await router.isReady()
    const wrapper = mount(ShowListPage, {
      global: { plugins: [router, servicesPlugin(services)] },
    })
    await flushPromises()
    await wrapper.get('button[aria-label="设置与同步"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/settings')
  })

  it('视图切换通过下拉菜单选择、提示视图名称并持久化', async () => {
    const services = createFakeServices({
      cards: [makeCard({ id: 'past-1', title: '去年那场', stage: 'past' })],
    })
    const wrapper = await mountListPage(services)
    await flushPromises()
    expect(wrapper.get('[data-view]').attributes('data-view')).toBe('list')

    await wrapper.get('button[aria-label^="切换视图"]').trigger('click')
    await flushPromises()
    const menu = wrapper.get('[role="group"][aria-label="切换视图"]')
    expect(menu.findAll('button').map((item) => item.attributes('aria-label'))).toEqual([
      '列表视图',
      '瀑布流视图',
      '海报视图',
      '时间线视图',
      '纪念票根视图',
      '日历视图',
    ])

    // 点击外部关闭菜单
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await flushPromises()
    expect(wrapper.find('[role="group"][aria-label="切换视图"]').exists()).toBe(false)

    // Esc 关闭菜单
    await wrapper.get('button[aria-label^="切换视图"]').trigger('click')
    await flushPromises()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(wrapper.find('[role="group"][aria-label="切换视图"]').exists()).toBe(false)

    const expected: [string, string][] = [
      ['瀑布流视图', 'masonry'],
      ['海报视图', 'poster'],
      ['时间线视图', 'timeline'],
      ['纪念票根视图', 'ticket'],
      ['日历视图', 'calendar'],
      ['列表视图', 'list'],
    ]
    for (const [label, mode] of expected) {
      await chooseView(wrapper, label)
      expect(wrapper.get('[data-view]').attributes('data-view')).toBe(mode)
      expect(useToasts().value.at(-1)?.message).toBe(label)
      expect(localStorage.getItem('guanli:home-view')).toBe(mode)
      expect(wrapper.find('[role="group"][aria-label="切换视图"]').exists()).toBe(false)
    }
    wrapper.unmount()
  })

  it('各视图按各自形式展示演出数据和纪念场次徽章', async () => {
    const services = createFakeServices({
      cards: [
        makeCard({
          id: 'past-1',
          title: '万物安生时',
          stage: 'past',
          startAt: '2026-05-31T19:30',
          daysSinceStart: 200,
          memorialText: '第一场演唱会',
          isMemorial: true,
        }),
      ],
    })
    const wrapper = await mountListPage(services)
    await flushPromises()
    expect(wrapper.text()).toContain('第一场演唱会')

    // 瀑布流
    await chooseView(wrapper, '瀑布流视图')
    expect(wrapper.find('[data-view="masonry"] .columns-2').exists()).toBe(true)
    expect(wrapper.text()).toContain('万物安生时')
    expect(wrapper.text()).toContain('第一场演唱会')

    // 海报
    await chooseView(wrapper, '海报视图')
    expect(wrapper.find('[data-view="poster"] .grid-cols-3').exists()).toBe(true)
    expect(wrapper.find('[data-view="poster"] a[aria-label="万物安生时"]').exists()).toBe(true)

    // 时间线
    await chooseView(wrapper, '时间线视图')
    expect(wrapper.find('[data-view="timeline"]').text()).toContain('2026-05-31 周日')
    expect(wrapper.find('[data-view="timeline"]').text()).toContain('19:30')

    // 纪念票根
    await chooseView(wrapper, '纪念票根视图')
    expect(wrapper.find('[data-view="ticket"] .ticket-scallop').exists()).toBe(true)
    expect(wrapper.text()).toContain('第一场演唱会')

    // 日历
    await chooseView(wrapper, '日历视图')
    const calendar = wrapper.get('[data-view="calendar"]')
    expect(calendar.text()).toContain('2026.05')
    expect(calendar.text()).toContain('本月小结')
    expect(calendar.text()).toContain('万物安生时')
    expect(calendar.get('button[aria-label="31日，1场演出"]').attributes('aria-pressed')).toBe(
      'true',
    )

    await calendar.get('button[aria-label="下个月"]').trigger('click')
    await flushPromises()
    expect(calendar.text()).toContain('2026.06')
    expect(calendar.text()).toContain('这个月没有演出记录')

    await calendar.get('button[aria-label="上个月"]').trigger('click')
    await flushPromises()
    expect(calendar.text()).toContain('2026.05')
    wrapper.unmount()
  })

  it('恢复上次选择的视图', async () => {
    localStorage.setItem('guanli:home-view', 'timeline')
    const services = createFakeServices({
      cards: [makeCard({ id: 'past-1', title: '去年那场', stage: 'past' })],
    })
    const wrapper = await mountListPage(services)
    await flushPromises()
    expect(wrapper.get('[data-view]').attributes('data-view')).toBe('timeline')
    wrapper.unmount()
  })
})
