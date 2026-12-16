/** WebDAV 数据源配置（一期只做 WebDAV） */
export interface WebDavConfig {
  /** 服务地址，如 https://dav.jianguoyun.com/dav/ ；开发期可用 /webdav-proxy 前缀走 Vite 代理 */
  baseUrl: string
  username: string
  /** 应用密码（坚果云等）；明文存本机 IndexedDB */
  password: string
  /** 远端数据目录，默认 guanli-data */
  basePath: string
  /** 是否把封面 / 座位图二进制同步到远端（关闭后只同步元数据） */
  syncBlobs: boolean
}

export interface SyncAdapterCapabilities {
  binary: boolean
  conditionalWrite: boolean
  maxObjectBytes?: number
}

/** 同步远端适配器（一期实现 WebDavAdapter；二期可替换为 Cloudflare 等） */
export interface SyncAdapter {
  capabilities: SyncAdapterCapabilities
  testConnection(): Promise<void>
  getManifest(): Promise<{ bytes: Uint8Array; etag?: string } | null>
  putManifest(bytes: Uint8Array, ifMatch?: string): Promise<{ etag?: string }>
  blobExists(hash: string): Promise<boolean>
  putBlob(hash: string, bytes: Uint8Array): Promise<void>
  getBlob(hash: string): Promise<Uint8Array>
}

export interface SyncStatus {
  configured: boolean
  /** 上次成功同步时间（ISO 时间戳） */
  lastSyncAt: string | null
  /** 上次同步/连接失败的错误文案；成功同步后清空 */
  lastError: string | null
  /** 本机设备标识（写入 manifest.generatedBy，用于 LWW 平局裁决） */
  deviceId: string
}

export interface SyncOutcome {
  lastSyncAt: string
  /** 合并后快照中的演出总数（含回收站） */
  shows: number
  /** 本次上传的图片数量 */
  blobsUploaded: number
}

/** 同步服务端口：UI 只通过它配置数据源、测试连接、手动同步与读取状态 */
export interface SyncService {
  getConfig(): Promise<WebDavConfig | null>
  /** 传 null 清除配置（断开数据源，不删除本地数据） */
  saveConfig(config: WebDavConfig | null): Promise<void>
  getStatus(): Promise<SyncStatus>
  /** 测试连接；不传时使用已保存的配置 */
  testConnection(config?: WebDavConfig): Promise<void>
  syncNow(): Promise<SyncOutcome>
}
