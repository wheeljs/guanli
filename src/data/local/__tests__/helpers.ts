import Dexie from 'dexie'
import { expect } from 'vitest'

import {
  createLocalDataLayer,
  type CreateLocalDataLayerOptions,
  type LocalDataLayer,
} from '@/data/local'
import { AppError, type AppErrorCode } from '@/data/ports/errors'
import type { ShowInput } from '@/data/ports/show'
import type { Show } from '@/domain/types'

let seq = 0
const layers: LocalDataLayer[] = []

export async function createTestLayer(
  options: CreateLocalDataLayerOptions = {},
): Promise<LocalDataLayer> {
  seq += 1
  const layer = await createLocalDataLayer({
    dbName: `test-guanli-${Date.now()}-${seq}`,
    ...options,
  })
  layers.push(layer)
  return layer
}

export async function cleanupLayers(): Promise<void> {
  for (const layer of layers.splice(0)) {
    const name = layer.db.name
    layer.close()
    try {
      await Dexie.delete(name)
    } catch {
      // 忽略清理失败
    }
  }
}

export async function expectAppError(
  promise: Promise<unknown>,
  code: AppErrorCode,
): Promise<AppError> {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(AppError)
    const appError = error as AppError
    expect(appError.code).toBe(code)
    return appError
  }
  throw new Error(`预期抛出 AppError(${code})，但 Promise 正常完成`)
}

export function must<T>(value: T | null | undefined, message = '期望值存在'): T {
  if (value === null || value === undefined) {
    throw new Error(message)
  }
  return value
}

export interface SeedRefs {
  cityId: string
  venueId: string
  typeId: string
  statusId: string
}

export interface SeedRefNames {
  city?: string
  venue?: string
  type?: string
  statusCode?: string
}

/** 准备创建演出所需的基础枚举 id（城市 / 场馆 / 类型 / 状态） */
export async function resolveRefs(
  layer: LocalDataLayer,
  names: SeedRefNames = {},
): Promise<SeedRefs> {
  const [city] = await layer.dict.ensure('city', [names.city ?? '上海'])
  const [venue] = await layer.dict.ensure('venue', [names.venue ?? '梅赛德斯-奔驰文化中心'])
  const typeItems = await layer.dict.list('showType', { includeHidden: true })
  const typeItem = names.type
    ? (await layer.dict.ensure('showType', [names.type]))[0]
    : (typeItems.find((item) => item.label === '演唱会') ?? typeItems[0])
  const statusItems = await layer.dict.list('showStatus', { includeHidden: true })
  const statusItem = statusItems.find(
    (item) => item.builtinCode === (names.statusCode ?? 'status.normal'),
  )
  if (!city || !venue || !typeItem || !statusItem) {
    throw new Error('测试基础枚举未就绪')
  }
  return { cityId: city.id, venueId: venue.id, typeId: typeItem.id, statusId: statusItem.id }
}

export async function createShow(
  layer: LocalDataLayer,
  overrides: Partial<ShowInput> = {},
  refs?: SeedRefs,
): Promise<Show> {
  const base = refs ?? (await resolveRefs(layer))
  return layer.shows.create({
    title: '测试演出',
    cityId: base.cityId,
    venueId: base.venueId,
    typeId: base.typeId,
    statusId: base.statusId,
    ...overrides,
  })
}
