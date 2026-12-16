import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import SettingsPage from '@/ui/pages/SettingsPage.vue'
import { useToasts } from '@/ui/composables/use-toast'
import { AppError } from '@/data/ports/errors'
import { createFakeServices, FakeSyncService, servicesPlugin } from '@/test/fake-services'

const wrappers: { unmount(): void }[] = []

function createTestRouter() {
  const stub = { template: '<div />' }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: stub },
      { path: '/settings', component: stub },
      { path: '/settings/fields', component: stub },
    ],
  })
}

async function setup(sync: FakeSyncService) {
  const services = createFakeServices({ sync })
  const router = createTestRouter()
  await router.push('/settings')
  await router.isReady()
  const wrapper = mount(SettingsPage, {
    global: { plugins: [router, servicesPlugin(services)] },
  })
  wrappers.push(wrapper)
  await flushPromises()
  await flushPromises()
  return { wrapper, services, router }
}

function lastToast(): string {
  return useToasts().value.at(-1)?.message ?? ''
}

function buttonByText(text: string): HTMLButtonElement | undefined {
  return Array.from(document.body.querySelectorAll('button')).find((button) =>
    button.textContent?.includes(text),
  )
}

const savedConfig = {
  baseUrl: 'https://dav.example.com/dav/',
  username: 'alice',
  password: 'app-password',
  basePath: 'guanli-data',
  syncBlobs: true,
}

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) {
    wrapper.unmount()
  }
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('SettingsPage', () => {
  it('未配置时展示空表单与“尚未同步”，立即同步按钮不可用', async () => {
    const { wrapper } = await setup(new FakeSyncService())
    expect(wrapper.text()).toContain('WebDAV 数据源')
    expect(wrapper.text()).toContain('未配置')
    expect(wrapper.text()).toContain('尚未同步')
    expect((wrapper.get('#settings-base-url').element as HTMLInputElement).value).toBe('')
    expect((wrapper.get('#settings-base-path').element as HTMLInputElement).value).toBe(
      'guanli-data',
    )
    const syncButton = wrapper.findAll('button').find((button) => button.text() === '立即同步')
    expect(syncButton?.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('页面字段配置')
  })

  it('载入已保存配置与同步状态', async () => {
    const sync = new FakeSyncService({
      config: savedConfig,
      status: {
        lastSyncAt: '2026-12-15T09:30:00.000Z',
        lastError: '网络异常：无法连接 WebDAV 服务',
      },
    })
    const { wrapper } = await setup(sync)
    expect((wrapper.get('#settings-base-url').element as HTMLInputElement).value).toBe(
      savedConfig.baseUrl,
    )
    expect((wrapper.get('#settings-username').element as HTMLInputElement).value).toBe('alice')
    expect(wrapper.text()).toContain('已配置')
    expect(wrapper.text()).toContain('2026-12-15')
    expect(wrapper.text()).toContain('上次同步失败：网络异常')
  })

  it('测试连接使用当前表单值；保存配置裁剪空白并补齐默认目录', async () => {
    const sync = new FakeSyncService()
    const { wrapper } = await setup(sync)

    await wrapper.get('#settings-base-url').setValue(' https://dav.example.com/dav/ ')
    await wrapper.get('#settings-username').setValue(' alice ')
    await wrapper.get('#settings-password').setValue('app-password')
    await wrapper.get('#settings-base-path').setValue('')
    // 关闭“同步图片”
    await wrapper.get('button[role="switch"]').trigger('click')

    const testButton = wrapper.findAll('button').find((button) => button.text() === '测试连接')
    await testButton?.trigger('click')
    await flushPromises()
    expect(sync.testCalls[0]).toEqual({
      baseUrl: 'https://dav.example.com/dav/',
      username: 'alice',
      password: 'app-password',
      basePath: 'guanli-data',
      syncBlobs: false,
    })
    expect(lastToast()).toBe('连接成功')

    const saveButton = wrapper.findAll('button').find((button) => button.text() === '保存配置')
    await saveButton?.trigger('click')
    await flushPromises()
    expect(sync.saveCalls.at(-1)).toEqual({
      baseUrl: 'https://dav.example.com/dav/',
      username: 'alice',
      password: 'app-password',
      basePath: 'guanli-data',
      syncBlobs: false,
    })
    expect(lastToast()).toBe('已保存数据源配置')
    expect(wrapper.text()).toContain('已配置')
  })

  it('测试连接失败时提示错误文案', async () => {
    const sync = new FakeSyncService({ config: savedConfig })
    sync.testError = new AppError('auth', 'WebDAV 认证失败，请检查账号与应用密码')
    const { wrapper } = await setup(sync)
    const testButton = wrapper.findAll('button').find((button) => button.text() === '测试连接')
    await testButton?.trigger('click')
    await flushPromises()
    expect(lastToast()).toContain('认证失败')
  })

  it('立即同步展示结果与错误状态，并刷新同步状态', async () => {
    const sync = new FakeSyncService({
      config: savedConfig,
      syncOutcome: { shows: 3, blobsUploaded: 2 },
    })
    const { wrapper } = await setup(sync)
    const syncButton = wrapper.findAll('button').find((button) => button.text() === '立即同步')
    await syncButton?.trigger('click')
    await flushPromises()
    await flushPromises()
    expect(sync.syncCalls).toBe(1)
    expect(lastToast()).toBe('同步完成：共 3 场演出，上传 2 张图片')
    expect(wrapper.text()).not.toContain('尚未同步')
    expect(wrapper.text()).toContain('2026-12-16')

    sync.syncError = new AppError('network', '网络异常：无法连接 WebDAV 服务')
    const syncButtonAgain = wrapper.findAll('button').find((button) => button.text() === '立即同步')
    await syncButtonAgain?.trigger('click')
    await flushPromises()
    await flushPromises()
    expect(lastToast()).toContain('网络异常')
    expect(wrapper.text()).toContain('上次同步失败：网络异常')
  })

  it('导出 ZIP 备份；导入支持合并与覆盖（覆盖需二次确认）', async () => {
    const createObjectURL = vi.fn(() => 'blob:mock-backup')
    const revokeObjectURL = vi.fn()
    const urlStatics = URL as unknown as Record<string, unknown>
    const originalCreate = urlStatics.createObjectURL
    const originalRevoke = urlStatics.revokeObjectURL
    urlStatics.createObjectURL = createObjectURL
    urlStatics.revokeObjectURL = revokeObjectURL
    const anchorClick = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined)

    try {
      const sync = new FakeSyncService({ config: savedConfig })
      const { wrapper, services } = await setup(sync)
      const exportZip = vi.fn(() => Promise.resolve(new Blob(['zip-bytes'])))
      const importZip = vi.fn(() =>
        Promise.resolve({
          mode: 'merge' as const,
          shows: 2,
          artists: 1,
          enums: 5,
          blobs: 1,
        }),
      )
      services.exporter.exportZip = exportZip
      services.exporter.importZip = importZip

      // 导出
      const exportButton = wrapper.findAll('button').find((b) => b.text() === '导出 ZIP 备份')
      await exportButton?.trigger('click')
      await flushPromises()
      expect(exportZip).toHaveBeenCalledTimes(1)
      expect(createObjectURL).toHaveBeenCalledTimes(1)
      expect(anchorClick).toHaveBeenCalledTimes(1)
      expect(lastToast()).toBe('已导出 ZIP 备份')

      // 选择文件 → 合并导入
      const file = new File(['zip-bytes'], 'backup.zip', { type: 'application/zip' })
      async function selectImportFile() {
        const inputWrapper = wrapper.get('input[type="file"]')
        Object.defineProperty(inputWrapper.element, 'files', {
          value: [file],
          configurable: true,
        })
        await inputWrapper.trigger('change')
        await flushPromises()
      }
      await selectImportFile()
      expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('backup.zip')

      buttonByText('开始导入')?.click()
      await flushPromises()
      await flushPromises()
      expect(importZip).toHaveBeenCalledTimes(1)
      expect(importZip).toHaveBeenLastCalledWith(file, 'merge')
      expect(lastToast()).toContain('已导入：2 场演出、1 位艺人、5 个枚举项、1 张图片')

      // 再次选择文件 → 覆盖导入需二次确认
      await selectImportFile()
      buttonByText('覆盖导入')?.click()
      await flushPromises()
      buttonByText('开始导入')?.click()
      await flushPromises()
      const alert = document.body.querySelector('[role="alertdialog"]')
      expect(alert?.textContent).toContain('覆盖导入确认')
      expect(importZip).toHaveBeenCalledTimes(1)

      const confirmButton = Array.from(document.body.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === '清空并导入',
      )
      confirmButton?.click()
      await flushPromises()
      await flushPromises()
      expect(importZip).toHaveBeenCalledTimes(2)
      expect(importZip).toHaveBeenLastCalledWith(file, 'replace')
    } finally {
      if (originalCreate === undefined) {
        Reflect.deleteProperty(URL, 'createObjectURL')
      } else {
        urlStatics.createObjectURL = originalCreate
      }
      if (originalRevoke === undefined) {
        Reflect.deleteProperty(URL, 'revokeObjectURL')
      } else {
        urlStatics.revokeObjectURL = originalRevoke
      }
    }
  })
})
