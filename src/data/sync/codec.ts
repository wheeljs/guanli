/**
 * 同步编解码层（预留端到端加密）：
 * 只在同步管线里变换字节，合并永远在明文上进行，适配器无感知。
 * v1 为直通（明文）；二期可替换为 AES-GCM-256 + PBKDF2 实现。
 */
export interface SyncCodec {
  encode(bytes: Uint8Array): Uint8Array
  decode(bytes: Uint8Array): Uint8Array
}

export const plainCodec: SyncCodec = {
  encode: (bytes) => bytes,
  decode: (bytes) => bytes,
}
