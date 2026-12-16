import { builtinEnumSeeds } from '@/domain/constants'
import type { EnumItem } from '@/domain/types'
import type { AppDatabase } from './db'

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
    id: crypto.randomUUID(),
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
