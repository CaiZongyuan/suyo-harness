# SUYO · Phase 2–5 本地验收

2026-12-26。基于 [Phase 1](phase-1.md) 的 `c6cdbcd8`，上游仍为 `0fbfdfe2c7e9db12a7f92d01aad14841dfe62859`。本次以真实 Claude Code、原有 ACP Replay、Chromium、Windows Electron 和 WSL2 Ubuntu 验证四阶段的首个可运行版本。SUYO 是基于 T3 Code MIT 源码的非官方独立构建。

## 先运行

1. 选择 `release/phase5/SUYO-Setup-0.1.18-x64.exe`。`release` 根目录另有早期 Phase 1 安装包。两者沿用同一版本号。新版本已包含生成式 UI、线程工具栏的 Artifacts 和服务端适配器。
2. 将 `SUYO-Extensions.zip` 解压到固定目录，例如 `D:\SUYO-Extensions`。扩展包另附官方 CLI、两个通用 Skill 和独立的 Data Studio。Node 22.18+ 可运行扩展，开发仓库使用 Node 26.15.1。以下命令在解压目录或 fork 根目录执行。源码安装需先运行 `npm ci --prefix integrations/open-artifacts --ignore-scripts`。
3. 退出目标 SUYO 实例，使用与该环境相同的基础目录。下例用于默认配置。自定义目录将 SUYO_HOME 指向服务器 --base-dir 的值。MCP 配置记录了 Node 和扩展的绝对路径，搬动后在 Settings → Tools 校正。

```powershell
$env:SUYO_HOME = Join-Path $env:USERPROFILE '.suyo'
node integrations/open-artifacts/suyo.mjs install
node integrations/open-artifacts/suyo.mjs daemon ensure
node integrations/open-artifacts/suyo.mjs daemon status
```

4. 启动 SUYO。已有配置时也可用 `node integrations/open-artifacts/suyo.mjs config` 查看需要填写的命令和环境变量。安装器只追加 `suyo-artifacts`，相同配置可重复执行，运行中的服务或同名冲突会让安装器提示手动处理。每台执行机各装一份。删除该环境 Settings → Tools 中的 MCP 条目即可解除工具接入。
5. 将 `skills/suyo-ui` 和 `skills/suyo-artifacts` 复制进目标项目的 `.agents/skills/`（Codex）或 `.claude/skills/`（Claude Code）。其他 Runtime 可把同一份说明作为 Agent Instructions。开始新会话加载工具和技能。测试提示可以用“使用 suyo-artifacts 在项目中创建一份可编辑的实验记录，正文包含样本 A 和数值 17，返回查看链接”，或“使用 suyo-ui 显示一个阈值滑块和均值、中位数选择器，等我确认再继续”。
6. 在已有线程的标题栏打开 Artifacts，选择 Thread 或 Project，点击 Open。编辑和评论使用官方页面。回到对应线程，使用 Review edits and comments，确认发送。首次用 Web 的 Preview Browser 时，上游需要在运行 Server 的机器安装自己的 Chromium，下载期间可稍后重试。

## Phase 2 · Open Artifacts

提交 `55fe7949`。新增 `integrations/open-artifacts/{package.json,package-lock.json,suyo.mjs}` 和 `skills/suyo-artifacts/SKILL.md`。直接接入 Settings → Tools 的 stdio 配置，本阶段没有上游源码补丁。官方 CLI 0.37.1 提供 daemon、类型、存储、编辑器、导出和 MCP。`--harness suyo --session-env T3CODE_THREAD_ID` 使用上游为每个 Agent 会话提供的线程标识。独立目录为 `<base>/userdata/open-artifacts`。内容的存放位置由官方 publish 的 location 决定，独立的 daemon 目录和文档实际文件夹是两个位置。

- 真实 Claude Haiku 5.5 在 Supervised 模式经两次工具审批完成 publish 和 Docs create，返回查看链接。停止并重启 SUYO Server 后，原线程保留。手动编辑器改动由 Claude 经读审批读回。CLI 与 MCP 还验证了带 ifRev 的更新和新的 stdio 会话读取。Codex 适配器会传递相同环境变量，本机 Codex CLI 缺少登录，未跑 Codex 在线回合。
- 初始化 MCP Apps 能力后发现 Artifact、ArtifactData、ArtifactComments、ShowArtifact 和 ArtifactPreview。实测 Claude 的 ShowArtifact 返回 `text/html;profile=mcp-app`，SUYO 线程出现隔离的 iframe 和 Send comments / Open in browser。内联内容受 CSP、iframe sandbox、客户端能力及存活会话限制。完整编辑走 Preview Browser。停止 Agent 会话后应先恢复会话再操作交互工具。
- 进程管理仍由官方实现处理。可在自己的终端执行 `node integrations/open-artifacts/suyo.mjs daemon stop` 或 `daemon restart`。官方保护模式会拒绝 Agent 代改设置和强制重启。空闲 daemon 退出后，用上述 ensure 或让 Agent 调用工具再刷新。旧消息中的回环端口可能过期。

参考 [官方接入指南](https://github.com/openartifactsai/open-artifacts/blob/main/docs/integrating.md) 和 [MCP Apps 宿主说明](../user/html-renders.md)。同步时检查运行时的 session-env 与 T3 的 stdio 环境继承。

## Phase 3 · Intelligence UI

提交 `2ff4f16c`。选型时对照了以下三个实现。

| 项目                                                                         | 协议、组件和依赖                                                                                             | 取舍                                                           |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| [OpenUI](https://github.com/thesysdev/openui)                                | OpenUI Lang、可定义组件库及增量解析，React 1.4.2 包依赖 lang-core、observability 和 devtools，另有移动端实现 | 可借鉴流式处理与跨端能力，首版只处理闭合的完整块               |
| [DSH Intelligence UI](https://github.com/MarkYangKp/dsh-intelligence-ui)     | DSH 1.2.0 插件，OpenUI fence、Markdown 自动编译和 44 个组件，注入 DSH chat renderer                          | 借鉴混合 Markdown 与局部代码块，保持普通文本和表格的原有语义   |
| [intelligence-ui](https://www.npmjs.com/package/@haowei2000/intelligence-ui) | 0.3.0 JSON 组件树、Ajv、校验修复、React / 浏览器和可选 Node 服务                                             | 借鉴显式事件与白名单，使用仓库已有的 Effect Schema 和 React 19 |

新增 `packages/suyo-genui`、`skills/suyo-ui/SKILL.md`。使用本地 v1 JSON 子集，示例见 Skill。仅在 `TimelineAssistantRows.tsx` 传入回复能力，在 `ChatMarkdown.tsx` 识别闭合的 `suyo-ui` 围栏。静态卡片、表格、柱图、单个表单与 slider、number、radio、select、text 可组合。未知版本、额外属性、重复或危险键、越界数字、超长和未闭合输入回退到代码。文本由 React 转义。确认前显示实际参数，复验后走原有 onSendAppMessage 和 startThreadTurn 队列。事件由宿主填入消息 ID，模型不能指定目标线程、工具和回调代码。

真实 Claude 输出表单，选取 23 和 Median 后确认，原会话回答 `23Median received`。ACP Replay 核对混排、非法块降级、三个控件、结构化回传及刷新。Web 和从新 NSIS 解出的桌面程序均渲染历史卡片。卡片在重载后按历史描述恢复，已提交参数作为用户消息保留；未提交的草稿和本地按钮状态仅存在于当前挂载期间。

原生 Mobile 的计划是两套客户端共享 `@suyo/genui/protocol` 的数据校验，用各自已有的滑块、选择器、列表和消息发送入口，采用窄屏单列与确认抽屉。当前原生端按普通代码块降级。同步时重点回归 Markdown 流处理、代码块位置信息和消息提交回调。

## Phase 4 · Artifact Workspace

提交 `847adf9d`。`packages/suyo-artifact-bridge` 通过官方 HarnessClient 发起只读列表查询，CLI 继续持有写入及评论生命周期。验证环境使用 Harness Kit 0.36.0 配合 CLI 0.37.1。0.37.1 的 Kit 尚未通过仓库的依赖最小发布时间策略，所选 0.36.0 通过冻结锁文件安装。独立原型也验证了 0.37.1 的 viewUrl。参考 [Harness Kit](https://github.com/openartifactsai/open-artifacts/tree/main/packages/harness-kit)。

- 新增 `GET /api/suyo/threads/:threadId/artifacts`，通过 `packages/contracts/src/environmentHttp.ts`、`apps/server/src/orchestration-v2/http.ts` 与 `packages/client-runtime/src/state/orchestration.ts` 接入原有环境认证。要求 orchestration 读写、preview 操作与 filesystem 读取能力。服务端只读取本环境的 daemon 注册信息，用 SUYO owner 和现存线程的项目归属筛选，忽略外部 origin、路径错配、无归属和已删除线程。浏览器收到白名单元数据和端口。daemon 令牌和本机文件路径留在执行机。
- `ChatView.tsx` 和 `chat/ChatHeader.tsx` 挂接 `chat/ArtifactLibraryButton.tsx`。按线程和项目浏览、类型、编辑标记、回到原线程、最后访问记录及刷新均复用当前环境。历史来自原有消息、Preview Tab 和官方库，本地只记录上次打开的标识。列表为一次官方查询的最近结果，上限 250，超过会提示。反馈为显式确认后的读取请求，评论原文由 Agent 在原权限下读取。当前没有后台自动唤醒。
- Web 从 4803 的历史链接恢复到 daemon 重新分配的 4800。右栏内编辑文档后，API 读到修订 11。创建一条真实批注，验证取消、确认及工具审批，Claude 经 Artifact 和 ArtifactComments 读到了 `Review note 42`。MCP 工具和右栏都沿用原有会话身份。
- Windows Chromium 配对 WSL2 Ubuntu 的 Linux Server，在该执行机创建 Docs，匿名库请求为 401，配对后为 200 并返回正确的线程归属。远程编辑依赖执行机的 Browser Host 或上游 Desktop 回环隧道，浏览器直接访问 localhost 指向自己的设备。daemon 只监听回环。跨物理机、Relay、第三方类型及多人共享库的细粒度权限仍需专门验收。此处隔离粒度为环境权限和项目下的归属，普通有权执行代码的用户仍受同一操作系统账户的权限约束。

另涉及应用清单、pnpm-lock.yaml、第三方声明扫描和产品开关。同步时检查 HTTP 合同、认证范围、线程投影、Preview 打开方式及客户端命令注册。

## Phase 5 · Data Studio 试点

独立仓库 `suyo-artifacts`，提交 `8ed77e7`，目录 `data-studio`。无 SUYO 源码依赖，外部宿主只需标准 Open Artifacts Page 和 CLI。独立运行 `node studio.mjs serve` 后访问 `http://127.0.0.1:4876`。操作协议与调用实例见扩展包内的 `data-studio/README.md` 和 `SKILL.md`。

在 SUYO 线程的终端中，把 `OPEN_ARTIFACTS_CLI` 设为已解压的 `integrations/open-artifacts/suyo.mjs` 绝对路径，然后以项目为当前目录执行下面的命令。将示例路径替换为安装位置。宿主在该线程提供 T3CODE_THREAD_ID，命令行独立启动的页面需要明确的会话归属才会进入该线程的库。

```powershell
$env:OPEN_ARTIFACTS_CLI = 'D:\SUYO-Extensions\integrations\open-artifacts\suyo.mjs'
$studio = 'D:\SUYO-Extensions\data-studio\studio.mjs'
node $studio new study.json
node $studio publish study.json
```

独立 CLI 与页面共享同一份数值模型、操作历史和复现逻辑。支持数值 CSV、JSON、散点图、线性拟合、相关系数、区间筛选和视图回放。Page 内使用官方文件版本守卫，独立服务使用 ETag。模拟数据测试从 640 行选出 285 行，刷新保留，CLI 读到同一统计结果，执行恢复后回到 640 行。实测在 Web 和桌面右栏打开。5 个独立测试覆盖到 50,000 行，未做跨设备帧率基准。当前类型登记为 Page，范围为单表数值探索。

## 构建、回归与后续

执行 [Phase 1 的依赖安装及构建步骤](phase-1.md)，另外安装上述 CLI。最终 `vp run build:desktop` 通过 6/6。用 `vp run dist:desktop:win:x64 --skip-build --output-dir release/phase5 --verbose` 复用实编 Rust monitor。NSIS 载荷 82 个文件，其中 40 个 Server 外置文件。解包后重跑原生校验并启动 Electron，验证历史卡片与 Data Studio。安装包 240,233,400 字节，SHA-256 为 `2ee850a6c2a4f5b226a6bab6483bd1daa555f25222b6d462408651742d8f64ae`。

本轮 Windows 定向回归 20 文件、430 项通过。Data Studio 单独 5 项通过。完整补丁可用 `git diff --name-status c6cdbcd8 847adf9d` 查看。当前交付是本地未签名包。Windows 系统安装、升级及卸载、macOS、Linux Desktop、原生移动端和全仓 CI 尚未执行。后续建议先做独立测试账号下的安装升级、原生移动渲染与跨主机隧道验证，再扩展第二个专业类型。
