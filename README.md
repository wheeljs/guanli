# 演迹 · concert-history

个人观演记录 App：记录看过的每一场演出、歌单与感受。移动端优先的本地优先 Web App，数据存本机 IndexedDB，通过用户自己的 WebDAV 同步。

- 技术栈：Vue 3 + Vite + TypeScript + TailwindCSS v4 + shadcn-vue(Reka UI) + Pinia + Dexie + FontAwesome
- 完整业务规则与技术方案：见 `~/Documents/演迹/docs/演迹一期技术方案.md`（不在本仓库内）
- 当前进度：M3 首页与演出 CRUD 完成（M0 脚手架 / M1 领域层 / M2 数据层 / M3 首页·筛选·回收站·字段配置·新建编辑·详情），下一步 M4 歌单与艺人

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
