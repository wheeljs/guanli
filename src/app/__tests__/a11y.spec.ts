import Dexie from 'dexie'
import axe from 'axe-core'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { Component } from 'vue'

import { createLocalDataLayer, type LocalDataLayer } from '@/data/local'
import { servicesPlugin } from '@/test/fake-services'
import FieldSettingsPage from '@/ui/pages/FieldSettingsPage.vue'
import SettingsPage from '@/ui/pages/SettingsPage.vue'
import ShowDetailPage from '@/ui/pages/ShowDetailPage.vue'
import ShowEditorPage from '@/ui/pages/ShowEditorPage.vue'
import ShowListPage from '@/ui/pages/ShowListPage.vue'
import TrashPage from '@/ui/pages/TrashPage.vue'

let seq = 0
const layers: LocalDataLayer[] = []
const wrappers: { unmount(): void }[] = []

async function createLayer(): Promise<LocalDataLayer> {
  seq += 1
  const layer = await createLocalDataLayer({ dbName: `test-a11y-${Date.now()}-${seq}` })
  layers.push(layer)
  return layer
}

afterEach(async () => {
  for (const wrapper of wrappers.splice(0)) {
    wrapper.unmount()
  }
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
      { path: '/settings', component: stub },
      { path: '/settings/fields', component: stub },
      { path: '/:pathMatch(.*)*', component: stub },
    ],
  })
}

async function seedShow(layer: LocalDataLayer) {
  const [city] = await layer.dict.ensure('city', ['上海'])
  const [venue] = await layer.dict.ensure('venue', ['梅赛德斯-奔驰文化中心'])
  const [artist] = await layer.dict.ensure('artist', ['测试艺人'])
  const types = await layer.dict.list('showType', { includeHidden: true })
  const statuses = await layer.dict.list('showStatus', { includeHidden: true })
  const type = types.find((item) => item.label === '演唱会') ?? types[0]
  const status = statuses.find((item) => item.builtinCode === 'status.normal')
  if (!city || !venue || !type || !status || !artist) {
    throw new Error('基础枚举未就绪')
  }
  return layer.shows.create({
    title: '测试演出',
    cityId: city.id,
    venueId: venue.id,
    typeId: type.id,
    statusId: status.id,
    artistIds: [artist.id],
    startAt: '2026-12-20T19:30',
    durationMin: 150,
    price: { amountMinor: 68000, currency: 'CNY' },
    setlist: {
      chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
      songs: [{ id: 's1', title: '测试歌曲', singers: ['测试艺人'], chapterId: 'ch1', order: 0 }],
    },
  })
}

async function expectNoAxeViolations(element: unknown, label: string): Promise<void> {
  if (!(element instanceof Element)) {
    throw new Error(`${label}：未找到可检查的 DOM 根节点`)
  }
  const results = await axe.run(element, {
    rules: {
      // jsdom 无布局与颜色计算，对比度需浏览器/Lighthouse 检查
      'color-contrast': { enabled: false },
    },
  })
  const violations = results.violations.map(
    (violation) =>
      `${violation.id}: ${violation.help} ×${violation.nodes.length} → ${violation.nodes
        .slice(0, 3)
        .map((node) => node.target.join(' '))
        .join(' | ')}`,
  )
  expect(violations, `${label}\n${violations.join('\n')}`).toEqual([])
}

async function mountPage(component: Component, path: string, layer: LocalDataLayer) {
  const router = createTestRouter()
  await router.push(path)
  await router.isReady()
  const wrapper = mount(component, {
    attachTo: document.body,
    global: { plugins: [router, servicesPlugin(layer)] },
  })
  wrappers.push(wrapper)
  await settle()
  return wrapper
}

describe('可访问性 axe 检查（jsdom，关闭依赖布局的对比度规则）', () => {
  it('首页列表', async () => {
    const layer = await createLayer()
    await seedShow(layer)
    const wrapper = await mountPage(ShowListPage, '/', layer)
    await expectNoAxeViolations(wrapper.element, '首页列表')
    for (const label of ['瀑布流视图', '海报视图', '时间线视图', '纪念票根视图', '日历视图']) {
      await wrapper.get('button[aria-label^="切换视图"]').trigger('click')
      await settle()
      await expectNoAxeViolations(wrapper.element, `首页 · ${label} 切换菜单`)
      await wrapper
        .get(`[role="group"][aria-label="切换视图"] button[aria-label="${label}"]`)
        .trigger('click')
      await settle()
      await expectNoAxeViolations(wrapper.element, `首页 · ${label}`)
    }
  })

  it('演出详情（信息 / 歌单）', async () => {
    const layer = await createLayer()
    const show = await seedShow(layer)
    const wrapper = await mountPage(ShowDetailPage, `/shows/${show.id}`, layer)
    await expectNoAxeViolations(wrapper.element, '演出详情 · 演出信息')
    await wrapper.get('#tab-setlist').trigger('click')
    await settle()
    await expectNoAxeViolations(wrapper.element, '演出详情 · 演出歌单')
  })

  it('新建演出', async () => {
    const layer = await createLayer()
    const wrapper = await mountPage(ShowEditorPage, '/shows/new', layer)
    await expectNoAxeViolations(wrapper.element, '新建演出')
  })

  it('回收站', async () => {
    const layer = await createLayer()
    await seedShow(layer)
    const wrapper = await mountPage(TrashPage, '/trash', layer)
    await expectNoAxeViolations(wrapper.element, '回收站')
  })

  it('页面字段配置', async () => {
    const layer = await createLayer()
    const wrapper = await mountPage(FieldSettingsPage, '/settings/fields', layer)
    await expectNoAxeViolations(wrapper.element, '页面字段配置')
  })

  it('设置页', async () => {
    const layer = await createLayer()
    const wrapper = await mountPage(SettingsPage, '/settings', layer)
    await expectNoAxeViolations(wrapper.element, '设置页')
  })
})
