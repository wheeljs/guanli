import { mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { describe, expect, it } from 'vitest'

import MoneyInput from '@/ui/components/MoneyInput.vue'
import type { Money } from '@/domain/types'

function mountMoneyInput(initial: Money | null = null) {
  const Host = defineComponent({
    components: { MoneyInput },
    setup() {
      const value = ref<Money | null>(initial)
      return { value }
    },
    template: '<MoneyInput v-model="value" aria-label="金额" />',
  })
  const wrapper = mount(Host)
  return { wrapper, value: () => wrapper.vm.value }
}

describe('MoneyInput', () => {
  it('逐字输入整数时保持原样，不会被格式化为两位小数', async () => {
    const { wrapper, value } = mountMoneyInput()
    const input = wrapper.get('input')

    await input.setValue('2')
    expect((input.element as HTMLInputElement).value).toBe('2')
    expect(value()).toEqual({ amountMinor: 200, currency: 'CNY' })

    await input.setValue('25')
    expect((input.element as HTMLInputElement).value).toBe('25')
    expect(value()).toEqual({ amountMinor: 2500, currency: 'CNY' })

    await input.setValue('258')
    await input.setValue('2580')
    expect((input.element as HTMLInputElement).value).toBe('2580')
    expect(value()).toEqual({ amountMinor: 258000, currency: 'CNY' })
  })

  it('支持输入小数，清空后金额为 null', async () => {
    const { wrapper, value } = mountMoneyInput()
    const input = wrapper.get('input')

    await input.setValue('2')
    await input.setValue('2.5')
    expect((input.element as HTMLInputElement).value).toBe('2.5')
    expect(value()).toEqual({ amountMinor: 250, currency: 'CNY' })

    await input.setValue('')
    expect((input.element as HTMLInputElement).value).toBe('')
    expect(value()).toBeNull()
  })

  it('外部金额变化时回填格式化文本', async () => {
    const { wrapper, value } = mountMoneyInput({ amountMinor: 68000, currency: 'CNY' })
    const input = wrapper.get('input')
    expect((input.element as HTMLInputElement).value).toBe('680.00')

    ;(wrapper.vm as unknown as { value: Money | null }).value = {
      amountMinor: 12345,
      currency: 'CNY',
    }
    await wrapper.vm.$nextTick()
    expect((input.element as HTMLInputElement).value).toBe('123.45')
    expect(value()).toEqual({ amountMinor: 12345, currency: 'CNY' })
  })
})
