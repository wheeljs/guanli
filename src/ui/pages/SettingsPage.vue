<script setup lang="ts">
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { onMounted, ref, useTemplateRef } from 'vue'
import { RouterLink } from 'vue-router'

import { GITHUB_RELEASES_PAGE, checkGithubUpdate } from '@/app/github-release'
import { useServices } from '@/app/providers'
import AppBar from '@/ui/components/AppBar.vue'
import AppIcon from '@/ui/components/AppIcon.vue'
import AppSwitch from '@/ui/components/AppSwitch.vue'
import BottomSheet from '@/ui/components/BottomSheet.vue'
import ChipGroup from '@/ui/components/ChipGroup.vue'
import ConfirmDialog from '@/ui/components/ConfirmDialog.vue'
import FormField from '@/ui/components/FormField.vue'
import TextField from '@/ui/components/TextField.vue'
import { showToast } from '@/ui/composables/use-toast'
import { errorMessage } from '@/ui/lib/errors'
import { formatIsoDateTime } from '@/ui/lib/format'
import type { SyncStatus, WebDavConfig } from '@/data/ports/sync'
import type { ImportMode } from '@/data/ports/export'
import type { ChipOption } from '@/ui/components/chip-option'
import type { GithubUpdateInfo } from '@/app/github-release'

const DEFAULT_BASE_PATH = 'guanli-data'
const APP_VERSION = '0.1.0'

const services = useServices()
const androidNative = Capacitor.getPlatform() === 'android'

// 数据源配置加载
const loading = ref(true)
const baseUrl = ref('')
const username = ref('')
const password = ref('')
const basePath = ref(DEFAULT_BASE_PATH)
const syncBlobs = ref(true)
const status = ref<SyncStatus | null>(null)

function applyConfigToForm(config: WebDavConfig | null): void {
  baseUrl.value = config?.baseUrl ?? ''
  username.value = config?.username ?? ''
  password.value = config?.password ?? ''
  basePath.value = config?.basePath ?? DEFAULT_BASE_PATH
  syncBlobs.value = config?.syncBlobs ?? true
}

function formToConfig(): WebDavConfig {
  return {
    baseUrl: baseUrl.value.trim(),
    username: username.value.trim(),
    password: password.value,
    basePath: basePath.value.trim() || DEFAULT_BASE_PATH,
    syncBlobs: syncBlobs.value,
  }
}

async function refreshStatus(): Promise<void> {
  try {
    status.value = await services.sync.getStatus()
  } catch (error) {
    showToast(errorMessage(error, '读取同步状态失败'), 'error')
  }
}

async function refresh(options: { showLoading?: boolean } = {}): Promise<void> {
  const showLoading = options.showLoading ?? false
  if (showLoading) {
    loading.value = true
  }
  try {
    const [config, nextStatus] = await Promise.all([
      services.sync.getConfig(),
      services.sync.getStatus(),
    ])
    applyConfigToForm(config)
    status.value = nextStatus
  } catch (error) {
    showToast(errorMessage(error, '加载同步设置失败'), 'error')
  } finally {
    if (showLoading) {
      loading.value = false
    }
  }
}

onMounted(() => {
  void refresh({ showLoading: true })
  if (androidNative) {
    void refreshAppVersion()
  }
})

// 连接测试与保存配置
const saving = ref(false)
const testing = ref(false)

async function testConnection(): Promise<void> {
  if (testing.value) {
    return
  }
  if (!baseUrl.value.trim()) {
    showToast('请先填写同步网盘的服务地址', 'error')
    return
  }
  testing.value = true
  try {
    await services.sync.testConnection(formToConfig())
    showToast('连接成功', 'success')
  } catch (error) {
    showToast(errorMessage(error, '连接失败'), 'error')
  } finally {
    testing.value = false
  }
}

async function saveConfig(): Promise<void> {
  if (saving.value) {
    return
  }
  if (!baseUrl.value.trim()) {
    showToast('请先填写同步网盘的服务地址', 'error')
    return
  }
  saving.value = true
  try {
    await services.sync.saveConfig(formToConfig())
    showToast('已保存同步设置', 'success')
    await refreshStatus()
  } catch (error) {
    showToast(errorMessage(error, '保存失败'), 'error')
  } finally {
    saving.value = false
  }
}

// 立即同步
const syncing = ref(false)

async function syncNow(): Promise<void> {
  if (syncing.value) {
    return
  }
  if (!status.value?.configured) {
    showToast('请先保存同步设置', 'error')
    return
  }
  syncing.value = true
  try {
    const outcome = await services.sync.syncNow()
    const imagePart = outcome.blobsUploaded > 0 ? `，上传 ${outcome.blobsUploaded} 张图片` : ''
    showToast(`同步完成：共 ${outcome.shows} 场演出${imagePart}`, 'success')
  } catch (error) {
    showToast(errorMessage(error, '同步失败'), 'error')
  } finally {
    syncing.value = false
    await refreshStatus()
  }
}

// ZIP 导出
const exporting = ref(false)

async function exportZip(): Promise<void> {
  if (exporting.value) {
    return
  }
  exporting.value = true
  try {
    const blob = await services.exporter.exportZip()
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const stamp = new Date().toISOString().slice(0, 10)
    link.href = url
    link.download = `guanli-backup-${stamp}.zip`
    document.body.appendChild(link)
    link.click()
    link.remove()
    globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000)
    showToast('已导出备份', 'success')
  } catch (error) {
    showToast(errorMessage(error, '导出失败'), 'error')
  } finally {
    exporting.value = false
  }
}

// ZIP 导入
const importInput = useTemplateRef<HTMLInputElement>('importInput')
const importSheetOpen = ref(false)
const importMode = ref<ImportMode>('merge')
const pendingImportFile = ref<File | null>(null)
const replaceConfirmOpen = ref(false)
const importing = ref(false)
const importModeOptions: ChipOption[] = [
  { value: 'merge', label: '合并导入' },
  { value: 'replace', label: '覆盖导入' },
]

function chooseImportFile(): void {
  importInput.value?.click()
}

function onImportFileChange(event: Event): void {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) {
    return
  }
  const file = input.files?.[0] ?? null
  input.value = ''
  if (!file) {
    return
  }
  pendingImportFile.value = file
  importMode.value = 'merge'
  importSheetOpen.value = true
}

function confirmImport(): void {
  if (!pendingImportFile.value) {
    return
  }
  importSheetOpen.value = false
  if (importMode.value === 'replace') {
    replaceConfirmOpen.value = true
    return
  }
  void runImport('merge')
}

function onReplaceConfirmed(): void {
  replaceConfirmOpen.value = false
  void runImport('replace')
}

async function runImport(mode: ImportMode): Promise<void> {
  const file = pendingImportFile.value
  if (!file || importing.value) {
    return
  }
  importing.value = true
  try {
    const result = await services.exporter.importZip(file, mode)
    const imagePart = result.blobs > 0 ? `、${result.blobs} 张图片` : ''
    showToast(`已导入：${result.shows} 场演出、${result.artists} 位艺人${imagePart}`, 'success')
    await refresh()
  } catch (error) {
    showToast(errorMessage(error, '导入失败'), 'error')
  } finally {
    importing.value = false
    pendingImportFile.value = null
  }
}

// Android 版本与更新（GitHub Releases 分发）
const currentAppVersion = ref('')
const updateChecking = ref(false)
const updateError = ref<string | null>(null)
const githubUpdate = ref<GithubUpdateInfo | null>(null)

async function refreshAppVersion(): Promise<void> {
  if (!androidNative) {
    return
  }
  try {
    const info = await CapacitorApp.getInfo()
    currentAppVersion.value = info.version
  } catch {
    currentAppVersion.value = ''
  }
}

async function checkForUpdate(): Promise<void> {
  if (updateChecking.value) {
    return
  }
  updateChecking.value = true
  updateError.value = null
  githubUpdate.value = null
  try {
    const result = await checkGithubUpdate()
    githubUpdate.value = result
    if (result.status === 'up-to-date') {
      showToast(result.latest ? '已是最新版本' : '暂未找到可用安装包', 'success')
    }
  } catch (error) {
    updateError.value = errorMessage(error, '检查新版本失败')
  } finally {
    updateChecking.value = false
    await refreshAppVersion()
  }
}
</script>

<template>
  <div class="mx-auto flex min-h-dvh w-full max-w-md flex-col">
    <AppBar title="设置" fallback-to="/" />

    <main class="flex flex-1 flex-col gap-4 px-4 pt-4 pb-10">
      <p v-if="loading" role="status" class="py-16 text-center text-sm text-muted-foreground">
        正在加载…
      </p>

      <template v-else>
        <!-- 数据源 -->
        <section
          aria-labelledby="settings-sync-heading"
          class="flex flex-col gap-3 rounded-2xl bg-surface p-4"
        >
          <div>
            <h2 id="settings-sync-heading" class="text-sm font-semibold">同步网盘</h2>
            <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              数据默认只保存在这台设备上；填写网盘提供的连接信息后，可在多台设备间同步。
            </p>
          </div>

          <FormField
            label="服务地址"
            for-id="settings-base-url"
            hint="坚果云填 https://dav.jianguoyun.com/dav/，pCloud 填对应地区的服务地址"
            required
          >
            <TextField
              id="settings-base-url"
              v-model="baseUrl"
              placeholder="https://dav.jianguoyun.com/dav/"
              :maxlength="300"
            />
          </FormField>
          <FormField label="账号" for-id="settings-username">
            <TextField
              id="settings-username"
              v-model="username"
              placeholder="网盘登录邮箱"
              :maxlength="120"
            />
          </FormField>
          <FormField
            label="应用密码"
            for-id="settings-password"
            hint="坚果云等服务请填写单独生成的应用密码，不是登录密码"
          >
            <TextField
              id="settings-password"
              v-model="password"
              type="password"
              placeholder="应用密码"
              :maxlength="200"
            />
          </FormField>
          <FormField
            label="同步目录"
            for-id="settings-base-path"
            hint="同步数据保存在网盘中的文件夹名，默认 guanli-data，不存在会自动创建"
          >
            <TextField
              id="settings-base-path"
              v-model="basePath"
              placeholder="guanli-data"
              :maxlength="80"
            />
          </FormField>

          <div class="flex items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="text-sm font-medium">同步图片</p>
              <p class="text-xs text-muted-foreground">
                同时同步封面和场馆座位图；关闭后只同步文字记录，图片不会上传或下载
              </p>
            </div>
            <AppSwitch v-model="syncBlobs" label="同步图片（封面与座位图）" />
          </div>

          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              class="min-h-11 flex-1 rounded-xl bg-secondary px-4 text-sm font-medium text-secondary-foreground active:bg-secondary/70 disabled:opacity-50"
              :disabled="testing"
              @click="void testConnection()"
            >
              {{ testing ? '连接中…' : '测试连接' }}
            </button>
            <button
              type="button"
              class="min-h-11 flex-1 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground active:bg-brand-strong disabled:opacity-50"
              :disabled="saving"
              @click="void saveConfig()"
            >
              {{ saving ? '保存中…' : '保存配置' }}
            </button>
          </div>
        </section>

        <!-- 同步状态 -->
        <section
          aria-labelledby="settings-status-heading"
          class="flex flex-col gap-3 rounded-2xl bg-surface p-4"
        >
          <h2 id="settings-status-heading" class="text-sm font-semibold">同步状态</h2>
          <dl class="flex flex-col gap-2 text-sm">
            <div class="flex items-center justify-between gap-3">
              <dt class="text-muted-foreground">同步网盘</dt>
              <dd>{{ status?.configured ? '已配置' : '未配置' }}</dd>
            </div>
            <div class="flex items-center justify-between gap-3">
              <dt class="text-muted-foreground">上次同步</dt>
              <dd>{{ formatIsoDateTime(status?.lastSyncAt, '尚未同步') }}</dd>
            </div>
          </dl>
          <p
            v-if="status?.lastError"
            role="alert"
            class="rounded-xl bg-destructive/10 px-3 py-2 text-xs leading-relaxed text-destructive"
          >
            上次同步失败：{{ status.lastError }}
          </p>
          <p class="text-xs leading-relaxed text-muted-foreground">
            本地改动会自动尝试同步，回到应用时也会同步；多台设备的记录会自动合并。
          </p>
          <button
            type="button"
            class="min-h-11 w-full rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground active:bg-brand-strong disabled:opacity-50"
            :disabled="syncing || !status?.configured"
            @click="void syncNow()"
          >
            {{ syncing ? '同步中…' : '立即同步' }}
          </button>
        </section>

        <!-- ZIP 备份 -->
        <section
          aria-labelledby="settings-backup-heading"
          class="flex flex-col gap-3 rounded-2xl bg-surface p-4"
        >
          <div>
            <h2 id="settings-backup-heading" class="text-sm font-semibold">备份与恢复</h2>
            <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              导出全部演出、歌单、图片和设置作为备份；导入时可选择合并或覆盖本机数据，换设备、重装时都能恢复。
            </p>
          </div>
          <input
            ref="importInput"
            type="file"
            accept="application/zip,.zip"
            aria-label="选择备份文件"
            tabindex="-1"
            class="sr-only"
            @change="onImportFileChange"
          />
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              class="min-h-11 flex-1 rounded-xl bg-secondary px-4 text-sm font-medium text-secondary-foreground active:bg-secondary/70 disabled:opacity-50"
              :disabled="exporting"
              @click="void exportZip()"
            >
              {{ exporting ? '导出中…' : '导出备份' }}
            </button>
            <button
              type="button"
              class="min-h-11 flex-1 rounded-xl bg-secondary px-4 text-sm font-medium text-secondary-foreground active:bg-secondary/70 disabled:opacity-50"
              :disabled="importing"
              @click="chooseImportFile"
            >
              {{ importing ? '导入中…' : '导入备份' }}
            </button>
          </div>
        </section>

        <!-- 页面字段配置入口 -->
        <RouterLink
          to="/settings/fields"
          class="flex min-h-11 items-center justify-between gap-2 rounded-2xl bg-surface px-4 py-3 active:bg-secondary"
        >
          <span class="min-w-0">
            <span class="block text-sm font-medium">页面字段配置</span>
            <span class="block text-xs text-muted-foreground">
              选择新建、编辑和详情页要显示的字段，并调整顺序
            </span>
          </span>
          <AppIcon name="chevron-right" class="shrink-0 text-xs text-muted-foreground" />
        </RouterLink>

        <!-- Android 版本与更新 -->
        <section
          v-if="androidNative"
          aria-labelledby="settings-version-heading"
          class="flex flex-col gap-3 rounded-2xl bg-surface p-4"
        >
          <div>
            <h2 id="settings-version-heading" class="text-sm font-semibold">检查更新</h2>
            <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              查看是否有新版本可用；有新版本时会打开浏览器下载安装。
            </p>
          </div>
          <dl class="flex flex-col gap-2 text-sm">
            <div class="flex items-center justify-between gap-3">
              <dt class="text-muted-foreground">当前版本</dt>
              <dd>{{ currentAppVersion || '—' }}</dd>
            </div>
          </dl>
          <p
            v-if="updateError"
            role="alert"
            class="rounded-xl bg-destructive/10 px-3 py-2 text-xs leading-relaxed text-destructive"
          >
            {{ updateError }}
          </p>
          <div
            v-if="githubUpdate"
            class="rounded-xl bg-secondary px-3 py-2.5 text-xs leading-relaxed"
          >
            <template v-if="githubUpdate.latest">
              <p class="font-medium">
                {{
                  githubUpdate.status === 'available'
                    ? `发现新版本 ${githubUpdate.latest.version}`
                    : `当前已是最新版本（${githubUpdate.latest.version}）`
                }}
              </p>
              <p v-if="githubUpdate.latest.name" class="mt-1 text-muted-foreground">
                {{ githubUpdate.latest.name }}
              </p>
              <p
                v-if="githubUpdate.latest.notes"
                class="mt-1 line-clamp-4 whitespace-pre-line text-muted-foreground"
              >
                {{ githubUpdate.latest.notes }}
              </p>
              <a
                v-if="githubUpdate.status === 'available' && githubUpdate.latest.apkUrl"
                :href="githubUpdate.latest.apkUrl"
                class="mt-2.5 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground active:bg-brand-strong"
              >
                下载新版本
              </a>
              <a
                :href="githubUpdate.latest.pageUrl || GITHUB_RELEASES_PAGE"
                class="mt-2 inline-flex min-h-11 items-center text-xs font-medium text-primary underline-offset-2 hover:underline"
              >
                查看版本详情
              </a>
            </template>
            <p v-else class="text-muted-foreground">暂时没有可下载的新版本，请稍后再试。</p>
          </div>
          <button
            type="button"
            class="min-h-11 w-full rounded-xl bg-secondary px-4 text-sm font-medium text-secondary-foreground active:bg-secondary/70 disabled:opacity-50"
            :disabled="updateChecking"
            @click="void checkForUpdate()"
          >
            {{ updateChecking ? '检查中…' : '检查新版本' }}
          </button>
          <p class="text-xs leading-relaxed text-muted-foreground">
            下载后用浏览器安装即可，新版本不会清空本机数据。
          </p>
        </section>

        <!-- 关于 -->
        <section
          aria-labelledby="settings-about-heading"
          class="flex flex-col gap-2 rounded-2xl bg-surface p-4"
        >
          <h2 id="settings-about-heading" class="text-sm font-semibold">关于观历</h2>
          <p class="text-xs leading-relaxed text-muted-foreground">
            版本 {{ APP_VERSION }}。个人观演记录工具：记录看过的每一场演出、歌单与感受。
          </p>
          <p class="text-xs leading-relaxed text-muted-foreground">
            数据默认只保存在这台设备上；同步使用的账号和密码也保存在本机，请只在自己的设备上使用。同步内容会保存在你选择的网盘中。
          </p>
          <p class="text-xs leading-relaxed text-muted-foreground">
            同一场演出在两台设备同时修改时，以较晚保存的一次为准。
          </p>
        </section>
      </template>
    </main>

    <!-- 导入方式选择 -->
    <BottomSheet
      v-model:open="importSheetOpen"
      title="导入备份"
      :description="pendingImportFile ? `文件：${pendingImportFile.name}` : undefined"
    >
      <div class="flex flex-col gap-4 pb-2">
        <div class="flex flex-col gap-1.5">
          <span class="text-sm font-medium">导入方式</span>
          <ChipGroup
            :model-value="importMode"
            :options="importModeOptions"
            group-label="导入方式"
            @update:model-value="
              (value) => (importMode = value === 'replace' ? 'replace' : 'merge')
            "
          />
          <p
            class="text-xs leading-relaxed"
            :class="importMode === 'replace' ? 'text-destructive' : 'text-muted-foreground'"
          >
            {{
              importMode === 'replace'
                ? '覆盖：先清空本机现有的全部数据，再导入备份内容，需要再次确认。'
                : '合并：保留本机和备份中较新的内容，两边独有的记录都会保留。'
            }}
          </p>
        </div>
        <div class="flex items-center gap-3">
          <button
            type="button"
            class="min-h-11 flex-1 rounded-xl bg-secondary px-4 text-sm font-medium text-secondary-foreground active:bg-secondary/70"
            @click="importSheetOpen = false"
          >
            取消
          </button>
          <button
            type="button"
            class="min-h-11 flex-1 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
            :disabled="importing"
            @click="confirmImport"
          >
            {{ importing ? '导入中…' : '开始导入' }}
          </button>
        </div>
      </div>
    </BottomSheet>

    <ConfirmDialog
      v-model:open="replaceConfirmOpen"
      title="覆盖导入确认"
      message="覆盖导入会清空本机现有的全部演出、歌单、设置和图片，再导入备份内容，且无法撤销。确定继续吗？"
      confirm-text="清空并导入"
      destructive
      :loading="importing"
      @confirm="onReplaceConfirmed"
    />
  </div>
</template>
