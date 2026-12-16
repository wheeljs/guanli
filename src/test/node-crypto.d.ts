// 仅测试初始化用：从 Node 取 WebCrypto 给 jsdom 环境兜底（应用代码不依赖 Node 类型）
declare module 'node:crypto' {
  export const webcrypto: Crypto
}
