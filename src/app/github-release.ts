import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { WebDavHttp } from 'capacitor-webdav-http'

/** 分发仓库（monorepo）：发布 Release 时使用 concert-history-v* tag */
export const GITHUB_REPO = 'wheeljs/awesome'
export const RELEASE_TAG_PREFIX = 'concert-history-v'
export const GITHUB_RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=30`
export const GITHUB_RELEASES_PAGE = `https://github.com/${GITHUB_REPO}/releases`

export interface GithubRelease {
  tag: string
  version: string
  name: string
  notes: string
  publishedAt: string
  pageUrl: string
  apkUrl: string | null
  apkName: string | null
}

export interface GithubUpdateInfo {
  currentVersion: string
  latest: GithubRelease | null
  status: 'available' | 'up-to-date'
}

export interface GithubReleaseDeps {
  isSupported: () => boolean
  fetchJson: (url: string) => Promise<unknown>
  getCurrentVersion: () => Promise<string>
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

async function fetchJsonDefault(url: string): Promise<unknown> {
  const headers = { Accept: 'application/vnd.github+json' }
  if (Capacitor.isNativePlatform()) {
    const response = await WebDavHttp.request({ url, method: 'GET', headers })
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`GitHub 请求失败（HTTP ${response.status}）`)
    }
    const text = new TextDecoder().decode(decodeBase64(response.body)).replace(/^\uFEFF/, '')
    return JSON.parse(text) as unknown
  }
  const response = await fetch(url, { headers })
  if (!response.ok) {
    throw new Error(`GitHub 请求失败（HTTP ${response.status}）`)
  }
  return (await response.json()) as unknown
}

const defaultDeps: GithubReleaseDeps = {
  isSupported: () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android',
  fetchJson: fetchJsonDefault,
  getCurrentVersion: async () => {
    const info = await CapacitorApp.getInfo()
    return info.version
  },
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

export function compareVersions(left: string, right: string): number {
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

export function parseReleaseVersion(tag: string): string {
  if (!tag.startsWith(RELEASE_TAG_PREFIX)) {
    return ''
  }
  return tag.slice(RELEASE_TAG_PREFIX.length).trim()
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null
  }
  return value as Record<string, unknown>
}

export function parseGithubReleases(raw: unknown): GithubRelease[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const releases: GithubRelease[] = []
  for (const entry of raw) {
    const record = asRecord(entry)
    if (!record) {
      continue
    }
    if (record.draft === true || record.prerelease === true) {
      continue
    }
    const tag = typeof record.tag_name === 'string' ? record.tag_name.trim() : ''
    const version = parseReleaseVersion(tag)
    if (!tag || !version) {
      continue
    }
    const assets = Array.isArray(record.assets) ? record.assets : []
    let apkUrl: string | null = null
    let apkName: string | null = null
    for (const assetEntry of assets) {
      const asset = asRecord(assetEntry)
      if (!asset) {
        continue
      }
      const name = typeof asset.name === 'string' ? asset.name : ''
      const url = typeof asset.browser_download_url === 'string' ? asset.browser_download_url : ''
      if (name.endsWith('.apk') && url) {
        apkUrl = url
        apkName = name
        break
      }
    }
    releases.push({
      tag,
      version,
      name: typeof record.name === 'string' ? record.name.trim() : '',
      notes: typeof record.body === 'string' ? record.body.trim() : '',
      publishedAt: typeof record.published_at === 'string' ? record.published_at : '',
      pageUrl: typeof record.html_url === 'string' ? record.html_url : GITHUB_RELEASES_PAGE,
      apkUrl,
      apkName,
    })
  }
  return releases
}

export async function checkGithubUpdate(
  deps: GithubReleaseDeps = defaultDeps,
): Promise<GithubUpdateInfo> {
  if (!deps.isSupported()) {
    throw new Error('仅 Android App 支持从 GitHub Releases 检查更新')
  }
  const rawVersion = (await deps.getCurrentVersion()).trim()
  const currentVersion = rawVersion || '0.0.0'
  const releases = parseGithubReleases(await deps.fetchJson(GITHUB_RELEASES_API))
  const latest = releases.find((release) => release.apkUrl !== null) ?? null
  if (!latest) {
    return { currentVersion, latest: null, status: 'up-to-date' }
  }
  const available = compareVersions(latest.version, currentVersion) > 0
  return {
    currentVersion,
    latest,
    status: available ? 'available' : 'up-to-date',
  }
}
