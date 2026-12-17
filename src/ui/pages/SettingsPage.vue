<script setup lang="ts">
import { Capacitor } from '@capacitor/core'
import { onMounted, ref, useTemplateRef } from 'vue'
import { RouterLink } from 'vue-router'

import {
  checkOtaUpdate,
  getOtaInfo,
  installOtaUpdate,
  readOtaManifestUrl,
  saveOtaManifestUrl,
} from '@/app/ota-update'
import { useServices } from '@/app/providers'
import AppBar from '@/ui/components/AppBar.vue'
import AppIcon from '@/ui/components/AppIcon.vue'
import AppSwitch from '@/ui/components/AppSwitch.vue'
import BottomSheet from '@/ui/components/BottomSheet.vue'
import ChipGroup from '@/ui/components/ChipGroup.vue'
import ConfirmDialog from '@/ui/components/ConfirmDialog.vue'
import FormField from '@/ui/components/FormField.vue'
import TextField from '@/ui/components/TextField.vue'
import { usePwaInstall } from '@/ui/composables/use-pwa-install'
import { showToast } from '@/ui/composables/use-toast'
import { errorMessage } from '@/ui/lib/errors'
import { formatIsoDateTime } from '@/ui/lib/format'
import type { SyncStatus, WebDavConfig } from '@/data/ports/sync'
import type { ImportMode } from '@/data/ports/export'
import type { ChipOption } from '@/ui/components/chip-option'
import type { OtaCheckResult, OtaInfo } from '@/app/ota-update'

const DEFAULT_BASE_PATH = 'guanli-data'
const APP_VERSION = '0.1.0'

const services = useServices()
const nativePlatform = Capacitor.isNativePlatform()
const { canInstall, installed, install } = usePwaInstall()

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
  if (nativePlatform) {
    otaManifestUrl.value = readOtaManifestUrl()
    void refreshOtaInfo()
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
    showToast('请先填写 WebDAV 服务地址', 'error')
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
    showToast('请先填写 WebDAV 服务地址', 'error')
    return
  }
  saving.value = true
  try {
    await services.sync.saveConfig(formToConfig())
    showToast('已保存数据源配置', 'success')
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
    showToast('请先保存 WebDAV 数据源配置', 'error')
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
    showToast('已导出 ZIP 备份', 'success')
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
    showToast(
      `已导入：${result.shows} 场演出、${result.artists} 位艺人、${result.enums} 个枚举项${imagePart}`,
      'success',
    )
    await refresh()
  } catch (error) {
    showToast(errorMessage(error, '导入失败'), 'error')
  } finally {
    importing.value = false
    pendingImportFile.value = null
  }
}

// 原生壳页面资源热更新
const otaManifestUrl = ref('')
const otaInfo = ref<OtaInfo | null>(null)
const otaChecking = ref(false)
const otaInstalling = ref(false)
const otaCheckResult = ref<OtaCheckResult | null>(null)
const otaError = ref<string | null>(null)

async function refreshOtaInfo(): Promise<void> {
  if (!nativePlatform) {
    return
  }
  try {
    otaInfo.value = await getOtaInfo()
  } catch {
    otaInfo.value = null
  }
}

async function checkForNewVersion(): Promise<void> {
  if (otaChecking.value || otaInstalling.value) {
    return
  }
  const manifestUrl = otaManifestUrl.value.trim()
  saveOtaManifestUrl(manifestUrl)
  otaError.value = null
  otaCheckResult.value = null
  if (!manifestUrl) {
    otaError.value = '请先填写资源清单地址'
    return
  }
  otaChecking.value = true
  try {
    const result = await checkOtaUpdate(manifestUrl)
    otaCheckResult.value = result
    if (result.status === 'up-to-date') {
      showToast('已是最新版本', 'success')
    }
    if (result.status === 'blocked') {
      otaError.value = result.message ?? '当前版本暂不支持该资源包'
    }
  } catch (error) {
    otaError.value = errorMessage(error, '检查新版本失败')
  } finally {
    otaChecking.value = false
    await refreshOtaInfo()
  }
}

async function installNewVersion(): Promise<void> {
  const result = otaCheckResult.value
  if (!result || result.status !== 'available' || otaInstalling.value) {
    return
  }
  otaInstalling.value = true
  otaError.value = null
  try {
    await installOtaUpdate(result)
  } catch (error) {
    otaError.value = errorMessage(error, '获取新版本失败')
    otaInstalling.value = false
    await refreshOtaInfo()
  }
}

// 安装到桌面
async function triggerInstall(): Promise<void> {
  const accepted = await install()
  if (accepted) {
    showToast('已安装到桌面', 'success')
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
            <h2 id="settings-sync-heading" class="text-sm font-semibold">WebDAV 数据源</h2>
            <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              数据默认只保存在本机；配置自己的 WebDAV 后可多设备同步，不需要注册账号。
            </p>
          </div>

          <FormField label="服务地址" for-id="settings-base-url" required>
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
              placeholder="WebDAV 登录账号"
              :maxlength="120"
            />
          </FormField>
          <FormField
            label="应用密码"
            for-id="settings-password"
            hint="坚果云等服务请填写应用密码而非登录密码"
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
            hint="远端存放同步数据与图片的目录，默认 guanli-data，不存在时自动创建"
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
                上传封面与场馆座位图到远端；关闭后只同步文字元数据，其他设备按需下载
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
              <dt class="text-muted-foreground">数据源</dt>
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
            同步会合并远端与本机记录，并上传缺失图片；本地改动会在 30
            秒内自动同步，回到前台也会尝试同步。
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

        <!-- 原生热更新 -->
        <section
          v-if="nativePlatform"
          aria-labelledby="settings-ota-heading"
          class="flex flex-col gap-3 rounded-2xl bg-surface p-4"
        >
          <div>
            <h2 id="settings-ota-heading" class="text-sm font-semibold">页面资源更新</h2>
            <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              不重新安装 App 即可获取最新页面资源；资源包会校验
              SHA-256，新版本启动异常时会自动回滚到上一个可用版本。
            </p>
          </div>
          <dl class="flex flex-col gap-2 text-sm">
            <div class="flex items-center justify-between gap-3">
              <dt class="text-muted-foreground">原生壳版本</dt>
              <dd>{{ otaInfo?.nativeVersion ?? '—' }}</dd>
            </div>
            <div class="flex items-center justify-between gap-3">
              <dt class="text-muted-foreground">当前页面资源</dt>
              <dd>
                {{
                  otaInfo ? `${otaInfo.bundleVersion}${otaInfo.isBuiltin ? '（内置）' : ''}` : '—'
                }}
              </dd>
            </div>
          </dl>
          <FormField label="资源清单地址" for-id="settings-ota-url">
            <TextField
              id="settings-ota-url"
              v-model="otaManifestUrl"
              placeholder="https://example.com/guanli-ota/latest.json"
              :maxlength="300"
            />
          </FormField>
          <p
            v-if="otaError"
            role="alert"
            class="rounded-xl bg-destructive/10 px-3 py-2 text-xs leading-relaxed text-destructive"
          >
            {{ otaError }}
          </p>
          <div
            v-if="otaCheckResult?.status === 'available'"
            class="rounded-xl bg-secondary px-3 py-2.5 text-xs leading-relaxed"
          >
            <p class="font-medium">发现新版本 {{ otaCheckResult.manifest.version }}</p>
            <p v-if="otaCheckResult.manifest.notes" class="mt-1 text-muted-foreground">
              {{ otaCheckResult.manifest.notes }}
            </p>
            <p class="mt-1 text-muted-foreground">
              当前版本 {{ otaCheckResult.currentVersion }}，获取后会自动重启应用。
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              class="min-h-11 flex-1 rounded-xl bg-secondary px-4 text-sm font-medium text-secondary-foreground active:bg-secondary/70 disabled:opacity-50"
              :disabled="otaChecking || otaInstalling"
              @click="void checkForNewVersion()"
            >
              {{ otaChecking ? '检查中…' : '检查新版本' }}
            </button>
            <button
              v-if="otaCheckResult?.status === 'available'"
              type="button"
              class="min-h-11 flex-1 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground active:bg-brand-strong disabled:opacity-50"
              :disabled="otaInstalling"
              @click="void installNewVersion()"
            >
              {{ otaInstalling ? '获取中…' : '获取并重启' }}
            </button>
          </div>
          <p class="text-xs leading-relaxed text-muted-foreground">
            地址留空则关闭自动检查；自动检查到的新版本会在下次启动时生效。资源清单与资源包需托管在
            HTTPS 上且位于同一目录。
          </p>
        </section>

        <!-- ZIP 备份 -->
        <section
          aria-labelledby="settings-backup-heading"
          class="flex flex-col gap-3 rounded-2xl bg-surface p-4"
        >
          <div>
            <h2 id="settings-backup-heading" class="text-sm font-semibold">ZIP 导出 / 导入</h2>
            <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              导出包含全部演出、艺人、枚举、设置与图片的 ZIP
              备份；导入支持合并或覆盖，不依赖任何数据源。
            </p>
          </div>
          <input
            ref="importInput"
            type="file"
            accept="application/zip,.zip"
            aria-label="选择 ZIP 备份文件"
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
              {{ exporting ? '导出中…' : '导出 ZIP 备份' }}
            </button>
            <button
              type="button"
              class="min-h-11 flex-1 rounded-xl bg-secondary px-4 text-sm font-medium text-secondary-foreground active:bg-secondary/70 disabled:opacity-50"
              :disabled="importing"
              @click="chooseImportFile"
            >
              {{ importing ? '导入中…' : '导入 ZIP 备份' }}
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
              配置新建 / 编辑页与详情页展示的字段及顺序
            </span>
          </span>
          <AppIcon name="chevron-right" class="shrink-0 text-xs text-muted-foreground" />
        </RouterLink>

        <!-- 关于 -->
        <section
          aria-labelledby="settings-about-heading"
          class="flex flex-col gap-2 rounded-2xl bg-surface p-4"
        >
          <h2 id="settings-about-heading" class="text-sm font-semibold">关于观历</h2>
          <p class="text-xs leading-relaxed text-muted-foreground">
            版本 {{ APP_VERSION }}（一期）。个人观演记录工具：记录看过的每一场演出、歌单与感受。
          </p>
          <p class="text-xs leading-relaxed text-muted-foreground">
            数据与隐私：数据默认只保存在本机浏览器。WebDAV
            应用密码也保存在本机（不进入系统钥匙串），请仅在可信设备上使用并开启
            HTTPS；一期不启用端到端加密，网盘服务商可见同步内容。
          </p>
          <p class="text-xs leading-relaxed text-muted-foreground">
            同步限制：同一场演出在两台设备同时修改时，较早的一次修改可能被覆盖（不影响本地其他数据）。
          </p>
          <p class="text-xs leading-relaxed text-muted-foreground">
            安装到桌面：通过浏览器菜单选择「添加到主屏幕」可离线使用；Chromium
            浏览器也可点击下方按钮安装。
          </p>
          <button
            v-if="canInstall"
            type="button"
            class="min-h-11 w-full rounded-xl bg-secondary px-4 text-sm font-medium text-secondary-foreground active:bg-secondary/70"
            @click="void triggerInstall()"
          >
            安装到桌面
          </button>
          <p v-else-if="installed" class="text-xs font-medium text-primary">已安装到桌面</p>
        </section>
      </template>
    </main>

    <!-- 导入方式选择 -->
    <BottomSheet
      v-model:open="importSheetOpen"
      title="导入 ZIP 备份"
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
                ? '覆盖：清空本机现有演出、艺人、枚举、设置与图片后导入备份内容，需要再次确认。'
                : '合并：按 id 与更新时间合并，本机较新的记录与备份中较新的记录都会保留。'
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
      message="覆盖导入会清空本机现有全部演出、歌单、枚举、设置与图片，然后载入备份内容，且无法撤销。确定继续吗？"
      confirm-text="清空并导入"
      destructive
      :loading="importing"
      @confirm="onReplaceConfirmed"
    />
  </div>
</template>
