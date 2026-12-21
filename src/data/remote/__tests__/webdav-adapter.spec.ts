import { describe, expect, it } from 'vitest'
import type { WebDavHttpRequestOptions, WebDavHttpResponse } from 'capacitor-webdav-http'

import { AppError } from '@/data/ports/errors'
import { WebDavAdapter } from '@/data/remote/webdav-adapter'
import type { WebDavConfig } from '@/data/ports/sync'

interface RecordedRequest {
  method: string
  url: string
  headers: Record<string, string>
  body: unknown
}

function makeResponse(
  status: number,
  options: { body?: Uint8Array | string; headers?: Record<string, string> } = {},
): Response {
  const headerMap = new Map(
    Object.entries(options.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]),
  )
  const bytes =
    typeof options.body === 'string'
      ? new TextEncoder().encode(options.body)
      : (options.body ?? new Uint8Array())
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name: string) => headerMap.get(name.toLowerCase()) ?? null },
    arrayBuffer: () => Promise.resolve(bytes.slice().buffer),
    text: () => Promise.resolve(new TextDecoder().decode(bytes)),
  } as unknown as Response
}

const config: WebDavConfig = {
  baseUrl: 'https://dav.example.com/dav/',
  username: 'alice',
  password: 'app-password',
  basePath: '/guanli-data/',
  syncBlobs: true,
}

function setup(handler: (request: RecordedRequest) => Response | Promise<Response>) {
  const requests: RecordedRequest[] = []
  const fetchImpl = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const headers: Record<string, string> = {}
    if (init?.headers instanceof Headers) {
      init.headers.forEach((value, key) => {
        headers[key.toLowerCase()] = value
      })
    }
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const recorded: RecordedRequest = {
      method: init?.method ?? 'GET',
      url,
      headers,
      body: init?.body,
    }
    requests.push(recorded)
    return Promise.resolve(handler(recorded))
  }
  const adapter = new WebDavAdapter(config, { fetch: fetchImpl })
  return { adapter, requests }
}

async function expectAppErrorCode(task: Promise<unknown>, code: string): Promise<void> {
  try {
    await task
  } catch (error) {
    expect(error).toBeInstanceOf(AppError)
    expect((error as AppError).code).toBe(code)
    return
  }
  throw new Error(`预期抛出 AppError(${code})`)
}

describe('WebDavAdapter', () => {
  it('拼接 baseUrl + basePath 并携带 Basic 认证头；manifest 不存在返回 null', async () => {
    const { adapter, requests } = setup(() => makeResponse(404))
    expect(await adapter.getManifest()).toBeNull()
    expect(requests).toHaveLength(1)
    expect(requests[0]?.url).toBe('https://dav.example.com/dav/guanli-data/manifest.json')
    expect(requests[0]?.method).toBe('GET')
    expect(requests[0]?.headers.authorization).toBe(`Basic ${btoa('alice:app-password')}`)
  })

  it('getManifest 返回字节与 ETag', async () => {
    const { adapter } = setup(() =>
      makeResponse(200, { body: '{"schemaVersion":1}', headers: { ETag: '"v1"' } }),
    )
    const result = await adapter.getManifest()
    if (!result) {
      throw new Error('预期读取到 manifest')
    }
    expect(result.etag).toBe('"v1"')
    expect(new TextDecoder().decode(result.bytes)).toBe('{"schemaVersion":1}')
  })

  it('putManifest 自动创建目录（PROPFIND 404 → MKCOL）并携带 If-Match', async () => {
    const { adapter, requests } = setup((request) => {
      if (request.method === 'PROPFIND') {
        return makeResponse(404)
      }
      if (request.method === 'MKCOL') {
        return makeResponse(201)
      }
      if (request.method === 'PUT') {
        return makeResponse(201, { headers: { ETag: '"v2"' } })
      }
      return makeResponse(500)
    })
    const bytes = new TextEncoder().encode('{"schemaVersion":1}')
    const result = await adapter.putManifest(bytes, '"v1"')
    expect(result.etag).toBe('"v2"')
    expect(requests.map((request) => request.method)).toEqual(['PROPFIND', 'MKCOL', 'PUT'])
    expect(requests[0]?.url).toBe('https://dav.example.com/dav/guanli-data/')
    expect(requests[1]?.url).toBe('https://dav.example.com/dav/guanli-data')
    const put = requests[2]
    expect(put?.url).toBe('https://dav.example.com/dav/guanli-data/manifest.json')
    expect(put?.headers['if-match']).toBe('"v1"')
    expect(put?.headers['content-type']).toContain('application/json')
  })

  it('testConnection 检查并确保同步目录存在', async () => {
    const { adapter, requests } = setup((request) => {
      if (request.method === 'PROPFIND') {
        return makeResponse(207)
      }
      return makeResponse(500)
    })
    await adapter.testConnection()
    expect(requests.map((request) => request.method)).toEqual(['PROPFIND', 'PROPFIND'])
    expect(requests[0]?.url).toBe('https://dav.example.com/dav/guanli-data/')
    expect(requests[0]?.headers.depth).toBe('0')
  })

  it('blobExists 使用 HEAD，不支持 HEAD 时回退 PROPFIND', async () => {
    const head = setup(() => makeResponse(200))
    expect(await head.adapter.blobExists('abc')).toBe(true)
    expect(head.requests[0]?.method).toBe('HEAD')
    expect(head.requests[0]?.url).toBe('https://dav.example.com/dav/guanli-data/blobs/abc')

    const missing = setup(() => makeResponse(404))
    expect(await missing.adapter.blobExists('abc')).toBe(false)

    const fallback = setup((request) => {
      if (request.method === 'HEAD') {
        return makeResponse(405)
      }
      return makeResponse(207)
    })
    expect(await fallback.adapter.blobExists('abc')).toBe(true)
    expect(fallback.requests.map((request) => request.method)).toEqual(['HEAD', 'PROPFIND'])
  })

  it('putBlob 创建 blobs 目录后上传，getBlob 读取二进制', async () => {
    const payload = new Uint8Array([1, 2, 3])
    const { adapter, requests } = setup((request) => {
      if (request.method === 'PROPFIND') {
        return makeResponse(207)
      }
      if (request.method === 'MKCOL') {
        return makeResponse(201)
      }
      if (request.method === 'PUT') {
        return makeResponse(201)
      }
      if (request.method === 'GET') {
        return makeResponse(200, { body: payload })
      }
      return makeResponse(500)
    })
    await adapter.putBlob('hash1', payload)
    expect(requests.map((request) => request.method)).toEqual(['PROPFIND', 'MKCOL', 'PUT'])
    expect(requests[0]?.url).toBe('https://dav.example.com/dav/guanli-data/')
    expect(requests[1]?.url).toBe('https://dav.example.com/dav/guanli-data/blobs')
    expect(requests[2]?.url).toBe('https://dav.example.com/dav/guanli-data/blobs/hash1')
    const downloaded = await adapter.getBlob('hash1')
    expect(Array.from(downloaded)).toEqual([1, 2, 3])
  })

  it('原生壳内通过 nativeRequest 发送 WebDAV 方法与 base64 二进制', async () => {
    const calls: WebDavHttpRequestOptions[] = []
    const nativeRequest = (options: WebDavHttpRequestOptions): Promise<WebDavHttpResponse> => {
      calls.push(options)
      if (options.method === 'GET' && options.url.endsWith('manifest.json')) {
        return Promise.resolve({
          status: 200,
          headers: { etag: '"native-v1"' },
          body: btoa('{"schemaVersion":1}'),
        })
      }
      if (options.method === 'PUT' && options.url.endsWith('manifest.json')) {
        return Promise.resolve({ status: 201, headers: { etag: '"native-v2"' }, body: '' })
      }
      if (options.method === 'PUT' && options.url.endsWith('/blobs/hash1')) {
        return Promise.resolve({ status: 201, headers: {}, body: '' })
      }
      if (options.method === 'GET' && options.url.endsWith('/blobs/hash1')) {
        return Promise.resolve({
          status: 200,
          headers: {},
          body: btoa(String.fromCharCode(9, 8, 7)),
        })
      }
      if (options.method === 'PROPFIND') {
        return Promise.resolve({ status: 207, headers: {}, body: '' })
      }
      if (options.method === 'MKCOL') {
        return Promise.resolve({ status: 201, headers: {}, body: '' })
      }
      return Promise.resolve({ status: 404, headers: {}, body: '' })
    }
    const adapter = new WebDavAdapter(config, {
      nativeRequest,
      fetch: () => Promise.reject(new Error('原生模式不应调用 fetch')),
    })

    const manifest = await adapter.getManifest()
    expect(manifest?.etag).toBe('"native-v1"')
    expect(new TextDecoder().decode(manifest?.bytes)).toBe('{"schemaVersion":1}')

    const put = await adapter.putManifest(
      new TextEncoder().encode('{"schemaVersion":1}'),
      '"native-v1"',
    )
    expect(put.etag).toBe('"native-v2"')
    const manifestPut = calls.find(
      (call) => call.method === 'PUT' && call.url.endsWith('manifest.json'),
    )
    expect(manifestPut?.body).toBe(btoa('{"schemaVersion":1}'))
    expect(manifestPut?.headers?.authorization).toBe(`Basic ${btoa('alice:app-password')}`)
    expect(manifestPut?.headers?.['if-match']).toBe('"native-v1"')

    await adapter.putBlob('hash1', new Uint8Array([1, 2, 3]))
    const blobPut = calls.find((call) => call.method === 'PUT' && call.url.endsWith('/blobs/hash1'))
    expect(blobPut?.body).toBe(btoa(String.fromCharCode(1, 2, 3)))
    expect(blobPut?.headers?.['content-type']).toBe('application/octet-stream')
    expect(Array.from(await adapter.getBlob('hash1'))).toEqual([9, 8, 7])
  })

  it('原生请求失败映射为 network 错误', async () => {
    const adapter = new WebDavAdapter(config, {
      nativeRequest: () => Promise.reject(Object.assign(new Error('down'), { code: 'NETWORK' })),
      fetch: () => Promise.reject(new Error('原生模式不应调用 fetch')),
    })
    await expectAppErrorCode(adapter.getManifest(), 'network')
  })

  it('原生传输错误会带出 code / message 便于排查', async () => {
    const tls = new WebDavAdapter(config, {
      nativeRequest: () =>
        Promise.reject(Object.assign(new Error('Failed to connect'), { code: 'TLS' })),
      fetch: () => Promise.reject(new Error('原生模式不应调用 fetch')),
    })
    await expect(tls.getManifest()).rejects.toThrow('TLS 连接失败：Failed to connect')

    const invalid = new WebDavAdapter(config, {
      nativeRequest: () =>
        Promise.reject(
          Object.assign(new Error('url must be absolute'), { code: 'INVALID_REQUEST' }),
        ),
      fetch: () => Promise.reject(new Error('原生模式不应调用 fetch')),
    })
    await expect(invalid.getManifest()).rejects.toThrow('请求参数无效：url must be absolute')
  })

  it('错误映射：401/403 → auth、412 → precondition、507 → quota、404 → notFound、网络异常 → network', async () => {
    const auth = setup(() => makeResponse(401))
    await expectAppErrorCode(auth.adapter.getManifest(), 'auth')

    const forbidden = setup(() => makeResponse(403))
    await expectAppErrorCode(forbidden.adapter.getManifest(), 'auth')

    const precondition = setup((request) => {
      if (request.method === 'PROPFIND') {
        return makeResponse(207)
      }
      return makeResponse(412)
    })
    await expectAppErrorCode(
      precondition.adapter.putManifest(new Uint8Array(), '"v1"'),
      'precondition',
    )

    const quota = setup(() => makeResponse(507))
    await expectAppErrorCode(quota.adapter.getBlob('h'), 'quota')

    const notFound = setup(() => makeResponse(404))
    await expectAppErrorCode(notFound.adapter.getBlob('h'), 'notFound')

    const offline = new WebDavAdapter(config, {
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
    })
    await expectAppErrorCode(offline.getManifest(), 'network')
  })
})
