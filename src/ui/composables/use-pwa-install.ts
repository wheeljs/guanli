import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/**
 * PWA 安装提示：
 * - 捕获 Chromium 的 beforeinstallprompt，暴露 canInstall 与 install()
 * - iOS Safari 等不支持该事件的环境 canInstall 恒为 false，由界面给出“添加到主屏幕”的文字指引
 */
export function usePwaInstall() {
  const promptEvent = ref<BeforeInstallPromptEvent | null>(null)
  const installed = ref(false)

  function onBeforeInstallPrompt(event: Event): void {
    event.preventDefault()
    promptEvent.value = event as BeforeInstallPromptEvent
  }

  function onInstalled(): void {
    installed.value = true
    promptEvent.value = null
  }

  onMounted(() => {
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
    window.addEventListener('appinstalled', onInstalled)
  })

  onBeforeUnmount(() => {
    window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt)
    window.removeEventListener('appinstalled', onInstalled)
  })

  async function install(): Promise<boolean> {
    const event = promptEvent.value
    if (!event) {
      return false
    }
    await event.prompt()
    const choice = await event.userChoice
    promptEvent.value = null
    if (choice.outcome === 'accepted') {
      installed.value = true
    }
    return choice.outcome === 'accepted'
  }

  return {
    canInstall: computed(() => promptEvent.value !== null && !installed.value),
    installed,
    install,
  }
}
