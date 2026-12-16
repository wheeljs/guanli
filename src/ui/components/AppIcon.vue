<script setup lang="ts">
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed } from 'vue'

import { icons, type IconName } from './app-icons'

const props = defineProps<{
  name: IconName
  /** 可访问名称；留空表示纯装饰图标，对读屏隐藏 */
  label?: string
}>()

const icon = computed(() => icons[props.name])
</script>

<template>
  <FontAwesomeIcon
    :icon="icon"
    :aria-label="label"
    :aria-hidden="label ? undefined : true"
    focusable="false"
  />
</template>
