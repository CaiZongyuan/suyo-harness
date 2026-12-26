# SUYO · 源码基线与实施顺序

2026-12-26，Windows x64。独立浅克隆的 `upstream/main` 固定于 [0fbfdfe2c7e9db12a7f92d01aad14841dfe62859](https://github.com/pingdotgg/t3code/commit/0fbfdfe2c7e9db12a7f92d01aad14841dfe62859)，Desktop 和 Server 清单版本 0.1.18。分支 `suyo`。

## 原版验证

Node 26.15.1、pnpm 12.26.0、Vite+ 1.9.0。按锁文件安装根、Web、Desktop、Server、scripts、检查插件和传递依赖，共 43/59 个工作区。`vp run build:desktop` 退出 0，6/6 成功，工作树干净。CSS scroll-marker、浏览器 external 和 CJS import.meta 等警告已存在。Rust resource-monitor 在 x86_64-pc-windows-msvc 的 locked release 编译通过。基线止于 bundle，安装包在衍生版阶段验证。

## 复用与扩展入口

| 位置                                                     | 源码结论及决策                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| apps/web、apps/desktop                                   | React 19、TanStack Router、Vite。Electron 44 主进程管理后端、窗口、IPC、预览和升级。preload 注入 getAppBranding，Web 用 branding.ts / branding.logic.ts 拼接阶段、项目和会话标题。将配置接入 DesktopEnvironment、Web 回退和 Vite 首屏。自定义前端可换渲染器，安装身份仍归宿主。                                                                     |
| apps/server、packages/contracts、packages/client-runtime | Node / Effect 4、HTTP 与 WebSocket RPC、客户端多环境状态。orchestration-v2 中 Orchestrator 决策、EventSink 事务保存事件及投影、EffectWorker 执行副作用。provider-* 适配 CLI。复用配对、权限、会话、审批、SQLite 和重连。环境拥有文件和执行进程。                                                                                                    |
| apps/mobile、apps/mobile-nitro                           | Expo / React Native 与 Nitro 两套客户端，共享合同和运行时，各有导航和资源。Web 壳覆盖桌面及移动浏览器。原生发布另需 Expo variant、Nitro 工程、双端签名、推送和关联域名验证。                                                                                                                                                                        |
| 导航和设置                                               | SidebarChrome 用 useHiddenNavigationEntries 保存个人偏好。SettingsSidebarNav、settingsSearch、useAvailableSettingsSearchItems 与 CommandPalette 共用部分入口。服务端 T3CODE_FEATURE_FLAGS 控制秘密提供方等能力，产品可见性在客户端与个人偏好组合。                                                                                                  |
| 会话和右栏                                               | TimelineAssistantRows → ChatMarkdown，另有 HtmlRenderTimelineRow、McpAppTimelineRow。McpAppFrame 用 allow-scripts allow-forms 隔离 iframe。RightPanelTabs / RightPanelSurfaceContent 分发文件、diff、终端和 PreviewPanel。FilePreviewPanel 有 Office 等预览，桌面 preview/Manager 持有浏览器。后续先验证外部 MCP 读写与回传，再评估消息分支和面板。 |
| 身份                                                     | CLI 支持 --base-dir、--port。桌面另有 DesktopStatePaths、DesktopUserData 及 Windows 历史配置迁移。包名、应用 ID、Linux 启动器、发布源分散在打包脚本和主进程。CLI、托管服务、桌面各有升级路径。单设环境变量无法覆盖这些默认值。                                                                                                                      |

## 测试与分发

Desktop 的 Vite+ 任务依赖 t3#build，后者依赖 Web，Server 把 Web 放进 dist/client。scripts/build-desktop-artifact.ts 暂存外部依赖、原生库、图标及服务端 ASAR，再执行 electron-builder。export-brand-icons 依赖 macOS Icon Composer，Windows 可复用 scripts/lib/icon-export.ts 和已锁定的 sharp。CI 覆盖静态检查、Vitest、浏览器和场景测试。windows-tests.yml 手动触发，release-desktop.yml 另验安装载荷。

[MIT](../../LICENSE) 要求保留 2026 T3 Tools Inc. 的版权和许可全文。[商标政策](../../TRADEMARK.md) 要求独立名称、图标和显著的非官方归属说明。保留 third-party-licenses.config.json、third-party-licenses、Web 第三方声明插件和许可证页面。分发前逐目标核查 Electron / Chromium、字体、ONNX、可选原生依赖和嵌入素材的许可文件。

## Phase 1 顺序

1. 以一个私有包管理品牌、占位图形和开关。接入 Vite、主进程和打包器，隔离应用存储、安装身份、更新源。
2. 在导航、设置搜索、命令和工具入口叠加可见性。服务器继续逐方法鉴权。
3. 复跑构建、定向测试、NSIS 自检、桌面和 Web 冒烟以及 Ubuntu 配对，记录限制和补丁清单。

同步时重点看锁文件、资源生成、早期启动、更新策略、ASAR 校验、导航与设置路径。新增菜单和发布工作流需要重新核对产品默认值。
