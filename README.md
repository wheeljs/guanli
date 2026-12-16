# 演迹 · concert-history

个人观演记录 App：记录看过的每一场演出、歌单与感受。移动端优先的本地优先 Web App，数据存本机 IndexedDB，通过用户自己的 WebDAV 同步。

- 技术栈：Vue 3 + Vite + TypeScript + TailwindCSS v4 + shadcn-vue(Reka UI) + Pinia + Dexie + FontAwesome
- 完整业务规则与技术方案：见 `~/Documents/演迹/docs/演迹一期技术方案.md`（不在本仓库内）
- 当前进度：M5 同步·PWA·设置完成（M0 脚手架 / M1 领域层 / M2 数据层 / M3 首页·筛选·回收站·字段配置·新建编辑·详情 / M4 歌单编辑页签与全部弹层 / M5 WebDAV 同步与设置页、ZIP 导入导出、PWA manifest·Service Worker·安装提示），下一步 M6 验收与打磨

## 开发

```bash
pnpm install
pnpm dev        # 本地开发
pnpm test       # Vitest 单测
pnpm typecheck  # vue-tsc 类型检查
pnpm lint       # ESLint
pnpm format     # Prettier 格式化
pnpm build      # 生产构建
```

## 目录

```
src/
  app/        入口、路由、全局 Provider（注入数据层）
  domain/     纯 TS 领域规则（无 IO）
  data/       端口接口与适配器（local / remote / sync / export）
  ui/         components / pages / composables
```

约束：`ui/**` 与 `domain/**` 不直接 import Dexie 或 `data/local/**`，数据访问一律走 `data/ports` 的异步端口。

## 同步与数据说明

- 数据默认只保存在本机浏览器 IndexedDB（Dexie 数据库 `yanji`）；在「首页右上角齿轮 → 设置」配置自己的 WebDAV（地址、账号、应用密码、同步目录）后才会同步。
- 远端布局：`<basePath>/manifest.json`（全量规范化快照：shows / artists / enums / media / settings / tombstones）与 `<basePath>/blobs/<sha256>`（封面与座位图）。目录不存在时自动创建。
- 同步算法：GET manifest → 记录级 LWW 合并（`updatedAt` 较新者胜出，平局按 `deviceId` 字典序；墓碑 `purgedAt` 晚于记录则删除）→ 写回本地 → 上传被引用且远端缺失的 blob → PUT manifest（携带 `If-Match`，412 时重拉合并重试，最多 3 次）。
- 触发：设置页「立即同步」；本地写操作后 30 秒防抖自动推送；应用回到前台或网络恢复时尝试同步。
- 图片懒下载：同步只拉元数据，首次显示本地缺失的图片时再从远端按需下载。
- 设置项按 `settingsUpdatedAt` 做 LWW（修改设置时写入时间戳）。
- ZIP 备份：导出 `manifest.json + blobs/`；导入支持合并（merge）或覆盖（replace，二次确认）。
- 开发期 WebDAV 代理（仅 dev，缓解浏览器 CORS）：启动前设置环境变量 `WEBDAV_PROXY_TARGET=https://dav.example.com`，`pnpm dev` 后把服务地址填为 `/webdav-proxy/...` 即可转发。正式端若直连受 CORS 限制，计划用 Capacitor 壳走原生 HTTP。
- 隐私边界：WebDAV 应用密码以明文存在本机 IndexedDB（浏览器没有系统钥匙串），请仅在可信设备使用并开启 HTTPS；一期不启用端到端加密（`data/sync/codec.ts` 已预留 Codec 接口），网盘服务商可见明文内容；同步采用记录级 LWW，不做字段级合并。
- PWA：`public/manifest.webmanifest` + `public/sw.js`（应用壳离线缓存：导航 network-first 回退 `/index.html`，`/assets/*` 缓存优先），生产构建后在 `main.ts` 注册 Service Worker；设置页在浏览器支持 `beforeinstallprompt` 时显示「安装到桌面」。
