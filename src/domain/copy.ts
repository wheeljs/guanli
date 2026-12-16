import { cloneSetlist } from './setlist'
import type { IdFactory } from './ids'
import type { Show } from './types'

export interface CopyShowContext {
  /** 新记录创建时间（ISO UTC），同时作为 updatedAt */
  now: string
  /** 内置“正常”状态的枚举 id（按 builtinCode='status.normal' 解析得到） */
  normalStatusId: string
  newId: IdFactory
}

/**
 * 复制演出：
 * - 复制全部字段 + 歌单与章节（全部生成新 id）
 * - 状态重置为“正常”
 * - 清空：评分、感受、备注、长评短说、天气、开售/演出/结束时间、收藏
 * - 封面图与座位图一并复用同一媒体引用
 * - sourceShowId 指向原演出，deletedAt 清空
 */
export function copyShow(source: Show, ctx: CopyShowContext): Show {
  return {
    id: ctx.newId(),
    title: source.title,
    cover: source.cover ? { ...source.cover } : null,
    seatMap: source.seatMap ? { ...source.seatMap } : null,
    artistIds: source.artistIds.slice(),
    guestIds: source.guestIds.slice(),
    themeId: source.themeId,
    saleStartAt: null,
    startAt: null,
    endAt: null,
    durationMin: source.durationMin,
    cityId: source.cityId,
    venueId: source.venueId,
    typeId: source.typeId,
    statusId: ctx.normalStatusId,
    memorialText: source.memorialText,
    tagIds: source.tagIds.slice(),
    channelId: source.channelId,
    price: source.price ? { ...source.price } : null,
    paid: source.paid ? { ...source.paid } : null,
    seat: source.seat,
    ratingHalfStars: null,
    weather: null,
    oneLiner: null,
    notes: null,
    feeling: null,
    cardStyle: source.cardStyle,
    bg: { ...source.bg },
    favoritedAt: null,
    setlist: cloneSetlist(source.setlist, ctx.newId),
    sourceShowId: source.id,
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
  }
}
