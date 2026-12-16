import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { describe, expect, it } from 'vitest'

import { useDictList } from '@/ui/composables/use-dict'
import { createFakeServices, FakeDictService, servicesPlugin } from '@/test/fake-services'
import type { DictName } from '@/domain/types'

describe('useDictList', () => {
  it('字典名变化时自动重新加载候选列表', async () => {
    const dict = new FakeDictService()
    dict.seed('city', [{ id: 'c1', label: '上海' }])
    dict.seed('venue', [{ id: 'v1', label: '红馆' }])
    const services = createFakeServices({ dict })

    const Host = defineComponent({
      setup() {
        const name = ref<DictName>('city')
        const { items } = useDictList(name)
        return { name, items }
      },
      template: `
        <div>
          <span v-for="item in items" :key="item.id">{{ item.label }}</span>
        </div>
      `,
    })

    const wrapper = mount(Host, {
      global: { plugins: [servicesPlugin(services)] },
    })
    await flushPromises()
    expect(wrapper.text()).toBe('上海')

    ;(wrapper.vm as unknown as { name: DictName }).name = 'venue'
    await flushPromises()
    expect(wrapper.text()).toBe('红馆')
    wrapper.unmount()
  })
})
