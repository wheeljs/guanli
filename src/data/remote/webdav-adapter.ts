import { Capacitor } from '@capacitor/core'
import { WebDavHttp } from 'capacitor-webdav-http'
import type { WebDavHttpRequestOptions, WebDavHttpResponse } from 'capacitor-webdav-http'

import { AppError, isAppError } from '@/data/ports/errors'
import type { SyncAdapter, WebDavConfig } from '@/data/ports/sync'

export type NativeWebDavRequest = (options: WebDavHttpRequestOptions) => Promise<WebDavHttpResponse>

export interface WebDavAdapterOptions {
  fetch?: typeof fetch
  /** 原生壳内走 OkHttp / URLSession，绕过 WebView CORS 与 HttpURLConnection 方法白名单；传 null 可强制关闭 */
  nativeRequest?: NativeWebDavRequest | null
}

const MANIFEST_FILE = 'manifest.json'
const BLOBS_DIR = 'blobs'

/** 把字符串编码成 UTF-8 字节再转 base64（支持中文账号 / 应用密码） */
function encodeBase64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary)
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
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

async function encodeRequestBody(body: WebDavRequestBody): Promise<string | undefined> {
  if (body === undefined || body === null) {
    return undefined
  }
  if (typeof body === 'string') {
    return encodeBase64(new TextEncoder().encode(body))
  }
  if (body instanceof Uint8Array) {
    return encodeBase64(body)
  }
  if (body instanceof ArrayBuffer) {
    return encodeBase64(new Uint8Array(body))
  }
  if (ArrayBuffer.isView(body)) {
    return encodeBase64(new Uint8Array(body.buffer, body.byteOffset, body.byteLength))
  }
  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    return encodeBase64(new Uint8Array(await body.arrayBuffer()))
  }
  return undefined
}

/** 把原生 HTTP 响应包装成 fetch Response 的最小子集，复用适配器其余逻辑 */
function nativeToResponse(native: WebDavHttpResponse): Response {
  const bytes = decodeBase64(native.body)
  const headerMap = new Map<string, string>()
  for (const [name, value] of Object.entries(native.headers)) {
    headerMap.set(name.toLowerCase(), value)
  }
  return {
    status: native.status,
    ok: native.status >= 200 && native.status < 300,
    headers: {
      get: (name: string) => headerMap.get(name.toLowerCase()) ?? null,
    },
    arrayBuffer: () => Promise.resolve(toArrayBuffer(bytes)),
    text: () => Promise.resolve(new TextDecoder().decode(bytes)),
  } as unknown as Response
}

const TRANSPORT_ERROR_LABELS: Record<string, string> = {
  INVALID_REQUEST: '请求参数无效',
  CANCELLED: '请求已取消',
  TIMEOUT: '请求超时',
  CLEARTEXT_NOT_PERMITTED: '系统禁止明文 HTTP，请改用 HTTPS 地址',
  TLS: 'TLS 连接失败',
  TOO_LARGE: '响应内容过大',
}

/** 提取原生 / fetch 错误里的 code 与 message，避免只展示笼统文案 */
function describeTransportError(error: unknown): string {
  if (typeof error === 'string') {
    return error.trim()
  }
  if (!error || typeof error !== 'object') {
    return ''
  }
  const record = error as { code?: unknown; message?: unknown }
  const code = typeof record.code === 'string' ? record.code.trim() : ''
  const message = typeof record.message === 'string' ? record.message.trim() : ''
  const label = code ? TRANSPORT_ERROR_LABELS[code] : undefined
  if (label) {
    return message ? `${label}：${message}` : label
  }
  if (code && message) {
    return `${code}：${message}`
  }
  return message || code
}

function truncateDetail(value: string, maxLength = 180): string {
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '')
}

function trimSlashes(value: string): string {
  return value.replace(/^\/+|\/+$/g, '')
}

/** 把 HTTP 状态码映射为统一的 AppError 文案（401/403 → auth、507 → quota 等） */
function mapStatus(status: number, action: string): AppError {
  if (status === 401 || status === 403) {
    return new AppError('auth', 'WebDAV 认证失败，请检查账号与应用密码')
  }
  if (status === 412) {
    return new AppError('precondition', '远端数据已被其他设备更新，需要重新合并')
  }
  if (status === 507) {
    return new AppError('quota', 'WebDAV 空间不足，无法上传')
  }
  if (status === 404) {
    return new AppError('notFound', `远端资源不存在（${action}）`)
  }
  return new AppError('network', `WebDAV 请求失败：${action}（HTTP ${status}）`)
}

type FetchLike = typeof fetch
type WebDavRequestBody = RequestInit['body'] | Uint8Array
interface WebDavRequestInit extends Omit<RequestInit, 'body'> {
  body?: WebDavRequestBody
}

/**
 * 标准 WebDAV 适配器（基于 fetch）：
 * - 目录懒创建：首次写入时确保 basePath 与 blobs/ 存在（PROPFIND / MKCOL）
 * - 条件写入：putManifest 携带 If-Match，412 由上层重试合并
 * - 不绑定运行环境：浏览器直连受 CORS 限制，正式端可由 Capacitor 壳或开发代理转发
 */
export class WebDavAdapter implements SyncAdapter {
  readonly capabilities = {
    binary: true,
    conditionalWrite: true,
  } as const

  private readonly fetchImpl: FetchLike
  private readonly nativeRequest: NativeWebDavRequest | null
  /** 同步目录（无结尾斜杠，仅用于 MKCOL） */
  private readonly baseDirUrl: string
  /** 同步目录（带结尾斜杠，用于集合 PROPFIND 与子路径拼接，避免服务端 301 补斜杠） */
  private readonly baseUrl: string
  /** blobs 目录（无结尾斜杠，仅用于 MKCOL） */
  private readonly blobDirUrl: string
  /** blobs 目录（带结尾斜杠，用于文件路径拼接） */
  private readonly blobBaseUrl: string
  private readonly authHeader: string
  private baseReady: Promise<void> | null = null
  private blobsDirReady: Promise<void> | null = null

  constructor(config: WebDavConfig, options: WebDavAdapterOptions = {}) {
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init))
    this.nativeRequest =
      options.nativeRequest !== undefined
        ? options.nativeRequest
        : Capacitor.isNativePlatform()
          ? (request) => WebDavHttp.request(request)
          : null
    const root = trimTrailingSlash(config.baseUrl.trim())
    const path = trimSlashes(config.basePath.trim())
    this.baseDirUrl = path ? `${root}/${path}` : root
    this.baseUrl = `${this.baseDirUrl}/`
    this.blobDirUrl = `${this.baseDirUrl}/${BLOBS_DIR}`
    this.blobBaseUrl = `${this.baseUrl}${BLOBS_DIR}/`
    const token = encodeBase64Utf8(`${config.username}:${config.password}`)
    this.authHeader = `Basic ${token}`
  }

  async testConnection(): Promise<void> {
    // 确保同步目录可用（不存在时创建）；认证失败 / 网络异常会抛出 AppError
    await this.ensureBase()
    await this.request('PROPFIND', this.baseUrl, {
      headers: { Depth: '0' },
      expected: [200, 207],
      action: '测试连接',
    })
  }

  async getManifest(): Promise<{ bytes: Uint8Array; etag?: string } | null> {
    const response = await this.send('GET', `${this.baseUrl}${MANIFEST_FILE}`)
    if (response.status === 404 || response.status === 410) {
      return null
    }
    if (!response.ok) {
      throw mapStatus(response.status, '读取 manifest')
    }
    const buffer = await response.arrayBuffer()
    const etag = response.headers.get('ETag') ?? undefined
    return { bytes: new Uint8Array(buffer), etag }
  }

  async putManifest(bytes: Uint8Array, ifMatch?: string): Promise<{ etag?: string }> {
    await this.ensureBase()
    const headers: Record<string, string> = {
      'Content-Type': 'application/json; charset=utf-8',
    }
    if (ifMatch) {
      headers['If-Match'] = ifMatch
    }
    const response = await this.send('PUT', `${this.baseUrl}${MANIFEST_FILE}`, {
      headers,
      body: bytes,
    })
    if (!response.ok) {
      throw mapStatus(response.status, '写入 manifest')
    }
    const etag = response.headers.get('ETag') ?? undefined
    return { etag }
  }

  async blobExists(hash: string): Promise<boolean> {
    const url = `${this.blobBaseUrl}${encodeURIComponent(hash)}`
    const response = await this.send('HEAD', url)
    if (response.status === 200) {
      return true
    }
    if (response.status === 404) {
      return false
    }
    if (response.status === 405 || response.status === 501) {
      // 部分服务不支持 HEAD，退化为 PROPFIND Depth: 0
      const probe = await this.send('PROPFIND', url, { headers: { Depth: '0' } })
      if (probe.ok || probe.status === 207) {
        return true
      }
      if (probe.status === 404) {
        return false
      }
      throw mapStatus(probe.status, '检查图片是否存在')
    }
    throw mapStatus(response.status, '检查图片是否存在')
  }

  async putBlob(hash: string, bytes: Uint8Array): Promise<void> {
    await this.ensureBlobsDir()
    const url = `${this.blobBaseUrl}${encodeURIComponent(hash)}`
    const response = await this.send('PUT', url, {
      headers: { 'Content-Type': 'application/octet-stream' },
      body: bytes,
    })
    if (!response.ok) {
      throw mapStatus(response.status, '上传图片')
    }
  }

  async getBlob(hash: string): Promise<Uint8Array> {
    const url = `${this.blobBaseUrl}${encodeURIComponent(hash)}`
    const response = await this.send('GET', url)
    if (!response.ok) {
      throw mapStatus(response.status, '下载图片')
    }
    const buffer = await response.arrayBuffer()
    return new Uint8Array(buffer)
  }

  /** 确保 basePath 存在：先 PROPFIND，404 时 MKCOL 创建 */
  private ensureBase(): Promise<void> {
    if (!this.baseReady) {
      this.baseReady = (async () => {
        const probe = await this.send('PROPFIND', this.baseUrl, { headers: { Depth: '0' } })
        if (probe.ok || probe.status === 207) {
          return
        }
        if (probe.status !== 404) {
          throw mapStatus(probe.status, '检查同步目录')
        }
        const create = await this.send('MKCOL', this.baseDirUrl)
        // 405 表示目录已存在（并发创建），视为成功
        if (create.ok || create.status === 405) {
          return
        }
        throw mapStatus(create.status, '创建同步目录')
      })().catch((error: unknown) => {
        this.baseReady = null
        throw error
      })
    }
    return this.baseReady
  }

  /** 确保 blobs/ 目录存在：MKCOL，201 创建成功 / 405 已存在均视为成功 */
  private ensureBlobsDir(): Promise<void> {
    if (!this.blobsDirReady) {
      this.blobsDirReady = (async () => {
        await this.ensureBase()
        const create = await this.send('MKCOL', this.blobDirUrl)
        if (create.ok || create.status === 405) {
          return
        }
        throw mapStatus(create.status, '创建图片目录')
      })().catch((error: unknown) => {
        this.blobsDirReady = null
        throw error
      })
    }
    return this.blobsDirReady
  }

  private async send(method: string, url: string, init: WebDavRequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers)
    headers.set('Authorization', this.authHeader)
    try {
      if (this.nativeRequest) {
        const headerObject: Record<string, string> = {}
        headers.forEach((value, key) => {
          headerObject[key] = value
        })
        const body = await encodeRequestBody(init.body)
        const methodUpper = method.toUpperCase()
        const native = await this.nativeRequest({
          url,
          method,
          headers: headerObject,
          ...(body !== undefined && methodUpper !== 'GET' && methodUpper !== 'HEAD'
            ? { body }
            : {}),
        })
        return nativeToResponse(native)
      }
      return await this.fetchImpl(url, {
        ...init,
        method,
        headers,
        body: init.body as BodyInit | null | undefined,
      })
    } catch (error) {
      if (isAppError(error)) {
        throw error
      }
      const detail = truncateDetail(describeTransportError(error))
      const message = detail
        ? `网络异常：无法连接 WebDAV 服务（${detail}）`
        : '网络异常：无法连接 WebDAV 服务'
      throw new AppError('network', message, { cause: error })
    }
  }

  private async request(
    method: string,
    url: string,
    options: { headers?: Record<string, string>; expected: number[]; action: string },
  ): Promise<Response> {
    const response = await this.send(method, url, { headers: options.headers })
    if (!options.expected.includes(response.status)) {
      throw mapStatus(response.status, options.action)
    }
    return response
  }
}
