import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'

import EnumPicker from '@/ui/components/EnumPicker.vue'
import { createFakeServices, FakeDictService, servicesPlugin } from '@/test/fake-services'

function bodyButton(text: string): HTMLButtonElement | undefined {
  return Array.from(document.body.querySelectorAll('button')).find((button) =>
    button.textContent?.includes(text),
  )
}

function setup(modelValue: string[] = [], multiple = false) {
  const dict = new FakeDictService()
  dict.seed('showType', [
    { id: 't1', label: '演唱会', builtin: true },
    { id: 't2', label: '音乐节' },
    { id: 't3', label: '旧类型', hidden: true },
  ])
  const services = createFakeServices({ dict })
  const wrapper = mount(EnumPicker, {
    props: { name: 'showType', modelValue, multiple },
    global: { plugins: [servicesPlugin(services)] },
  })
  return { wrapper, dict }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('EnumPicker', () => {
  it('打开弹层展示候选（隐藏项单列），单选点击后 emit id', async () => {
    const { wrapper } = setup()
    await wrapper.get('button').trigger('click')
    await flushPromises()

    const dialog = document.body.querySelector('[role="dialog"]')
    expect(dialog?.textContent).toContain('演唱会')
    expect(dialog?.textContent).toContain('已隐藏（1）')
    expect(bodyButton('音乐节')).toBeDefined()

    bodyButton('音乐节')?.click()
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([['t2']])
    wrapper.unmount()
  })

  it('多选模式在已选基础上追加，不关闭弹层', async () => {
    const { wrapper } = setup(['t2'], true)
    await wrapper.get('button').trigger('click')
    await flushPromises()

    bodyButton('演唱会')?.click()
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([['t2', 't1']])
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()
    wrapper.unmount()
  })

  it('输入新值并点击新建会调用 ensure 并选中新项', async () => {
    const { wrapper, dict } = setup()
    await wrapper.get('button').trigger('click')
    await flushPromises()

    const input = document.body.querySelector<HTMLInputElement>('input[type="text"]')
    expect(input).not.toBeNull()
    if (input) {
      input.value = '话剧'
      input.dispatchEvent(new Event('input'))
    }
    await flushPromises()
    expect(bodyButton('新建「话剧」')).toBeDefined()

    bodyButton('新建「话剧」')?.click()
    await flushPromises()
    expect(dict.ensureCalls).toEqual([{ name: 'showType', labels: ['话剧'] }])
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['showType-new-话剧']])
    wrapper.unmount()
  })
})
