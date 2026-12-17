# 观历 · concert-history

个人观演记录 App：记录看过的每一场演出、歌单与感受。移动端优先的本地优先 Web App，数据存本机 IndexedDB，通过用户自己的 WebDAV 同步。

- 技术栈：Vue 3 + Vite + TypeScript + TailwindCSS v4 + shadcn-vue(Reka UI) + Pinia + Dexie + FontAwesome + Capacitor 8（Android / iOS 壳）
- 完整业务规则与技术方案：见 `~/Documents/演迹/docs/演迹一期技术方案.md`（不在本仓库内）
- 当前进度：M7 多标签页数据变更通知完成（M0 脚手架 / M1 领域层 / M2 数据层 / M3 首页·筛选·回收站·字段配置·新建编辑·详情 / M4 歌单编辑页签与全部弹层 / M5 WebDAV 同步与设置页、ZIP 导入导出、PWA / M6 懒加载图片、离线壳与文档验收清单 / M7 BroadcastChannel 跨标签页刷新字典缓存与当前页面）；首页支持列表 / 瀑布流 / 海报 / 时间线 / 纪念票根 / 日历六种视图，右上角切换并记住上次选择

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

- 自动化可访问性检查：`src/app/__tests__/a11y.spec.ts` 用 `axe-core` 在 jsdom 中检查首页列表、演出详情（演出信息 / 歌单页签）、新建演出、回收站、页面字段配置与设置页的结构性规则；颜色对比度等依赖布局的规则仍需浏览器端 Lighthouse / 真机走查。

## 同步与数据说明

- 数据默认只保存在本机浏览器 IndexedDB（Dexie 数据库 `guanli`）；在「首页右上角齿轮 → 设置」配置自己的 WebDAV（地址、账号、应用密码、同步目录）后才会同步。
- 远端布局：`<basePath>/manifest.json`（全量规范化快照：shows / artists / enums / media / settings / tombstones）与 `<basePath>/blobs/<sha256>`（封面与座位图）。目录不存在时自动创建。
- 同步算法：GET manifest → 记录级 LWW 合并（`updatedAt` 较新者胜出，平局按 `deviceId` 字典序；墓碑 `purgedAt` 晚于记录则删除）→ 写回本地 → 上传被引用且远端缺失的 blob → PUT manifest（携带 `If-Match`，412 时重拉合并重试，最多 3 次）。
- 触发：设置页「立即同步」；本地写操作后 30 秒防抖自动推送；应用回到前台或网络恢复时尝试同步。
- 图片懒下载：同步只拉元数据，首次显示本地缺失的图片时再从远端按需下载。
- 设置项按 `settingsUpdatedAt` 做 LWW（修改设置时写入时间戳）。
- ZIP 备份：导出 `manifest.json + blobs/`；导入支持合并（merge）或覆盖（replace，二次确认）。
- 开发期 WebDAV 代理（仅 dev，缓解浏览器 CORS）：启动前设置环境变量 `WEBDAV_PROXY_TARGET=https://dav.example.com`，`pnpm dev` 后把服务地址填为 `/webdav-proxy/...` 即可转发。代理会把远端返回的同源绝对重定向（如目录补斜杠 301）改写回 `/webdav-proxy` 路径，避免浏览器跳到真实域名后触发 CORS 预检失败。移动端原生壳内改走原生 HTTP（见下节），不再需要代理。
- 隐私边界：WebDAV 应用密码以明文存在本机 IndexedDB（浏览器没有系统钥匙串），请仅在可信设备使用并开启 HTTPS；一期不启用端到端加密（`data/sync/codec.ts` 已预留 Codec 接口），网盘服务商可见明文内容；同步采用记录级 LWW，不做字段级合并。
- PWA：`public/manifest.webmanifest` + `public/sw.js`（应用壳离线缓存：导航 network-first 回退 `/index.html`，`/assets/*` 缓存优先），生产构建后在 Web 端 `main.ts` 注册 Service Worker（原生壳内不注册）；设置页在浏览器支持 `beforeinstallprompt` 时显示「安装到桌面」。
- 图片：列表中的封面懒加载（`loading="lazy"`），详情页首图 eager；同步后本地缺失的图片在首次显示时按需下载。展示统一用固定比例容器 + `object-contain` 完整显示原图比例、不裁切，空余区域用同图模糊铺底避免灰边；列表封面贴左铺满卡片高度。

## 移动端壳（Capacitor）

已接入 Capacitor 8，生成 `android/` 与 `ios/` 工程：应用 ID `com.guanli.app`、名称「观历」、竖屏、minSdk 24 / compileSdk 36 / iOS 15+。

```bash
pnpm mobile:sync       # 构建 Web 并同步到 android / ios（cap sync）
pnpm cap:open:android  # 用 Android Studio 打开
pnpm cap:open:ios      # 用 Xcode 打开（需 macOS）
```

- **原生 WebDAV**：`WebDavAdapter` 在原生壳内通过 `capacitor-webdav-http` 走原生 HTTP（Android OkHttp / iOS URLSession），支持 `PROPFIND` / `MKCOL` 等任意方法与 base64 二进制请求体，不经过 WebView CORS，也不受 Android `HttpURLConnection` 方法白名单限制。壳内设置页「服务地址」直接填真实 WebDAV 地址（如 `https://webdav.pcloud.com` 或 `https://ewebdav.pcloud.com`），无需 `/webdav-proxy`；浏览器开发环境仍按上文设置 `WEBDAV_PROXY_TARGET`。
- **生命周期与返回键**：原生壳内不注册 Service Worker；用 `@capacitor/app` 监听 `appStateChange` 回前台触发同步；Android 返回键按路由后退，无历史时退出应用。`SystemBars` 使用 `insetsHandling: 'css'` 配合现有 `env(safe-area-inset-*)` 安全区样式。
- **图标与启动图**：由 `assets/logo.svg` 通过 `@capacitor/assets` 生成；修改源文件后重新运行 `pnpm exec capacitor-assets generate --android --ios --iconBackgroundColor '#1677ff' --iconBackgroundColorDark '#1677ff' --splashBackgroundColor '#1677ff' --splashBackgroundColorDark '#1677ff'`。
- **构建环境**：当前开发机未安装 JDK / Android SDK，因此尚未实际编译 APK；Android 需 Android Studio（JDK 21 + Android SDK 36），iOS 需 macOS + Xcode（Swift Package Manager 会从 `node_modules` 解析插件，先在 Mac 上执行 `pnpm install`）。生成的 Web 资源、`capacitor.config.json`、`capacitor.plugins.json` 等已在平台 `.gitignore` 中忽略。

### 开发期热重载（仅开发，不进正式版）

正式安装包不包含任何热更新/OTA 能力：不设置环境变量时，`capacitor.config.ts` 只保留 `androidScheme: 'https'`，App 始终加载打包在安装包里的 `dist` 资源。

开发时让原生壳的 WebView 直接加载 Vite 开发服务器，改代码即可 HMR：

```bash
# 终端 1：启动可被局域网访问的 Vite 开发服务器（默认 5173）
pnpm dev:mobile

# 终端 2：自动识别本机局域网 IP，以 live-reload 模式构建并运行（需已连接设备/模拟器）
pnpm mobile:live:android   # 或 pnpm mobile:live:ios
```

- `cap run --live-reload` 会临时把原生工程里的 `capacitor.config.json` 指向 `http://<本机IP>:5173`，Android 同时在运行期间临时打开明文流量；按 `Ctrl+C` 退出时会自动恢复原配置，不会污染正式构建。
- 如果更习惯用 Android Studio / Xcode 点运行按钮：先在终端设置 `CAPACITOR_LIVE_RELOAD_URL=http://<本机IP>:5173` 再执行 `pnpm cap:sync android`，然后打开 IDE 运行；调试结束后务必不带该环境变量重新执行一次 `pnpm mobile:sync`，恢复加载内置资源。Vite 必须绑定 `0.0.0.0`（`dev:mobile` 已带 `--host`），手机与电脑需在同一局域网。
- iOS `Info.plist` 仅增加了 `NSAllowsLocalNetworking`（允许局域网 HTTP 调试和局域网 WebDAV），没有开启全局 `NSAllowsArbitraryLoads`；Android 正式包仍禁止明文流量。

### 云端打包、分发与版本检测（GitHub Actions + Releases）

不需要本地安装 Android Studio：推送 `concert-history/**` 改动到 `main` 或 `feature/concert-history`，或在 GitHub Actions 页面手动运行 `Concert History Android`。工作流 `.github/workflows/concert-history-android.yml` 会自动准备 Node 22、pnpm、JDK 21 与 Android SDK 36，执行 `pnpm build`、`cap sync android`、Gradle 构建，并上传 Artifact `guanli-android-<sha>`。

**通过 GitHub Releases 分发**：推送 tag 后自动构建并创建 Release、上传 APK：

```bash
git tag concert-history-v0.1.0
git push origin concert-history-v0.1.0
```

- tag 构建会使用 `concert-history-v` 后面的版本号作为 Android `versionName`（如 `0.1.0`），普通分支构建读取 `package.json` 的 `version`；`versionCode` 统一使用 workflow run number，持续递增。
- Release 资产命名为 `guanli-android-<version>.apk`。浏览器打开仓库 Releases 页面即可下载安装（允许未知来源），或 `adb install -r guanli-android-*.apk`。
- **App 内检测更新**：Android 壳「设置 → 应用版本与更新」会请求 GitHub API（`repos/wheeljs/awesome/releases`），只读取非 draft / 非 prerelease、tag 以 `concert-history-v` 开头且带 `.apk` 资产的最新 Release，与当前 `versionName` 比较；有新版本时显示更新说明并提供「前往 GitHub 下载 APK」外链，由系统浏览器下载安装。不做自动安装、不替换内置资源。仓库必须是公开的（未认证 GitHub API 限制 60 次/小时）；如果 fork 或改仓库名，修改 `src/app/github-release.ts` 里的 `GITHUB_REPO` / `RELEASE_TAG_PREFIX`。
- 后续发布只需递增 tag 版本号（例如 `concert-history-v0.1.1`）；App 会在数字版本比较后发现新版本。

**签名说明（重要）**：未配置 secrets 时工作流构建 debug APK。GitHub Actions 每次 runner 临时生成的 debug 签名不同，新 APK 无法覆盖安装旧版本（需要先卸载；卸载会清空本机 IndexedDB，可先用 WebDAV 同步或导出 ZIP 备份）。需要长期覆盖升级并保留本地数据时，请在仓库 `Settings → Secrets and variables → Actions` 配置固定 release keystore：

- `ANDROID_KEYSTORE_BASE64`：keystore 文件的 base64（单行）
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

有 JDK 的机器（或 GitHub Codespaces 终端）可这样生成 keystore（文件不要提交到仓库）：

```bash
keytool -genkeypair -v -keystore guanli-release.keystore -alias guanli -keyalg RSA -keysize 2048 -validity 10000
node -e "console.log(require('fs').readFileSync('guanli-release.keystore').toString('base64'))"
```

配置后工作流自动执行 `assembleRelease` 并输出同名 `guanli-android-<version>.apk`（release 签名）；后续版本使用同一 keystore 签名即可直接覆盖安装。iOS 云端构建需要 macOS runner 与苹果签名证书/描述文件，当前工作流只覆盖 Android。

## 验收与已知限制

### 手动验收清单（真机 / 浏览器）

- 主流程：新建演出（必填校验、枚举自动注册）→ 保存 → 列表分组卡片 → 详情就地编辑 → 编辑页「演出歌单」添加歌曲 / 添加章节 / 分配 / 一键填入歌手 / 复用歌单 / 复用歌曲 → 保存 → 回收站恢复 / 彻底删除。
- 离线：生产构建打开一次后断网，仍可打开应用壳、查看已有列表与新建记录；恢复网络或回到前台触发同步。
- 同步：设置页测试连接 / 保存配置 / 立即同步 / 错误提示 / 上次同步时间；两台设备（或两个浏览器 profile）验证合并、墓碑与图片懒下载。
- ZIP：导出后清空数据或换浏览器，分别走合并导入与覆盖导入（覆盖需二次确认）。
- 可访问性：键盘 Tab 走查弹层焦点陷阱、Esc 关闭与焦点归还；读屏抽查按钮/输入框可访问名称；移动端触控目标 ≥44px；对比度与安全区。
- 性能：Lighthouse（移动端）检查 PWA 可安装、离线壳、图片懒加载与首屏体积。
- 待真账号验证：坚果云 / pCloud / InfiniCLOUD 等服务的 CORS 响应头、ETag 稳定性、`If-Match` 412 行为、单文件大小与限频；浏览器开发环境用 `WEBDAV_PROXY_TARGET` 代理，移动端原生壳用 `capacitor-webdav-http` 原生 HTTP。
- 真机图片压缩：HEIC / 超大图 / EXIF 方向在 iOS 与 Android 上的表现需真机确认。
- 已知限制：同步为记录级 LWW（不做字段级合并）；设置同步按 `settingsUpdatedAt` 整组覆盖；多标签页通过 `navigator.locks` 串行同步，写入 / 同步 / 导入提交后经 `BroadcastChannel` 通知其他标签页刷新字典缓存，并静默刷新列表、详情、回收站与字段配置页（正在编辑的表单页不自动覆盖草稿）；schema 版本升级迁移策略已预留 `schemaVersion` 校验，尚未编写迁移脚本。
