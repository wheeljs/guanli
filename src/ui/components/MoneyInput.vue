<script setup lang="ts">
import { ref, watch } from 'vue'

import BottomSheet from '@/ui/components/BottomSheet.vue'
import {
  CURRENCIES,
  changeCurrency,
  currencyExponent,
  getCurrency,
  minorToInputString,
  parseAmountToMinor,
} from '@/domain/money'
import type { CurrencyCode, Money } from '@/domain/types'

const props = withDefaults(
  defineProps<{
    modelValue: Money | null
    defaultCurrency?: CurrencyCode
    ariaLabel?: string
  }>(),
  { defaultCurrency: 'CNY', ariaLabel: '金额' },
)

const emit = defineEmits<{ 'update:modelValue': [value: Money | null] }>()

// 输入文本与外部金额保持同步
const currency = ref<CurrencyCode>(props.modelValue?.currency ?? props.defaultCurrency)
const text = ref(minorToInputString(props.modelValue))

/** 当前输入文本与外部金额语义一致时无需覆盖文本（避免输入 “2” 被立刻改写成 “2.00”） */
function textMatchesMoney(money: Money | null): boolean {
  if (!money) {
    return text.value.trim() === ''
  }
  if (money.currency !== currency.value) {
    return false
  }
  return parseAmountToMinor(text.value, currency.value) === money.amountMinor
}

watch(
  () => props.modelValue,
  (money) => {
    if (textMatchesMoney(money)) {
      if (money) {
        currency.value = money.currency
      }
      return
    }
    text.value = minorToInputString(money)
    if (money) {
      currency.value = money.currency
    }
  },
  { deep: true },
)

watch(
  () => props.defaultCurrency,
  (code) => {
    if (!props.modelValue) {
      currency.value = code
    }
  },
)

// 输入校验与写回
const error = ref<string | null>(null)

function formatError(code: CurrencyCode): string {
  const info = getCurrency(code)
  const decimals = info.exponent === 0 ? '无小数' : `最多 ${info.exponent} 位小数`
  return `请输入正确的金额（${info.name}，${decimals}）`
}

function applyText(value: string): void {
  text.value = value
  const trimmed = value.trim()
  if (!trimmed) {
    error.value = null
    emit('update:modelValue', null)
    return
  }
  const minor = parseAmountToMinor(trimmed, currency.value)
  if (minor === null) {
    error.value = formatError(currency.value)
    return
  }
  error.value = null
  emit('update:modelValue', { amountMinor: minor, currency: currency.value })
}

function onInput(event: Event): void {
  const target = event.target
  if (target instanceof HTMLInputElement) {
    applyText(target.value)
  }
}

// 币种选择
const sheetOpen = ref(false)

function chooseCurrency(code: CurrencyCode): void {
  sheetOpen.value = false
  if (code === currency.value) {
    return
  }
  currency.value = code
  error.value = null
  if (props.modelValue) {
    const changed = changeCurrency(props.modelValue, code)
    text.value = minorToInputString(changed)
    emit('update:modelValue', changed)
    return
  }
  if (parseAmountToMinor(text.value, code) !== null) {
    applyText(text.value)
  }
}

function decimalsHint(): string {
  return currencyExponent(currency.value) === 0
    ? '整数'
    : `${currencyExponent(currency.value)} 位小数`
}
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <div class="flex items-center gap-2">
      <input
        :value="text"
        type="text"
        inputmode="decimal"
        :aria-label="ariaLabel"
        :aria-invalid="Boolean(error) || undefined"
        :placeholder="`${decimalsHint()}金额`"
        class="min-h-11 min-w-0 flex-1 rounded-xl border border-transparent bg-secondary px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:bg-surface focus:outline-none aria-[invalid=true]:border-destructive"
        @input="onInput"
      />
      <button
        type="button"
        class="min-h-11 shrink-0 rounded-xl bg-secondary px-3 font-mono text-sm font-medium text-foreground active:bg-secondary/70"
        :aria-label="`切换币种，当前 ${currency}`"
        @click="sheetOpen = true"
      >
        {{ currency }}
      </button>
    </div>
    <p v-if="error" class="text-xs text-destructive" role="alert">{{ error }}</p>

    <BottomSheet :open="sheetOpen" title="选择币种" @update:open="sheetOpen = $event">
      <ul class="flex flex-col gap-1 pb-2">
        <li v-for="item in CURRENCIES" :key="item.code">
          <button
            type="button"
            class="flex min-h-12 w-full items-center justify-between rounded-xl px-3 text-left text-sm"
            :class="
              item.code === currency
                ? 'bg-brand-soft font-semibold text-brand-strong'
                : 'active:bg-secondary'
            "
            :aria-pressed="item.code === currency"
            @click="chooseCurrency(item.code)"
          >
            <span>
              {{ item.name }}
              <span class="ml-1 text-muted-foreground">{{ item.symbol }}</span>
            </span>
            <span class="font-mono text-xs">{{ item.code }}</span>
          </button>
        </li>
      </ul>
    </BottomSheet>
  </div>
</template>
