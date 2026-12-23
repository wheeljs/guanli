import {
  planSeededEnumDedupe,
  remapChipBarSeededStatuses,
  remapShowSeededEnumRefs,
} from '@/data/sync/enum-dedupe'
import { builtinEnumSeeds } from '@/domain/constants'
import type { EnumSeed } from '@/domain/constants'
import type { EnumItem } from '@/domain/types'
import type { AppDatabase } from './db'

/** 内置项的确定性 id：不同设备首次启动种入得到相同 id，避免同步合并出重复字典项 */
function builtinSeedId(seed: EnumSeed): string {
  return `builtin:${seed.field}:${seed.builtinCode}:${seed.label}`
}

/**
 * 首次启动时种入内置枚举（状态 5、类型 11、渠道 10）。幂等：状态字典非空即认为已种入。
 * 只写内置项，不覆盖用户后续的改名 / 隐藏。
 */
export async function ensureBuiltinEnums(db: AppDatabase): Promise<void> {
  const existing = await db.enums.where('field').equals('showStatus').count()
  if (existing > 0) {
    return
  }
  const now = new Date().toISOString()
  const rows: EnumItem[] = builtinEnumSeeds().map((seed) => ({
    id: builtinSeedId(seed),
    field: seed.field,
    label: seed.label,
    builtin: true,
    builtinCode: seed.builtinCode,
    hidden: false,
    usageCount: 0,
    lastUsedAt: null,
    createdAt: now,
    updatedAt: now,
  }))
  await db.transaction('rw', db.enums, async () => {
    // 事务内二次检查，避免并发初始化重复种入
    const doubleCheck = await db.enums.where('field').equals('showStatus').count()
    if (doubleCheck === 0) {
      await db.enums.bulkAdd(rows)
    }
  })
}

/**
 * 清理本地已存在的内置字典重复项（旧版本多设备分别种入后同步合并产生）：
 * 保留一条并把演出引用改指向保留项。可重复执行且幂等。
 */
export async function dedupeStoredSeededEnums(db: AppDatabase): Promise<void> {
  await db.transaction('rw', db.enums, db.shows, db.settings, async () => {
    const [enumRows, showRows, settingsRow] = await Promise.all([
      db.enums.toArray(),
      db.shows.toArray(),
      db.settings.get('app'),
    ])
    const enums = Object.fromEntries(enumRows.map((row) => [row.id, row]))
    const plan = planSeededEnumDedupe(enums)
    if (plan.removedIds.length === 0) {
      return
    }
    const shows = Object.fromEntries(showRows.map((row) => [row.id, row]))
    const remappedShows = remapShowSeededEnumRefs(shows, plan.remap)
    for (const row of showRows) {
      const next = remappedShows[row.id]
      if (next && next !== row) {
        await db.shows.put(next)
      }
    }
    if (settingsRow) {
      const chipBar = remapChipBarSeededStatuses(settingsRow.chipBar, plan.remap)
      if (chipBar !== settingsRow.chipBar) {
        await db.settings.put({ ...settingsRow, chipBar })
      }
    }
    await db.enums.bulkDelete(plan.removedIds)
  })
}
