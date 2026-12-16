import 'fake-indexeddb/auto'
import { webcrypto } from 'node:crypto'

// jsdom 的 crypto 可能缺少 subtle（SHA-256 内容寻址依赖）；用 Node WebCrypto 兜底
if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
}

// jsdom 的 Blob 缺少 arrayBuffer()（图片哈希、ZIP 导出依赖）；用 FileReader 兜底
if (typeof Blob !== 'undefined' && typeof Blob.prototype.arrayBuffer !== 'function') {
  Blob.prototype.arrayBuffer = function arrayBuffer(this: Blob): Promise<ArrayBuffer> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as ArrayBuffer)
      reader.onerror = () => reject(reader.error ?? new Error('读取 Blob 失败'))
      reader.readAsArrayBuffer(this)
    })
  }
}

// jsdom 缺少 matchMedia；Reka UI / useMediaQuery 等依赖它。
if (typeof window !== 'undefined' && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  })
}
