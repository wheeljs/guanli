import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  OTA_MANIFEST_STORAGE_KEY,
  autoCheckOtaUpdate,
  checkOtaUpdate,
  compareOtaVersion,
  getOtaInfo,
  installOtaUpdate,
  parseOtaManifest,
  readOtaManifestUrl,
  resolveOtaBundleUrl,
  saveOtaManifestUrl,
  type OtaUpdaterDeps,
} from '@/app/ota-update'

const manifest = {
  version: '2026.12.18.1',
  url: 'guanli-web-2026.12.18.1.zip',
  checksum: 'a'.repeat(64),
  notes: '修复若干问题',
}

function makeDeps(overrides: Partial<OtaUpdaterDeps> = {}): OtaUpdaterDeps {
  return {
    isNativePlatform: () => true,
    fetchJson: vi.fn().mockResolvedValue(manifest),
    current: vi.fn().mockResolvedValue({
      bundle: { id: 'builtin', version: '1.0.0' },
      native: '1.0.0',
    }),
    download: vi.fn().mockResolvedValue({ id: 'bundle-1', version: manifest.version }),
    next: vi.fn().mockResolvedValue(undefined),
    set: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  }
}

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('ota-update', () => {
  it('版本比较按数字段处理，缺省段按 0', () => {
    expect(compareOtaVersion('1.2.0', '1.10.0')).toBe(-1)
    expect(compareOtaVersion('2026.12.18.1', '2026.12.17.235959')).toBe(1)
    expect(compareOtaVersion('1.0', '1.0.0')).toBe(0)
    expect(compareOtaVersion('1.2.0-beta.1', '1.2.0')).toBe(0)
    expect(compareOtaVersion('2.0.0', '1.9.9')).toBe(1)
  })

  it('解析清单并校验必要字段', () => {
    expect(parseOtaManifest(manifest)).toEqual(manifest)
    expect(() => parseOtaManifest(null)).toThrow('格式不正确')
    expect(() => parseOtaManifest({ ...manifest, version: '' })).toThrow('版本号')
    expect(() => parseOtaManifest({ ...manifest, url: '' })).toThrow('资源包地址')
    expect(() => parseOtaManifest({ ...manifest, checksum: 'abc' })).toThrow('SHA-256')
  })

  it('解析资源包地址：支持相对路径与绝对地址，必须 HTTPS', () => {
    expect(
      resolveOtaBundleUrl('guanli-web.zip', 'https://ota.example.com/guanli/latest.json'),
    ).toBe('https://ota.example.com/guanli/guanli-web.zip')
    expect(
      resolveOtaBundleUrl(
        'https://cdn.example.com/dist.zip',
        'https://ota.example.com/guanli/latest.json',
      ),
    ).toBe('https://cdn.example.com/dist.zip')
    expect(() =>
      resolveOtaBundleUrl('http://cdn.example.com/dist.zip', 'https://ota.example.com/latest.json'),
    ).toThrow('HTTPS')
    expect(() => resolveOtaBundleUrl('dist.zip', 'http://ota.example.com/latest.json')).toThrow(
      'HTTPS',
    )
  })

  it('检查更新：可更新、已最新、原生版本不满足', async () => {
    const deps = makeDeps()
    const result = await checkOtaUpdate('https://ota.example.com/latest.json', deps)
    expect(result.status).toBe('available')
    expect(result.bundleUrl).toBe('https://ota.example.com/guanli-web-2026.12.18.1.zip')
    expect(result.currentVersion).toBe('1.0.0')
    expect(deps.fetchJson).toHaveBeenCalledWith('https://ota.example.com/latest.json')

    const same = makeDeps({
      fetchJson: vi.fn().mockResolvedValue({ ...manifest, version: '1.0.0' }),
    })
    expect((await checkOtaUpdate('https://ota.example.com/latest.json', same)).status).toBe(
      'up-to-date',
    )

    const blocked = makeDeps({
      fetchJson: vi.fn().mockResolvedValue({ ...manifest, minNativeVersion: '2.0.0' }),
    })
    const blockedResult = await checkOtaUpdate('https://ota.example.com/latest.json', blocked)
    expect(blockedResult.status).toBe('blocked')
    expect(blockedResult.message).toContain('2.0.0')
  })

  it('非原生环境、空地址与非 HTTPS 地址报错', async () => {
    await expect(
      checkOtaUpdate(
        'https://ota.example.com/latest.json',
        makeDeps({ isNativePlatform: () => false }),
      ),
    ).rejects.toThrow('仅移动端')
    await expect(checkOtaUpdate('   ', makeDeps())).rejects.toThrow('资源清单地址')
    await expect(checkOtaUpdate('http://ota.example.com/latest.json', makeDeps())).rejects.toThrow(
      'HTTPS',
    )
  })

  it('读取当前版本信息', async () => {
    const deps = makeDeps()
    expect(await getOtaInfo(deps)).toEqual({
      nativeVersion: '1.0.0',
      bundleVersion: '1.0.0',
      isBuiltin: true,
    })
    const updated = makeDeps({
      current: vi.fn().mockResolvedValue({
        bundle: { id: 'bundle-1', version: manifest.version },
        native: '1.0.0',
      }),
    })
    expect(await getOtaInfo(updated)).toEqual({
      nativeVersion: '1.0.0',
      bundleVersion: manifest.version,
      isBuiltin: false,
    })
  })

  it('立即安装调用 download + set，自动更新调用 download + next 并避免重复下载', async () => {
    const deps = makeDeps()
    const result = await checkOtaUpdate('https://ota.example.com/latest.json', deps)
    await installOtaUpdate(result, deps)
    expect(deps.download).toHaveBeenCalledWith({
      url: 'https://ota.example.com/guanli-web-2026.12.18.1.zip',
      version: manifest.version,
      checksum: manifest.checksum,
    })
    expect(deps.set).toHaveBeenCalledWith({ id: 'bundle-1' })

    saveOtaManifestUrl('https://ota.example.com/latest.json')
    const autoDeps = makeDeps()
    expect(await autoCheckOtaUpdate(autoDeps)).toBe(true)
    expect(autoDeps.download).toHaveBeenCalledTimes(1)
    expect(autoDeps.next).toHaveBeenCalledWith({ id: 'bundle-1' })

    const secondDeps = makeDeps()
    expect(await autoCheckOtaUpdate(secondDeps)).toBe(false)
    expect(secondDeps.download).not.toHaveBeenCalled()
  })

  it('读写清单地址并支持清空', () => {
    expect(readOtaManifestUrl()).toBe('')
    saveOtaManifestUrl(' https://ota.example.com/latest.json ')
    expect(localStorage.getItem(OTA_MANIFEST_STORAGE_KEY)).toBe(
      'https://ota.example.com/latest.json',
    )
    expect(readOtaManifestUrl()).toBe('https://ota.example.com/latest.json')
    saveOtaManifestUrl('')
    expect(localStorage.getItem(OTA_MANIFEST_STORAGE_KEY)).toBeNull()
    expect(readOtaManifestUrl()).toBe('')
  })
})
