# SUYO · Phase 1 构建和验收

2026-12-26，分支 `suyo`。构建提交 `025f61272a6f3c5bb8430e98cc83cde766519833`，上游 `0fbfdfe2c7e9db12a7f92d01aad14841dfe62859`。查看[原版基线和架构](phase-0.md)。这是基于 T3 Code MIT 源码的非官方独立版本，与 T3 Tools, Inc. 无隶属关系。

## 产物与状态

- Windows x64 本地无签名 NSIS 安装包 `release/SUYO-Setup-0.1.18-x64.exe`，240,173,382 字节。SHA-256 为 `a79a017375ef6aee20a36431e03aa91df700d161cb2b2e7a3ca681c4d1c00677`。版本沿用此次上游清单，构建只保存在本机。
- Web 出口为 `apps/web/dist/index.html`。Server 出口为 `apps/server/dist/bin.mjs`，静态资源位于相邻的 `client/`。本地运行依赖工作区安装的原生库。桌面入口为 `apps/desktop/dist-electron/boot.cjs`。这些输出和安装包在 Git 忽略目录中。
- 已验证 Windows 及 Ubuntu 前台 Server、Windows 浏览器、从 NSIS 解出的 Electron 应用。正式签名、系统安装与卸载、在线模型实单、原生移动客户端及其他桌面平台仍待验收。Phase 2 保持待启动。

## 产品配置

- [product.ts](../../packages/suyo-product/src/product.ts) 集中配置名称、安装包前缀、标识、端口、站点、更新源、主题配色和 64 单位占位图形。`local.suyo.harness`、`https://suyo.example` 及维护人地址为本地占位。官网链接在占位状态下从关于页隐藏。隐私和移动下载地址为空时隐藏对应入口。修改后重新构建。`apps/desktop/package.json` 的 productName 是 Electron 在源码模式下读取的静态回退，改名时一并核对。
- [visibility.ts](../../packages/suyo-product/src/visibility.ts) 组合产品与个人偏好。默认显示 Git、代码审查、Issues 和 Usage，隐藏 Wrapped 与命令面板的上游问题诊断。可把 `git` 设为 `false` 隐藏分支、工作树、仓库、Git 操作与关联审查入口，或单关 `codeReview` 控制 diff、PR 入口。`hiddenSettings` 接受 `/settings/labs` 等路径。通用设置和归属、许可证入口始终可达。`tools` 控制项目脚本、外部编辑器和自定义前端等入口，`brandMark` 控制侧栏图形。`intelligenceUi` 和 `artifacts` 是后续功能的关闭状态声明。
- 开关只处理已接入的 UI。消息内历史内容、Git 工具、快捷键、直接链接、服务端能力和 RPC 仍受上游本身的规则约束。保留原有权限、会话、传输、编排、存储和各提供方适配器。
- 默认 `~/.suyo/userdata`，开发模式为 `~/.suyo/dev`。Windows Electron 使用 `%APPDATA%/suyo` 或 `suyo-dev`，协议 `suyo://`、`suyo-dev://`，Server 从 4773 起选端口。保留显式 `--base-dir` 和 `T3CODE_HOME` 覆盖，运行前检查当前 shell 是否指定了其他实例。打包版仅在自身目录保留兼容 CLI，首次启动默认关闭向 PATH 安装 `t3`。
- `updateFeed` 为空时桌面、CLI、自更新和依赖下载发行档的后台服务安装关闭。打包器使用 `--publish never`，忽略 CI 仓库变量推导的更新源。自建源需要独立 HTTPS 域名、Electron 通道清单、对应 CLI 归档和校验文件。SSH 自动部署需要可用的独立运行时或明确的独立镜像。`releasePackage` 为空时关闭 npm 发行查询。现阶段用前台 Server 和直接配对。

## Windows 复现

使用 Node 26.15.1、pnpm 12.26.0、Vite+ 1.9.0 和 Electron 44.13.3。PowerShell 在 fork 根目录执行。全局安装的其他 Node 版本可能导致运行结果不同。机器需要 Python 3、Rust MSVC x64 目标和可用的 C++ 链接环境。

```powershell
pnpm --filter '@t3tools/monorepo' --filter '@t3tools/scripts...' --filter '@t3tools/web...' --filter '@t3tools/desktop...' --filter 't3...' --filter './oxlint-plugin-t3code' install --frozen-lockfile
$env:Path = (Resolve-Path node_modules/.bin).Path + ';' + $env:Path
$env:ELECTRON_RUN_AS_NODE = $null
$env:T3CODE_DEV_SEED = '0'
$env:T3CODE_HOME = Join-Path $env:USERPROFILE '.suyo'
vp.cmd run build:desktop
cargo build --locked --release --manifest-path native/resource-monitor/Cargo.toml --target x86_64-pc-windows-msvc
$env:T3CODE_DESKTOP_REUSE_RESOURCE_MONITOR = '1'
vp.cmd run dist:desktop:win:x64 --skip-build
Get-FileHash release/SUYO-Setup-0.1.18-x64.exe
```

本机 44/60 个工作区按现有锁文件安装。使用 npm 官方 registry 与本地 pnpm 缓存，Electron 下载使用 npmmirror。`vp run dist:desktop:win:x64` 单独运行时，默认预检要求 Visual Studio C++、SDK 和 Spectre 库齐全，本机未通过该组合检查。上面采用上游 CI 支持的复用路径，先用 Cargo 实编再复用，`--skip-build` 依赖紧邻打包前的成功 bundle。临时目录采用普通 Windows TEMP，隐藏目录段会使 ASAR 的原生文件 glob 漏配。调试时可追加 `--keep-stage --verbose`。

```powershell
node apps/server/dist/bin.mjs serve --host 127.0.0.1 --port 4773
```

在浏览器打开控制台打印的配对地址。在另一个使用相同数据目录的终端执行 `node apps/server/dist/bin.mjs pair` 可签发新的一次性地址。直接打开静态 HTML 缺少认证与 RPC 服务。

## Ubuntu 及远程连接

Ubuntu x64 独立部署时安装同版 Node、pnpm、libatomic1，按上面的过滤范围本机安装依赖，再运行下列命令。复制产物时需携带匹配 Linux 的外部依赖，保留 `dist/client` 和代码分块。

```sh
pnpm exec vp run --filter t3 build
node apps/server/dist/bin.mjs serve --host 127.0.0.1 --port 48893 --base-dir ~/.suyo
```

本次使用 WSL2 Ubuntu 24.04、Linux Node 26.15.1 及独立临时目录。沿用 .pnpmfile.cjs 在 Windows 同时安装的 Linux x64/glibc 依赖，通过 WSL 回环转发由 Windows Chromium 访问 Ubuntu 提供的 Web 和 API。另一台主机可用同端口 SSH 本地转发 `ssh -N -L 48893:127.0.0.1:48893 user@host`，再打开远端签发的回环配对地址。实测范围为 WSL2，独立物理机、公网中继、systemd 持久服务、跨域托管 Web 和桌面内置 WSL 运行时仍待验证。

## 验证记录

| 检查                                | 结果                                                                                                                                                                                                                                                                                   |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 原版与最终版 `vp run build:desktop` | 各 6/6 通过。Windows 预打包的 Rust monitor 编译通过。                                                                                                                                                                                                                                  |
| NSIS                                | 上游校验 82 个文件，含 40 个 Server 外置文件，低于 90 上限。从最终安装包解出 app-64.7z 再解包，重跑 verify-windows-desktop-artifact 通过。检查两个 ASAR 中 MIT 全文、第三方声明、图标、PWA 清单和提交号。                                                                              |
| 真实 Electron                       | 从解出的应用启动，隔离 AppData 和后端目录，欢迎页进入主界面，点击 Settings → About。IPC 确认 SUYO (Beta)、配置目录 suyo、updates enabled = false。校验包内图标与生成文件逐字节相同。没有在宿主执行安装、卸载或升级。                                                                   |
| Web × 2                             | Windows 48892、Ubuntu 48893。两次浏览器认证和会话查询均为 HTTP 200，WebSocket 收到帧，进入欢迎页与关于页，核对品牌、图标、隐藏的 Wrapped、许可证及会话。                                                                                                                               |
| Windows 回归                        | 23 个文件 462 项通过，覆盖配置、菜单与搜索逻辑、深链接、认证、会话、Codex 适配器、工具记录、事件提交、消息摄取和打包。模拟提供方与真实浏览器测试分开运行。                                                                                                                             |
| CLI 与 WSL                          | 另加 DesktopCliCommand.test.ts 后整批 465 通过、2 失败、2 跳过。该文件在同 SHA 的未改上游同样 3 通过、2 失败、2 跳过，涉及 Unix PATH 链接与 Windows symlink EPERM。Ubuntu 重跑此文件和 DesktopWslEnvironment.test.ts 共 18/18 通过，另选 SSH 镜像和版本测试 4/4 通过。不同批次有重叠。 |
| 静态检查                            | 73 个变更 TS/TSX 文件通过格式、Effect lint 和类型检查。过滤安装缺少 marketing 的 Astro，根 `vp run check` 计划阶段失败，直接调用其 Effect 检查步骤。未跑全仓 CI 和全语言目录生成。                                                                                                     |

```powershell
vp.cmd run --filter @suyo/product test
$files = @(git diff --name-only --diff-filter=ACM 0fbfdfe2 HEAD -- '*.ts' '*.tsx')
node node_modules/@effect/tsgo/dist/effect-tsgo.cjs vp check @files
$suites = @(
  'apps/desktop/src/app/DesktopEnvironment.test.ts'
  'apps/desktop/src/app/DesktopAppIdentity.test.ts'
  'apps/desktop/src/app/DesktopUserData.test.ts'
  'apps/desktop/src/app/DesktopEarlyElectronStartup.test.ts'
  'apps/server/src/auth/PairingGrantStore.test.ts'
  'apps/server/src/auth/SessionStore.test.ts'
  'apps/server/src/orchestration-v2/ProviderSessionManager.test.ts'
  'apps/server/src/orchestration-v2/toolItemStorage.test.ts'
  'apps/server/src/orchestration-v2/Adapters/CodexAdapter.test.ts'
  'apps/server/src/orchestration-v2/EventSink.test.ts'
  'packages/suyo-product/src/product.test.ts'
  'apps/web/src/components/chat/threadDetailsItems.test.ts'
  'apps/web/src/components/settings/settingsSearch.test.ts'
  'apps/web/src/components/settings/settingsScopeNavigation.test.ts'
  'packages/shared/src/remote.test.ts'
  'packages/shared/src/promptLinks.test.ts'
  'packages/shared/src/codexAuthHandoff.test.ts'
  'packages/shared/src/providerAuthReturnUrl.test.ts'
  'scripts/build-desktop-artifact.test.ts'
  'apps/desktop/src/app/DesktopPreReadyPlatform.test.ts'
  'apps/desktop/src/wsl/DesktopWslEnvironment.test.ts'
  'apps/server/src/orchestration-v2/RestartBackgroundNote.test.ts'
  'apps/server/src/orchestration-v2/ThreadMessageIntake.test.ts'
)
vp.cmd test run @suites --maxWorkers=3
```

## 补丁与同步

共修改 78 个上游文件，含 11 个测试文件。下表列出触及的目录和原因，命令给出完整逐文件清单。只有 `packages/suyo-product` 一个新增工作区，图标生成放在 `scripts/lib/suyo-assets.ts`。

| 提交       | 维护位置及原因                                                                                                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `89d9228d` | 记录 Phase 0 源码基线。                                                                                                                                                                |
| `cca4ad6a` | 新产品包、6 份调用方清单、锁文件及第三方许可扫描。新增本地 workspace 链接，扫描器精确识别自有包。                                                                                      |
| `b450e979` | Desktop 启动、身份、旧数据导入、协议、WSL，Server 默认目录、端口、启动服务、更新策略，shared 身份返回链接和 SSH。多处硬编码原版名称与目录，且 Desktop 早期引导脚本需要显式内联产品包。 |
| `0af4a568` | Vite 首屏、图标、标题、PWA、NSIS 和打包资产。Server 在复制 Web 后会再覆盖图标。Windows 跳过生成 289 个散文件的 afterPack 字节码预热，继续使用运行时缓存，保留原生模块和总文件数校验。  |
| `025f6127` | 导航、命令面板、线程详情、设置分组、搜索、路由与首屏。用户设置与产品可见性分别计算。                                                                                                   |

```sh
git diff --name-status 0fbfdfe2 025f6127
git log --oneline 0fbfdfe2..HEAD
git fetch upstream main
git merge-base HEAD upstream/main
```

<details>
<summary>逐目录展开 78 个上游文件</summary>

| 路径                                 | 原有文件                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/desktop`                       | `package.json`、`vite.config.ts`                                                                                                                                                                                                                                                                                                                                                              |
| `apps/desktop/resources`             | `installer.nsh`                                                                                                                                                                                                                                                                                                                                                                               |
| `apps/desktop/src/app`               | `DesktopApp.ts`、`DesktopAppIdentity.test.ts`、`DesktopAssets.ts`、`DesktopCliCommand.test.ts`、`DesktopEarlyElectronStartup.ts`、`DesktopEnvironment.test.ts`、`DesktopEnvironment.ts`、`DesktopLegacyLocalStorage.ts`、`DesktopLinuxUrlHandler.ts`、`DesktopPreReadyPlatform.test.ts`、`DesktopStartupRecovery.ts`、`DesktopStatePaths.ts`、`DesktopUserData.test.ts`、`DesktopUserData.ts` |
| `apps/desktop/src`                   | `compileCache.ts`                                                                                                                                                                                                                                                                                                                                                                             |
| `apps/desktop/src/electron`          | `ElectronProtocol.ts`                                                                                                                                                                                                                                                                                                                                                                         |
| `apps/desktop/src/updates`           | `DesktopUpdatePolicy.ts`                                                                                                                                                                                                                                                                                                                                                                      |
| `apps/desktop/src/wsl`               | `DesktopWslEnvironment.test.ts`、`DesktopWslEnvironment.ts`、`wslCliCommand.ts`                                                                                                                                                                                                                                                                                                               |
| `apps/server`                        | `package.json`                                                                                                                                                                                                                                                                                                                                                                                |
| `apps/server/src/cli`                | `browser.ts`、`serverCommand.ts`、`serverFlags.ts`                                                                                                                                                                                                                                                                                                                                            |
| `apps/server/src/cloud`              | `bootService.ts`、`npmRelease.ts`                                                                                                                                                                                                                                                                                                                                                             |
| `apps/server/src`                    | `config.ts`、`httpCors.ts`、`os-jank.ts`、`serviceLauncher.ts`                                                                                                                                                                                                                                                                                                                                |
| `apps/server/src/policy`             | `managedUpdates.ts`                                                                                                                                                                                                                                                                                                                                                                           |
| `apps/web`                           | `index.html`、`package.json`、`vite.config.ts`                                                                                                                                                                                                                                                                                                                                                |
| `apps/web/src`                       | `branding.ts`、`legalLinks.ts`                                                                                                                                                                                                                                                                                                                                                                |
| `apps/web/src/components`            | `ChatView.tsx`、`CommandPalette.tsx`、`HostedEmptyState.tsx`、`T3Wordmark.tsx`、`desktopUpdate.logic.ts`、`t3WordmarkPath.ts`                                                                                                                                                                                                                                                                 |
| `apps/web/src/components/chat`       | `TimelineAssistantRows.tsx`、`threadDetailsItems.ts`                                                                                                                                                                                                                                                                                                                                          |
| `apps/web/src/components/onboarding` | `DesktopSignInStep.tsx`、`WelcomePage.tsx`                                                                                                                                                                                                                                                                                                                                                    |
| `apps/web/src/components/preview`    | `PreviewPanel.tsx`、`PreviewView.tsx`                                                                                                                                                                                                                                                                                                                                                         |
| `apps/web/src/components/settings`   | `SettingsPanels.tsx`、`SidebarNavigationSettings.tsx`、`TelemetrySettings.tsx`、`settingsScopeNavigation.ts`、`settingsSearch.ts`                                                                                                                                                                                                                                                             |
| `apps/web/src/components/sidebar`    | `SidebarChrome.tsx`                                                                                                                                                                                                                                                                                                                                                                           |
| `apps/web/src/components/ui`         | `standalone-page.tsx`                                                                                                                                                                                                                                                                                                                                                                         |
| `apps/web/src/lib`                   | `bootError.ts`                                                                                                                                                                                                                                                                                                                                                                                |
| `packages/shared`                    | `package.json`                                                                                                                                                                                                                                                                                                                                                                                |
| `packages/shared/src`                | `cliRelease.ts`、`codexAuthHandoff.ts`、`promptLinks.test.ts`、`promptLinks.ts`、`providerAuthReturnUrl.test.ts`、`providerAuthReturnUrl.ts`、`remote.test.ts`、`remote.ts`                                                                                                                                                                                                                   |
| `packages/ssh`                       | `package.json`                                                                                                                                                                                                                                                                                                                                                                                |
| `packages/ssh/src`                   | `tunnel.test.ts`、`tunnel.ts`                                                                                                                                                                                                                                                                                                                                                                 |
| `.`                                  | `pnpm-lock.yaml`                                                                                                                                                                                                                                                                                                                                                                              |
| `scripts`                            | `build-desktop-artifact.test.ts`、`build-desktop-artifact.ts`、`dev-runner.ts`、`package.json`                                                                                                                                                                                                                                                                                                |
| `scripts/lib`                        | `brand-assets.ts`、`third-party-licenses.ts`                                                                                                                                                                                                                                                                                                                                                  |

</details>

当前仓库使用深度 30 的浅克隆。若找不到共同祖先，先运行 `git fetch --deepen=200 upstream main` 直到取回共同历史。保持干净工作树，从 `suyo` 创建同步分支，合并 `upstream/main`，记录合并使用的完整 SHA、日期、变更补丁及验证结果。优先检查资源生成、协议和存储常量、后台更新路径、打包依赖、菜单与设置清单。重新安装锁定依赖，执行上述测试、构建与解包启动。仅配置了 upstream，本地提交尚未推送。

## 后续验收

正式分发前补齐正式素材、网站和隐私说明，复核剩余的上游帮助、错误文案、翻译、GitHub 集成标志与 CLI 兼容名称，以及 macOS / Linux 安装素材和原生移动身份。当前保留上游各平台源码和工作流。签名、发布和更新镜像另行配置。建议下一轮先用独立 Windows 测试用户执行安装、升级和卸载，并验证真实模型的一轮工具审批和重连。验收后再进行 Open Artifacts 的单类型闭环。
