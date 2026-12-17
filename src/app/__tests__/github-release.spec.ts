import { describe, expect, it, vi } from 'vitest'

import {
  GITHUB_RELEASES_API,
  RELEASE_TAG_PREFIX,
  checkGithubUpdate,
  compareVersions,
  parseGithubReleases,
  parseReleaseVersion,
  type GithubReleaseDeps,
} from '@/app/github-release'

const releasesPayload = [
  {
    tag_name: `${RELEASE_TAG_PREFIX}1.0.3`,
    name: '观历 1.0.3',
    body: '修复问题',
    draft: false,
    prerelease: false,
    published_at: '2026-12-18T10:00:00Z',
    html_url: 'https://github.com/wheeljs/awesome/releases/tag/concert-history-v1.0.3',
    assets: [
      {
        name: 'guanli-android-1.0.3.apk',
        browser_download_url:
          'https://github.com/wheeljs/awesome/releases/download/concert-history-v1.0.3/guanli-android-1.0.3.apk',
      },
    ],
  },
  {
    tag_name: `${RELEASE_TAG_PREFIX}1.0.2`,
    name: '观历 1.0.2',
    body: '',
    draft: false,
    prerelease: false,
    published_at: '2026-12-17T10:00:00Z',
    html_url: 'https://github.com/wheeljs/awesome/releases/tag/concert-history-v1.0.2',
    assets: [],
  },
  {
    tag_name: 'other-project-v9.0.0',
    draft: false,
    prerelease: false,
    assets: [],
  },
  {
    tag_name: `${RELEASE_TAG_PREFIX}1.0.4`,
    draft: true,
    assets: [],
  },
  {
    tag_name: `${RELEASE_TAG_PREFIX}1.0.5`,
    prerelease: true,
    assets: [],
  },
]

function makeDeps(overrides: Partial<GithubReleaseDeps> = {}): GithubReleaseDeps {
  return {
    isSupported: () => true,
    fetchJson: vi.fn().mockResolvedValue(releasesPayload),
    getCurrentVersion: vi.fn().mockResolvedValue('1.0.2'),
    ...overrides,
  }
}

describe('github-release', () => {
  it('版本号按数字段比较', () => {
    expect(compareVersions('1.0.10', '1.0.2')).toBe(1)
    expect(compareVersions('1.0.2', '1.0.2')).toBe(0)
    expect(compareVersions('1.0.2', '1.0.3')).toBe(-1)
    expect(compareVersions('1.0.2-beta.1', '1.0.2')).toBe(0)
  })

  it('从 tag 中解析版本号', () => {
    expect(parseReleaseVersion('concert-history-v1.0.3')).toBe('1.0.3')
    expect(parseReleaseVersion('v1.0.3')).toBe('')
    expect(parseReleaseVersion('other-project-v1.0.0')).toBe('')
  })

  it('过滤 draft / prerelease / 非本项目的 Release，并挑选 APK 资产', () => {
    const releases = parseGithubReleases(releasesPayload)
    expect(releases.map((release) => release.version)).toEqual(['1.0.3', '1.0.2'])
    expect(releases[0]).toMatchObject({
      tag: 'concert-history-v1.0.3',
      version: '1.0.3',
      name: '观历 1.0.3',
      notes: '修复问题',
      apkName: 'guanli-android-1.0.3.apk',
    })
    expect(releases[0]?.apkUrl).toContain('/guanli-android-1.0.3.apk')
    expect(releases[1]?.apkUrl).toBeNull()
    expect(parseGithubReleases(null)).toEqual([])
  })

  it('检查更新：有新版 / 已最新 / 无可用 Release', async () => {
    const deps = makeDeps()
    const available = await checkGithubUpdate(deps)
    expect(available.status).toBe('available')
    expect(available.currentVersion).toBe('1.0.2')
    expect(available.latest?.version).toBe('1.0.3')
    expect(deps.fetchJson).toHaveBeenCalledWith(GITHUB_RELEASES_API)

    const latest = makeDeps({ getCurrentVersion: vi.fn().mockResolvedValue('1.0.3') })
    expect((await checkGithubUpdate(latest)).status).toBe('up-to-date')

    const none = makeDeps({ fetchJson: vi.fn().mockResolvedValue([]) })
    const empty = await checkGithubUpdate(none)
    expect(empty.status).toBe('up-to-date')
    expect(empty.latest).toBeNull()
  })

  it('仅 Android 原生环境支持检查更新', async () => {
    await expect(checkGithubUpdate(makeDeps({ isSupported: () => false }))).rejects.toThrow(
      '仅 Android',
    )
  })
})
