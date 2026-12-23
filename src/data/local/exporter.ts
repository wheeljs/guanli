import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate'

import { AppError } from '@/data/ports/errors'
import { remapChipBarSeededStatuses } from '@/data/sync/enum-dedupe'
import { mergeSnapshots, type SnapshotCollections } from '@/data/sync/merge'
import {
  SCHEMA_VERSION,
  manifestSettingsToSettings,
  settingsToManifestSettings,
  validateManifest,
  type SyncManifest,
} from '@/data/sync/manifest'
import { dedupeStoredSeededEnums, ensureBuiltinEnums } from './seed'
import { createDefaultSettings, LocalSettingsRepository } from './settings-repository'
import { getOrCreateDeviceId, getSyncStateValue, getTombstones } from './sync-state'
import type { AppDatabase, BlobRow } from './db'
import type { Artist, EnumItem, MediaMeta, Show } from '@/domain/types'
import type { CatalogExporter, ImportMode, ImportResult } from '@/data/ports/export'
import type { DictService } from '@/data/ports/dict'

export interface LocalCatalogExporterOptions {
  now?: () => string
  /** 导入完成后回调（例如通知 UI 刷新列表） */
  onDataChanged?: () => void | Promise<void>
  /** 写入提交后回调（用于跨标签页数据变更通知） */
  onWrite?: () => void
}

function bytesToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

function indexById<T extends { id: string }>(items: readonly T[]): Record<string, T> {
  const result: Record<string, T> = {}
  for (const item of items) {
    result[item.id] = item
  }
  return result
}

function indexByHash(items: readonly MediaMeta[]): Record<string, MediaMeta> {
  const result: Record<string, MediaMeta> = {}
  for (const item of items) {
    result[item.hash] = item
  }
  return result
}

interface ImportedBlob {
  hash: string
  bytes: Uint8Array
}

export class LocalCatalogExporter implements CatalogExporter {
  private readonly db: AppDatabase
  private readonly dict: DictService
  private readonly now: () => string
  private readonly onDataChanged?: () => void | Promise<void>
  private readonly onWrite?: () => void

  constructor(db: AppDatabase, dict: DictService, options: LocalCatalogExporterOptions = {}) {
    this.db = db
    this.dict = dict
    this.now = options.now ?? (() => new Date().toISOString())
    this.onDataChanged = options.onDataChanged
    this.onWrite = options.onWrite
  }

  async exportZip(): Promise<Blob> {
    const [
      shows,
      artists,
      enums,
      mediaRows,
      settings,
      tombstones,
      blobs,
      deviceId,
      settingsUpdatedAt,
    ] = await Promise.all([
      this.db.shows.toArray(),
      this.db.artists.toArray(),
      this.db.enums.toArray(),
      this.db.media.toArray(),
      new LocalSettingsRepository(this.db).get(),
      getTombstones(this.db),
      this.db.blobs.toArray(),
      getOrCreateDeviceId(this.db),
      getSyncStateValue<string>(this.db, 'settingsUpdatedAt'),
    ])

    const manifest: SyncManifest = {
      schemaVersion: SCHEMA_VERSION,
      generatedBy: deviceId,
      generatedAt: this.now(),
      shows: indexById(shows),
      artists: indexById(artists),
      enums: indexById(enums),
      media: indexByHash(mediaRows),
      settings: settingsToManifestSettings(settings),
      tombstones,
      ...(typeof settingsUpdatedAt === 'string' && settingsUpdatedAt ? { settingsUpdatedAt } : {}),
    }

    const files: Zippable = {
      'manifest.json': [strToU8(JSON.stringify(manifest)), { level: 6 }],
    }
    for (const row of blobs) {
      files[`blobs/${row.hash}`] = [new Uint8Array(row.data), { level: 0 }]
    }
    const zipped = zipSync(files)
    return new Blob([bytesToArrayBuffer(zipped)], { type: 'application/zip' })
  }

  async importZip(file: Blob, mode: ImportMode): Promise<ImportResult> {
    let entries: Record<string, Uint8Array>
    try {
      entries = unzipSync(new Uint8Array(await file.arrayBuffer()))
    } catch {
      throw new AppError('validation', '无法读取 ZIP 文件，请确认文件未损坏')
    }

    const manifestBytes = entries['manifest.json']
    if (!manifestBytes) {
      throw new AppError('validation', '备份文件中缺少 manifest.json')
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(strFromU8(manifestBytes))
    } catch {
      throw new AppError('validation', 'manifest.json 不是有效的 JSON')
    }
    const manifest = validateManifest(parsed)

    const blobs: ImportedBlob[] = []
    for (const [path, data] of Object.entries(entries)) {
      if (!path.startsWith('blobs/')) {
        continue
      }
      const hash = path.slice('blobs/'.length)
      if (!hash) {
        continue
      }
      blobs.push({ hash, bytes: data })
    }

    const result =
      mode === 'replace'
        ? await this.importReplace(manifest, blobs)
        : await this.importMerge(manifest, blobs)

    await this.dict.preload()
    this.onWrite?.()
    await this.onDataChanged?.()
    return result
  }

  private async importReplace(
    manifest: SyncManifest,
    blobs: readonly ImportedBlob[],
  ): Promise<ImportResult> {
    const metaRows = Object.values(manifest.media)
    const blobRows: BlobRow[] = []
    for (const blob of blobs) {
      if (!manifest.media[blob.hash]) {
        continue
      }
      blobRows.push({
        hash: blob.hash,
        data: bytesToArrayBuffer(blob.bytes),
      })
    }
    const settings = manifestSettingsToSettings(manifest.settings, createDefaultSettings())

    await this.db.transaction(
      'rw',
      [
        this.db.shows,
        this.db.artists,
        this.db.enums,
        this.db.media,
        this.db.blobs,
        this.db.settings,
        this.db.syncState,
      ],
      async () => {
        await Promise.all([
          this.db.shows.clear(),
          this.db.artists.clear(),
          this.db.enums.clear(),
          this.db.media.clear(),
          this.db.blobs.clear(),
          this.db.settings.clear(),
        ])
        const tombstoneKeys = await this.db.syncState
          .where('key')
          .startsWith('tombstone:')
          .primaryKeys()
        if (tombstoneKeys.length > 0) {
          await this.db.syncState.bulkDelete(tombstoneKeys)
        }

        await this.db.shows.bulkPut(Object.values(manifest.shows))
        await this.db.artists.bulkPut(Object.values(manifest.artists))
        await this.db.enums.bulkPut(Object.values(manifest.enums))
        await this.db.media.bulkPut(metaRows)
        await this.db.blobs.bulkPut(blobRows)
        await this.db.settings.put({ ...settings, key: 'app' })
        if (manifest.settingsUpdatedAt) {
          await this.db.syncState.put({
            key: 'settingsUpdatedAt',
            value: manifest.settingsUpdatedAt,
          })
        }
        for (const [id, purgedAt] of Object.entries(manifest.tombstones)) {
          await this.db.syncState.put({ key: `tombstone:${id}`, value: purgedAt })
        }
      },
    )

    if (Object.keys(manifest.enums).length === 0) {
      await ensureBuiltinEnums(this.db)
    }
    await dedupeStoredSeededEnums(this.db)

    return {
      mode: 'replace',
      shows: Object.keys(manifest.shows).length,
      artists: Object.keys(manifest.artists).length,
      enums: Object.keys(manifest.enums).length,
      blobs: blobRows.length,
    }
  }

  private async importMerge(
    manifest: SyncManifest,
    blobs: readonly ImportedBlob[],
  ): Promise<ImportResult> {
    const [shows, artists, enums, mediaRows, tombstones, deviceId, localSettingsUpdatedAt] =
      await Promise.all([
        this.db.shows.toArray(),
        this.db.artists.toArray(),
        this.db.enums.toArray(),
        this.db.media.toArray(),
        getTombstones(this.db),
        getOrCreateDeviceId(this.db),
        getSyncStateValue<string>(this.db, 'settingsUpdatedAt'),
      ])

    const local: SnapshotCollections & { deviceId: string } = {
      shows: indexById<Show>(shows),
      artists: indexById<Artist>(artists),
      enums: indexById<EnumItem>(enums),
      media: indexByHash(mediaRows),
      tombstones,
      deviceId,
    }
    const remote = {
      shows: manifest.shows,
      artists: manifest.artists,
      enums: manifest.enums,
      media: manifest.media,
      tombstones: manifest.tombstones,
      deviceId: manifest.generatedBy || 'remote',
    }
    const merged = mergeSnapshots(local, remote)

    const blobByHash = new Map(blobs.map((blob) => [blob.hash, blob]))
    let importedBlobs = 0
    const remoteSettingsAt = manifest.settingsUpdatedAt ?? ''
    const adoptRemoteSettings =
      Boolean(remoteSettingsAt) && remoteSettingsAt > (localSettingsUpdatedAt ?? '')
    let remoteSettings = adoptRemoteSettings
      ? manifestSettingsToSettings(manifest.settings, createDefaultSettings())
      : null
    if (remoteSettings && Object.keys(merged.enumRemap).length > 0) {
      const remap = new Map(Object.entries(merged.enumRemap))
      remoteSettings = {
        ...remoteSettings,
        chipBar: remapChipBarSeededStatuses(remoteSettings.chipBar, remap),
      }
    }

    await this.db.transaction(
      'rw',
      [
        this.db.shows,
        this.db.artists,
        this.db.enums,
        this.db.media,
        this.db.blobs,
        this.db.settings,
        this.db.syncState,
      ],
      async () => {
        for (const id of Object.keys(local.shows)) {
          if (!merged.shows[id]) {
            await this.db.shows.delete(id)
          }
        }
        for (const id of Object.keys(local.artists)) {
          if (!merged.artists[id]) {
            await this.db.artists.delete(id)
          }
        }
        for (const id of Object.keys(local.enums)) {
          if (!merged.enums[id]) {
            await this.db.enums.delete(id)
          }
        }

        await this.db.shows.bulkPut(Object.values(merged.shows))
        await this.db.artists.bulkPut(Object.values(merged.artists))
        await this.db.enums.bulkPut(Object.values(merged.enums))
        await this.db.media.bulkPut(Object.values(merged.media))

        for (const [id, purgedAt] of Object.entries(merged.tombstones)) {
          const existing = await this.db.syncState.get(`tombstone:${id}`)
          if (!existing || typeof existing.value !== 'string' || purgedAt > existing.value) {
            await this.db.syncState.put({ key: `tombstone:${id}`, value: purgedAt })
          }
        }

        if (remoteSettings && remoteSettingsAt) {
          await this.db.settings.put({ ...remoteSettings, key: 'app' })
          await this.db.syncState.put({ key: 'settingsUpdatedAt', value: remoteSettingsAt })
        }

        for (const hash of Object.keys(merged.media)) {
          const blob = blobByHash.get(hash)
          if (!blob) {
            continue
          }
          const existing = await this.db.blobs.get(hash)
          if (existing) {
            continue
          }
          await this.db.blobs.put({
            hash,
            data: bytesToArrayBuffer(blob.bytes),
          })
          importedBlobs += 1
        }
      },
    )

    if (Object.keys(merged.enums).length === 0) {
      await ensureBuiltinEnums(this.db)
    }

    return {
      mode: 'merge',
      shows: Object.keys(merged.shows).length,
      artists: Object.keys(merged.artists).length,
      enums: Object.keys(merged.enums).length,
      blobs: importedBlobs,
    }
  }
}
