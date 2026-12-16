import type { AppDatabase } from './db'

const TOMBSTONE_PREFIX = 'tombstone:'

/** 读取全部墓碑：id → purgedAt */
export async function getTombstones(db: AppDatabase): Promise<Record<string, string>> {
  const rows = await db.syncState.where('key').startsWith(TOMBSTONE_PREFIX).toArray()
  const result: Record<string, string> = {}
  for (const row of rows) {
    if (typeof row.value === 'string') {
      result[row.key.slice(TOMBSTONE_PREFIX.length)] = row.value
    }
  }
  return result
}

export async function addTombstone(db: AppDatabase, id: string, purgedAt: string): Promise<void> {
  await db.syncState.put({ key: `${TOMBSTONE_PREFIX}${id}`, value: purgedAt })
}

export async function getSyncStateValue<T>(db: AppDatabase, key: string): Promise<T | undefined> {
  const row = await db.syncState.get(key)
  return row ? (row.value as T) : undefined
}

export async function setSyncStateValue(
  db: AppDatabase,
  key: string,
  value: unknown,
): Promise<void> {
  await db.syncState.put({ key, value })
}

/** 本机设备标识：首次使用时生成并持久化，用于同步合并与 manifest.generatedBy */
export async function getOrCreateDeviceId(db: AppDatabase): Promise<string> {
  const existing = await getSyncStateValue<string>(db, 'deviceId')
  if (typeof existing === 'string' && existing) {
    return existing
  }
  const id = crypto.randomUUID()
  await setSyncStateValue(db, 'deviceId', id)
  return id
}
