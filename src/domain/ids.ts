/** 应用层生成 ID 的工厂；领域函数通过参数接收，测试里可注入确定性实现 */
export type IdFactory = () => string

export function defaultIdFactory(): string {
  return crypto.randomUUID()
}
