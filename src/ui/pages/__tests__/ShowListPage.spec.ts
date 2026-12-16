import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ShowListPage from '@/ui/pages/ShowListPage.vue'

describe('ShowListPage 外壳', () => {
  it('渲染标题、快捷状态条与新建入口', () => {
    const wrapper = mount(ShowListPage)

    expect(wrapper.get('h1').text()).toBe('演迹')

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
})
