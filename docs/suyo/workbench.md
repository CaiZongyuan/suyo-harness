# SUYO 工作台第一版

2026-12-27，Windows x64。基线为 T3 Code [0fbfdfe2](https://github.com/pingdotgg/t3code/commit/0fbfdfe2c7e9db12a7f92d01aad14841dfe62859)，上一版 SUYO 为 `9d38f60e`。本地安装包的源码为 `360c792c4ec6d5949e44ee27dd2e4e893ca39141`。

## 试用

- **设置 → 通用 → 工作台 → 显示开发工具**。新设备默认关闭。打开后，侧栏恢复 PR、问题和用量等入口，设置导航展开差异、源代码管理和工作树。当前选中的工作树、模型、运行环境、工具审批和错误仍可见。显示偏好只影响界面，授权由原有机制处理。
- **设置 → 通用 → 侧边栏 → 导航项**。标准和开发视图分别保存侧栏入口。已有导航偏好沿用在开发视图。**设置 → 外观 → 会话详情**可单独固定项目脚本、分支、编辑器等。两种视图共用详情里的手动选择和排序。工具调用默认收起成功项，已有显式设置优先。
- **设置 → 外观**或命令面板选择 SUYO Paper、原版主题或个人主题。首次使用 Paper 跟随系统明暗。旧版手动导入的同名主题有独立 ID。字体按本机字体栈回退。复制主题后可以用原编辑器调整字体、颜色和 CSS。
- **点击模型旁的圆环或详情卡的上下文行**。概览使用会话的窗口快照，按可用性展示剩余量、输入、缓存、输出和压缩阈值。时间线显示各轮最后一次窗口读数以及已完成的压缩，只比较同一提供方会话中相邻且都有读数的轮次。点击轮次查看主智能体的用量。构成按已加载的消息、工具预览与文件差异中的 Unicode 码点计数，点击分类进入内容搜索。展开工具项才走已有详情查询。

窗口快照、每轮总用量和文本构成有不同的统计口径。ACP 回放只报告当前窗口，时间线保留问题和时间。历史裁剪、折叠的工具输出、隐藏的系统提示和二进制附件均限制可见范围。界面无法据此还原发送给模型的完整请求。对原生 Mobile 客户端，本轮只涉及共享客户端设置默认值，工作台和查看器的原生页面待适配。

## 补丁记录

| 本地提交   | 维护位置                                                                                                                                                                                                                                                                          | 接入原因                                                                                                         |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `2d1d5ff0` | [Paper 主题](../../packages/suyo-product/src/paper.json) 和同目录的 `paper.ts`，Web 的 `index.html`、`vite.config.ts`、`themePalette.ts`、`useTheme.ts`、主题选择器、设置重置和命令面板                                                                                           | 使用同一组颜色完成首屏与运行时渲染，沿用主题文件解析器，避免用全局样式覆盖其他主题。                             |
| `4947d956` | [产品可见性](../../packages/suyo-product/src/visibility.ts)、`packages/contracts/src/settings.ts`，Web 设置、侧栏、会话详情、`ChatView.tsx`                                                                                                                                       | 客户端偏好需要随设备更新。只在展示处筛选，产品开关优先于个人偏好。                                               |
| `697a3fcb` | [共享计算](../../packages/client-runtime/src/state/suyoContext.ts)、[查看器入口](../../apps/web/src/components/chat/ContextInspector.tsx)、[报告](../../apps/web/src/components/chat/ContextReport.tsx)，接入 `ChatView.tsx`、`ComposerControlsBar.tsx`、`ThreadDetailsUsage.tsx` | 复用当前线程、环境、窗口快照与详情查询，延迟装载报告。沿用现有 client-runtime 包，未引入依赖、数据库或会话协议。 |
| `360c792c` | `NotificationSettings.tsx` 与 Web GT 语言目录                                                                                                                                                                                                                                     | 通知文案使用产品名，补齐工作台、上下文和既有成果入口的简体中文。其他语言新文案沿用英语回退。                     |

从 fork 根目录运行 `git diff --name-status 9d38f60e..360c792c` 可列出全部 42 个文件，其中 11 个是 GT 目录。当前补丁仍保留命令面板、快捷键与已有代码操作。低频工具和项目菜单可按实际使用反馈进一步筛选。

## 构建与回归

依赖和 Windows Rust 工具链见 [Phase 1](phase-1.md)。在已有冻结依赖的 fork 根目录运行下列 PowerShell 命令。

```powershell
$env:Path = (Resolve-Path node_modules/.bin).Path + ';' + $env:Path
$env:ELECTRON_RUN_AS_NODE = $null
$env:T3CODE_DEV_SEED = '0'
$env:T3CODE_DISABLE_AUTO_UPDATE = '1'
$env:T3CODE_HOME = Join-Path $env:TEMP 'suyo-workbench-qa'
vp.cmd test run apps/web/src/themeBoot.test.ts apps/web/src/hooks/useDefaultTheme.test.ts apps/web/src/themeCssHooks.test.ts apps/web/src/themePalette.test.ts packages/shared/src/themeCss.test.ts packages/shared/src/vscodeThemeImport.test.ts packages/shared/src/sidebarRowLayout.test.ts apps/web/src/components/chat/threadDetailsItems.test.ts apps/web/src/components/settings/settingsScopeNavigation.test.ts packages/client-runtime/src/state/contextWindow.test.ts apps/web/src/lib/contextWindow.test.ts packages/suyo-product/src/product.test.ts packages/contracts/src/settings.test.ts packages/client-runtime/src/state/suyoContext.test.ts apps/web/src/components/chat/MessagesTimeline.logic.test.ts --maxWorkers=2
$suyoFiles = @(git diff --name-only --diff-filter=ACM 9d38f60e..360c792c -- '*.ts' '*.tsx' '*.css')
node node_modules/@effect/tsgo/dist/effect-tsgo.cjs vp check @suyoFiles
vp.cmd run build:desktop
cargo build --locked --release --manifest-path native/resource-monitor/Cargo.toml --target x86_64-pc-windows-msvc
$env:T3CODE_DESKTOP_REUSE_RESOURCE_MONITOR = '1'
vp.cmd run dist:desktop:win:x64 --skip-build --output-dir release/workbench --verbose
```

- 15 个文件，227 项测试通过。27 个 TypeScript / TSX 文件通过格式、类型、Lint 与 Effect 检查。Web 的 `gt generate --check` 通过。Desktop 构建 6/6 成功。
- 本地无签名 NSIS 包 `release/workbench/SUYO-Setup-0.1.18-x64.exe`，240,222,408 字节，SHA-256 `008b1f647419ecb86fa50fe2e5350fc5c14d58e94d571d0ca43b696bd87aa457`。解开 `app-64.7z` 的 82 个文件后，`scripts/verify-windows-desktop-artifact.ts` 校验通过。实际启动解包的 Electron，切换中文和开发工具，重开 Web 测试会话，验证上下文分类搜索。另一个隔离配置的历史生成式卡片能呈现滑杆与表格。
- Web 在 1440×900 和 390×844 下使用隔离的本机服务器与 ACP Replay。两轮合成数据报告 26,880 / 128,000 Token。核对两处入口、四个视图、搜索、工具展开、关闭、明暗主题、切回原主题、刷新与导航固定。另一次回放拒绝文件编辑后请求结束，文件未创建，下一轮发送成功。每轮数值增减、提供方切换、回退和压缩用测试夹具覆盖。
- 本次验收限于本地 Windows 客户端与 Web。签名、系统安装卸载、在线模型、远程机器、原生移动端和其他桌面系统仍待本版验证。以前的集成与外部工具要求见 [Phase 2–5](phase-2-5.md)。

## 定期同步

建议每周或在上游发布修复时先做一次合并预演。以下命令仅更新远程跟踪引用并计算合并结果。`merge-tree` 返回 0 表示文本层可以自动合并，返回 1 时下面会列出有冲突的路径。

```powershell
git fetch --no-tags upstream main
git merge-base suyo upstream/main
git rev-list --count suyo..upstream/main
git merge-tree --write-tree --name-only --no-messages suyo upstream/main
```

2026-12-27 实测上游 [f8cbedda](https://github.com/pingdotgg/t3code/commit/f8cbeddab85969ee095ce46eee15789b68a9f107) 相比基线有 157 个提交、582 个文件变化。本轮 42 个文件中 15 个也被上游修改，含 11 个语言目录、`index.html`、`ChatView.tsx`、`settingsSearch.ts` 和 `client-runtime/package.json`。与 `360c792c` 试合并返回 0。安装包基于原基线，预演结果尚未做合并后回归。

正式同步时从干净的 `suyo` 创建 `sync/t3-YYYYMMDD`，合并固定的上游 SHA 并登记基线。浅克隆找不到共同祖先时，先用 `git fetch --deepen=200 upstream main` 补齐历史。优先检查产品标识、存储和更新地址，再核对首屏主题、两个视图下的新入口、会话详情、审批及上下文数据。使用冻结锁文件安装，运行上面的测试、构建、解包与回放，验收通过后再快进 `suyo`。现有本地仓库仅配置 `upstream`，正式分发由独立渠道管理。
