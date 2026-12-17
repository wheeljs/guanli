import { Capacitor } from '@capacitor/core'
import { CapacitorUpdater } from '@capgo/capacitor-updater'
import { WebDavHttp } from 'capacitor-webdav-http'

export const OTA_MANIFEST_STORAGE_KEY = 'guanli:ota-manifest-url'
const OTA_PENDING_VERSION_KEY = 'guanli:ota-pending-version'
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i

export interface OtaManifest {
  version: string
  url: string
  checksum: string
  notes?: string
  publishedAt?: string
  minNativeVersion?: string
}

export interface OtaInfo {
  nativeVersion: string
  bundleVersion: string
  isBuiltin: boolean
}

export type OtaCheckStatus = 'up-to-date' | 'available' | 'blocked'

export interface OtaCheckResult {
  status: OtaCheckStatus
  manifest: OtaManifest
  bundleUrl: string
  currentVersion: string
  nativeVersion: string
  message: string | null
}

export interface OtaBundle {
  id: string
  version: string
}

export interface OtaUpdaterDeps {
  isNativePlatform: () => boolean
  fetchJson: (url: string) => Promise<unknown>
  current: () => Promise<{ bundle: { id: string; version: string }; native: string }>
  download: (options: { url: string; version: string; checksum: string }) => Promise<OtaBundle>
  next: (options: { id: string }) => Promise<unknown>
  set: (options: { id: string }) => Promise<unknown>
}

function decodeBase64(value: string): Uint8Array {
  if (!value) {
    return new Uint8Array()
  }
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

async function fetchJsonNative(url: string): Promise<unknown> {
  let response
  try {
    response = await WebDavHttp.request({
      url,
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
  } catch (error) {
    const detail = error instanceof Error && error.message ? `：${error.message}` : ''
    throw new Error(`获取资源清单失败${detail}`, { cause: error })
  }
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`获取资源清单失败（HTTP ${response.status}）`)
  }
  const text = new TextDecoder().decode(decodeBase64(response.body)).replace(/^\uFEFF/, '')
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new Error('资源清单不是有效的 JSON')
  }
}

const defaultDeps: OtaUpdaterDeps = {
  isNativePlatform: () => Capacitor.isNativePlatform(),
  fetchJson: fetchJsonNative,
  current: async () => {
    const result = await CapacitorUpdater.current()
    return {
      bundle: { id: result.bundle.id, version: result.bundle.version },
      native: result.native,
    }
  },
  download: async (options) => {
    const bundle = await CapacitorUpdater.download(options)
    return { id: bundle.id, version: bundle.version }
  },
  next: (options) => CapacitorUpdater.next(options),
  set: (options) => CapacitorUpdater.set(options),
}

function assertHttpsUrl(value: string, label: string): URL {
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new Error(`${label}不是有效的 URL`)
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`${label}必须使用 HTTPS`)
  }
  return parsed
}

export function parseOtaManifest(raw: unknown): OtaManifest {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('资源清单格式不正确')
  }
  const record = raw as Record<string, unknown>
  const version = typeof record.version === 'string' ? record.version.trim() : ''
  if (!version) {
    throw new Error('资源清单缺少版本号')
  }
  const url = typeof record.url === 'string' ? record.url.trim() : ''
  if (!url) {
    throw new Error('资源清单缺少资源包地址')
  }
  const checksum = typeof record.checksum === 'string' ? record.checksum.trim().toLowerCase() : ''
  if (!SHA256_HEX_RE.test(checksum)) {
    throw new Error('资源清单的 checksum 必须是 SHA-256 十六进制字符串')
  }
  const notes = typeof record.notes === 'string' ? record.notes.trim() : ''
  const publishedAt = typeof record.publishedAt === 'string' ? record.publishedAt.trim() : ''
  const minNativeVersion =
    typeof record.minNativeVersion === 'string' ? record.minNativeVersion.trim() : ''
  return {
    version,
    url,
    checksum,
    ...(notes ? { notes } : {}),
    ...(publishedAt ? { publishedAt } : {}),
    ...(minNativeVersion ? { minNativeVersion } : {}),
  }
}

export function resolveOtaBundleUrl(bundleUrl: string, manifestUrl: string): string {
  const manifest = assertHttpsUrl(manifestUrl, '资源清单地址')
  const resolved = new URL(bundleUrl, manifest)
  if (resolved.protocol !== 'https:') {
    throw new Error('资源包地址必须使用 HTTPS')
  }
  return resolved.href
}

function numericVersionParts(value: string): number[] | null {
  const core = (value.trim().split('-')[0] ?? '').split('+')[0] ?? ''
  if (!core) {
    return null
  }
  const parts = core.split('.')
  if (!parts.every((part) => /^\d+$/.test(part))) {
    return null
  }
  return parts.map((part) => Number(part))
}

export function compareOtaVersion(left: string, right: string): number {
  const leftParts = numericVersionParts(left)
  const rightParts = numericVersionParts(right)
  if (leftParts && rightParts) {
    const length = Math.max(leftParts.length, rightParts.length)
    for (let index = 0; index < length; index += 1) {
      const a = leftParts[index] ?? 0
      const b = rightParts[index] ?? 0
      if (a !== b) {
        return a > b ? 1 : -1
      }
    }
    return 0
  }
  if (leftParts) {
    return 1
  }
  if (rightParts) {
    return -1
  }
  return left.localeCompare(right)
}

export function readOtaManifestUrl(): string {
  try {
    const stored = localStorage.getItem(OTA_MANIFEST_STORAGE_KEY)
    if (stored !== null) {
      return stored.trim()
    }
  } catch {
    // localStorage 不可用时退回构建期默认地址
  }
  return (import.meta.env.VITE_OTA_MANIFEST_URL ?? '').trim()
}

export function saveOtaManifestUrl(value: string): void {
  try {
    const trimmed = value.trim()
    if (trimmed) {
      localStorage.setItem(OTA_MANIFEST_STORAGE_KEY, trimmed)
    } else {
      localStorage.removeItem(OTA_MANIFEST_STORAGE_KEY)
    }
  } catch {
    // 忽略持久化失败，仅本次会话生效
  }
}

function readPendingOtaVersion(): string {
  try {
    return localStorage.getItem(OTA_PENDING_VERSION_KEY) ?? ''
  } catch {
    return ''
  }
}

function writePendingOtaVersion(version: string): void {
  try {
    localStorage.setItem(OTA_PENDING_VERSION_KEY, version)
  } catch {
    // 忽略持久化失败
  }
}

function clearPendingOtaVersion(): void {
  try {
    localStorage.removeItem(OTA_PENDING_VERSION_KEY)
  } catch {
    // 忽略清理失败
  }
}

export async function getOtaInfo(deps: OtaUpdaterDeps = defaultDeps): Promise<OtaInfo> {
  if (!deps.isNativePlatform()) {
    throw new Error('仅移动端 App 支持页面资源热更新')
  }
  const current = await deps.current()
  const bundleVersion = current.bundle.version || current.native
  if (readPendingOtaVersion() === bundleVersion) {
    clearPendingOtaVersion()
  }
  return {
    nativeVersion: current.native,
    bundleVersion,
    isBuiltin: current.bundle.id === 'builtin',
  }
}

export async function checkOtaUpdate(
  manifestUrl?: string,
  deps: OtaUpdaterDeps = defaultDeps,
): Promise<OtaCheckResult> {
  if (!deps.isNativePlatform()) {
    throw new Error('仅移动端 App 支持页面资源热更新')
  }
  const url = (manifestUrl ?? readOtaManifestUrl()).trim()
  if (!url) {
    throw new Error('请先填写资源清单地址')
  }
  const manifestUrlObj = assertHttpsUrl(url, '资源清单地址')
  const manifest = parseOtaManifest(await deps.fetchJson(manifestUrlObj.href))
  const bundleUrl = resolveOtaBundleUrl(manifest.url, manifestUrlObj.href)
  const current = await deps.current()
  const currentVersion = current.bundle.version || current.native
  if (
    manifest.minNativeVersion &&
    compareOtaVersion(current.native, manifest.minNativeVersion) < 0
  ) {
    return {
      status: 'blocked',
      manifest,
      bundleUrl,
      currentVersion,
      nativeVersion: current.native,
      message: `需要先将原生 App 升级到 ${manifest.minNativeVersion}`,
    }
  }
  const available = compareOtaVersion(manifest.version, currentVersion) > 0
  return {
    status: available ? 'available' : 'up-to-date',
    manifest,
    bundleUrl,
    currentVersion,
    nativeVersion: current.native,
    message: available ? null : '已是最新版本',
  }
}

export function downloadOtaUpdate(
  check: OtaCheckResult,
  deps: OtaUpdaterDeps = defaultDeps,
): Promise<OtaBundle> {
  if (check.status !== 'available') {
    return Promise.reject(new Error('当前没有可获取的新版本'))
  }
  return deps.download({
    url: check.bundleUrl,
    version: check.manifest.version,
    checksum: check.manifest.checksum,
  })
}

/** 立即切换并重启（设置页手动更新使用） */
export async function installOtaUpdate(
  check: OtaCheckResult,
  deps: OtaUpdaterDeps = defaultDeps,
): Promise<OtaBundle> {
  const bundle = await downloadOtaUpdate(check, deps)
  await deps.set({ id: bundle.id })
  return bundle
}

/** 下载并排队，应用进入后台或下次冷启动时生效（自动检查使用） */
export async function stageOtaUpdate(
  check: OtaCheckResult,
  deps: OtaUpdaterDeps = defaultDeps,
): Promise<OtaBundle> {
  const bundle = await downloadOtaUpdate(check, deps)
  await deps.next({ id: bundle.id })
  writePendingOtaVersion(check.manifest.version)
  return bundle
}

let autoCheckInFlight: Promise<boolean> | null = null

/** 自动检查并暂存新版本；失败/未配置时静默返回 false */
export function autoCheckOtaUpdate(deps: OtaUpdaterDeps = defaultDeps): Promise<boolean> {
  if (!deps.isNativePlatform()) {
    return Promise.resolve(false)
  }
  if (autoCheckInFlight) {
    return autoCheckInFlight
  }
  const task = (async () => {
    const url = readOtaManifestUrl()
    if (!url) {
      return false
    }
    try {
      const current = await deps.current()
      const currentVersion = current.bundle.version || current.native
      if (readPendingOtaVersion() === currentVersion) {
        clearPendingOtaVersion()
      }
      const check = await checkOtaUpdate(url, deps)
      if (check.status !== 'available') {
        return false
      }
      if (readPendingOtaVersion() === check.manifest.version) {
        return false
      }
      await stageOtaUpdate(check, deps)
      return true
    } catch {
      return false
    }
  })()
  autoCheckInFlight = task
  void task.finally(() => {
    if (autoCheckInFlight === task) {
      autoCheckInFlight = null
    }
  })
  return task
}
