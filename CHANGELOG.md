# Changelog

## Unreleased

## 2.3.2 - 2027-01-02

北京时间 12:29:31 发布稳定版 [v2.3.2](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.3.2)。[PR #142](https://github.com/wicm84266964/Ant-Code/pull/142) 合并后，标签指向 `b77a437f1440b3d6c3c3596e7e922dc4df7b757a`。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/53247461375)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/53247874086) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/53248326160) 均通过。

Windows 正式仓单元与集成套件共 1,768 项，首轮 1,767 项通过，0 跳过。源码更新保护用例等待准备状态超时，按原条件单独复验通过。Linux 主分支同套件 1,759 项通过，9 项跳过。两端 Dashboard 浏览器测试均为 51 项通过，0 跳过。

- TUI 和行式 CLI 的 SuperAgent 主控先说结果和仍影响使用的问题。接续派发沿用已确认的目标和授权，减少重复说明。
- 分身直接回复时，主聊天保留结论、关键证据、阻塞和交付文件。单列的核验明细可在任务详情查看。需要详细分析时可直接追问。
- Dashboard 普通会话、派发回执校验和工具审批保持不变。无需迁移配置。使用 Node.js 24 在新版源码目录运行 `npm ci`，等在途任务结束后，在终端选择「关闭后台」并重新启动 `ant-code`。

[2.3.2 中文说明](https://github.com/wicm84266964/Ant-Code/blob/v2.3.2/docs/releases/2.3.2-superagent-replies_zh.md)

## 2.3.1 - 2027-01-01

北京时间 10:18:58 发布稳定版 [v2.3.1](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.3.1)。[PR #140](https://github.com/wicm84266964/Ant-Code/pull/140) 合并后，标签指向 `9c1ca91370dc02300cbb0b5b222deff8c7ef2826`。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/53073946841)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/53074399496) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/53074886513) 均通过。

Windows 正式仓单元与集成套件共 1,766 项，首轮 1,765 项通过，0 跳过。父进程退出检查单独复验通过。Linux 主分支同套件 1,757 项通过，9 项跳过。两端 Dashboard 浏览器测试均为 51 项通过，0 跳过。

- TUI 和行式 CLI 的 SuperAgent 主控统一核对任务回执。模型声称已派发却没有工具回执时，主控在可调用工具的轮次自动纠正一次，再次虚报会明确提示未创建任务。
- 编号或状态与实际回执冲突时，主控显示真实派发结果，避免重复启动。回看历史时区分已确认的派发和未经确认的消息，保留原始聊天记录。
- 现有模型、网关、权限和会话无需迁移。使用 Node.js 24 在新版源码目录运行 `npm ci`。等在途任务结束后，在终端选择「关闭后台」并重新启动 `ant-code`。旧任务不会自动补派。

[2.3.1 中文说明](https://github.com/wicm84266964/Ant-Code/blob/v2.3.1/docs/releases/2.3.1-dispatch-receipts_zh.md)

## 2.3.0 - 2026-12-28

北京时间 10:17:07 发布稳定版 [v2.3.0](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.3.0)。[PR #138](https://github.com/wicm84266964/Ant-Code/pull/138) 合并后，标签指向 `c8b8ff721e70e258a5bc99d59cce0699a2e9e9b4`。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/52207247586)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/52207769856) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/52208292884) 均通过。

Windows 正式仓单元与集成套件共 1,762 项，首次通过 1,761 项，0 跳过。后台重启用例在同文件 5 项复验中通过。Linux 主分支同套件 1,753 项通过，9 项跳过。两端 Dashboard 浏览器测试均为 51 项通过，无跳过。Windows 另有独立浏览器用例 1 项通过。

- 在 TUI 和 Dashboard 的普通任务中直接使用网页、桌面控件和截图。隔离浏览器可并行，同一目标和前台输入会排队。对主控说「先别动我的电脑」即可暂停，也可用 `/computer` 或 Dashboard 侧栏接管和恢复。
- 改进文档、代码仓库和论文检索。网页读取支持正文定位、续读及可选的浏览器渲染。MCP 支持按需查看工具参数、跨轮复用连接和 Streamable HTTP。
- Dashboard 统一菜单、设置和移动端常用控件的外观。已有配置和会话无需迁移。使用 Node.js 24 在新版目录执行 `npm ci`，等待在途任务结束后关闭后台并重新启动。浏览器操作需本机安装 Edge、Chrome 或 Chromium。
- 桌面操作受本机授权限制。macOS 驱动尚未实机编译与签名，原生电脑协议仅使用模拟网关验证。独立脚本和第三方 MCP 可能不受统一队列控制。

[2.3.0 中文说明](https://github.com/wicm84266964/Ant-Code/blob/v2.3.0/docs/releases/2.3.0-computer-control-and-web_zh.md) · [电脑操控指南](https://github.com/wicm84266964/Ant-Code/blob/v2.3.0/docs/deployment/computer-control_zh.md) · [搜索与 MCP 配置](https://github.com/wicm84266964/Ant-Code/blob/v2.3.0/docs/deployment/mcp-and-web_zh.md)

## 2.2.5 - 2026-12-27

北京时间 16:24:33 发布稳定版 [v2.2.5](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.2.5)。[PR #136](https://github.com/wicm84266964/Ant-Code/pull/136) 合并后，标签指向 `7ba6b000c183bc311733cee9b0d688de4082b44c`。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/52080108831)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/52080575558) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/52081044652) 均通过。

Windows 正式仓单元与集成测试 1,736 项通过，无跳过。Linux 主分支同套件 1,727 项通过、9 项跳过。两端 Dashboard 浏览器测试均为 49 项通过，无跳过。

- SuperAgent 按本次工作量分派任务。局部改动可用快速影分身，排查和修复由克隆体独立处理，需要分工时才启用子智能体。
- 工作范围扩大时可在原会话升级，返工只需小改时可以切回快速执行。切换时保留已有消息前缀和工具目录，继续按当前权限执行。
- 项目和通用任务的需求确认会在主控输入区空闲时自动打开。多个问题依次显示，答复后保留主控草稿，无需进入项目查找。
- 使用 Node.js 24 在新版目录运行 `npm ci`。等在途任务结束后选择「关闭后台」，再启动 `ant-code`。现有配置和会话无需迁移。

[2.2.5 中文说明](https://github.com/wicm84266964/Ant-Code/blob/v2.2.5/docs/releases/2.2.5-superagent-task-routing_zh.md)

## 2.2.4 - 2026-12-26

北京时间 16:03:21 发布稳定版 [v2.2.4](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.2.4)。[PR #134](https://github.com/wicm84266964/Ant-Code/pull/134) 合并后，标签指向 `f8f870a4a2a0e08d188d4e1910bfa5585369391e`。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/51918243545)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/51918670227) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/51919156768) 均通过。

Windows 正式仓首轮有 1 项模拟崩溃恢复测试等待文件锁超时，父测试同时计为失败。该文件 5 项复验全部通过，单元与集成测试按用例去重共 1,731 项通过，无跳过。Linux 主分支同套件 1,722 项通过、9 项跳过。两端 Dashboard 浏览器测试均为 49 项通过，无跳过。

- 子智能体提前整理阶段汇报时，进度会说明具体原因，例如运行超时、工具输出超限或联网搜索失败。主控和其他任务可继续运行。
- 在 SuperAgent 终端执行 `/model refresh`，刷新当前渠道后直接打开模型选择器，定位到首个新增模型。左右键切换渠道，上下键选择模型，按 Enter 才切换主控模型。等待期间已开始输入时会保留草稿。
- 手动执行 `/compact` 或自动压缩对话时，底栏和 `/status` 显示「主控压缩中」。
- 使用 Node.js 24 在新版目录运行 `npm ci`。等在途任务完成后选择「关闭后台」，再启动 `ant-code`。现有配置和会话无需迁移。

[2.2.4 中文说明](https://github.com/wicm84266964/Ant-Code/blob/v2.2.4/docs/releases/2.2.4-superagent-progress-and-model-refresh_zh.md)

## 2.2.3 - 2026-12-26

北京时间 14:19:34 发布稳定版 [v2.2.3](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.2.3)。[PR #132](https://github.com/wicm84266964/Ant-Code/pull/132) 合并后，标签指向 `57b0ad3dbac9dbb1faa726d3167eecd87141ba4e`。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/51907491707)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/51907914239) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/51908319307) 均通过。

Windows 单元与集成测试 1,728 项通过，无跳过。Linux 主分支同套件 1,719 项通过、9 项跳过。两端 Dashboard 浏览器测试均为 49 项通过，无跳过。

- 在 SuperAgent 终端输入 `/model`，用方向键和 Enter 选择操作。通过 `/model role` 在底部确认栏为分身、任务汇报、对话压缩或指定克隆体选模型，支持按渠道区分同名模型和设置思考档位。
- 需求确认框可用滚轮或 PgUp、PgDn 翻阅长问题和选项，回答区和确认按钮保持可见。
- 从总览进入的任务完成时，右栏自动回到顶部。主控草稿保留，回看历史和全屏阅读不受打断。
- 升级请使用 Node.js 24 运行 `npm ci`。等在途任务完成后选择「关闭后台」，再启动 `ant-code`。现有配置和会话无需迁移。

[2.2.3 中文说明](https://github.com/wicm84266964/Ant-Code/blob/v2.2.3/docs/releases/2.2.3-superagent-terminal-controls_zh.md)

## 2.2.2 - 2026-12-18

北京时间 11:46:04 发布稳定版 [v2.2.2](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.2.2)。[PR #130](https://github.com/wicm84266964/Ant-Code/pull/130) 合并后，标签指向 `7beaa1e89feefd1e82985ad8682ab2372928d0b7`。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/50218584780)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/50219175376) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/50219602652) 均通过。

Windows 单元与集成测试 1,719 项通过，无跳过。Linux 主分支同套件 1,710 项通过、9 项跳过。两端 Dashboard 浏览器测试均为 49 项通过，无跳过。

- 打开 SuperAgent 就能派发通用任务，支持并行执行、接续、独立工作目录和长期定时克隆体。已选项目保持不变。
- 首次通用任务授权和工具审批自动弹出。选择「授权」后，后续通用任务及定时克隆体可完全访问本机文件、命令和网络。可用 `/authorize general workspace` 恢复工作区权限。显式只读启动优先。
- 要继续开发已完成的通用任务时，可让主控将 `outputs` 复制为独立项目，原任务保留，新项目单独授权。
- 升级请使用 Node.js 24 运行 `npm ci`，等在途任务完成后选择「关闭后台」，再启动 `ant-code`。

[2.2.2 中文说明](https://github.com/wicm84266964/Ant-Code/blob/v2.2.2/docs/releases/2.2.2-superagent-general-tasks_zh.md)

## 2.2.1 - 2026-12-17

北京时间 14:51:12 发布稳定版 [v2.2.1](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.2.1)。[PR #128](https://github.com/wicm84266964/Ant-Code/pull/128) 合并后，标签指向 `3e402e49e63e2f8aca7ed2b41f2f334eb80692ea`。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/49994316979)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/49994890389) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/49995493214) 均通过。

Windows 单元与集成测试 1,715 项通过，Linux 主分支同套件 1,706 项通过、9 项跳过。两端浏览器测试均为 49 项通过。发布时 npm audit 报告 0 条已知漏洞，GitHub Dependabot 已将本次涉及的 8 条告警全部标为已修复。

- 更新 Dashboard 和 TUI 的渲染依赖，处理 7 条 DOMPurify 和 1 条 KaTeX 安全告警。Mermaid 12.4.1 和应用共用 KaTeX 0.18.10，并使用 DOMPurify 3.5.1。严格渲染设置保持不变。
- 下载新版源码后使用 Node.js 24 运行 `npm ci`。等在途任务结束后重启后台、TUI 和 Dashboard，刷新浏览器。配置与会话无需迁移。
- 之前导出的 HTML 图表预览含有旧版渲染库，请重新生成需要继续使用的预览。

[2.2.1 中文说明](https://github.com/wicm84266964/Ant-Code/blob/v2.2.1/docs/releases/2.2.1-renderer-security_zh.md)

## 2.2.0 - 2026-12-17

北京时间 13:55:20 发布稳定版 [v2.2.0](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.2.0)。[PR #126](https://github.com/wicm84266964/Ant-Code/pull/126) 合并后，标签指向 `ed5b6dd733a721e3838e36408409653fc68cf1d3`。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/49986519393)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/49987073233) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/49987550940) 均通过。

Windows 单元与集成测试 1,715 项通过，Linux 主分支同套件 1,706 项通过、9 项跳过，两端浏览器测试均为 47 项通过。

- 修复 SuperAgent TUI 长时间待机时重复快照导致的内存累积。空闲时每 15 秒接收一次轻量心跳，有变化时立即更新。新增本机内存采样和致命错误报告。
- Dashboard 快速模式保留项目规则、记忆与工作区提示。长会话按模型窗口分配压缩预算，保留证据编号和附件路径。网页与 MCP 引用直接标记原文，减少重复发送。
- 主会话与子智能体按剩余空间保留工具结果，可分页回查已保存的证据和所属子任务的交接报告。
- TUI 时间轴支持右键返回聊天。“关闭后台”和“完全访问”以红色提示。
- 无需迁移配置。使用 Node.js 24，在新版目录运行 `npm ci`。等在途任务结束后，完整重启后台、TUI 和 Dashboard。

[2.2.0 中文说明](https://github.com/wicm84266964/Ant-Code/blob/v2.2.0/docs/releases/2.2.0-dashboard-context-and-idle-memory_zh.md)

## 2.1.10 - 2026-12-16

北京时间 16:41:45 发布稳定版 [v2.1.10](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.1.10)。[PR #124](https://github.com/wicm84266964/Ant-Code/pull/124) 合并后，标签指向 `37789ff24be7a456faa2f1ba4230d110ee9a8086`。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/49754570320)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/49755167677) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/49755842205) 均通过。

Windows 单元与集成测试 1,698 项通过，Linux 主分支同套件 1,689 项通过、9 项跳过，两端浏览器测试均为 47 项通过。

- SuperAgent 派发成功、运行中和完成使用绿色，排队与待确认使用黄色，暂停使用灰色，异常使用红色。旧回执自动消退，批量派发分别显示启动、排队和待确认数量。
- Dashboard 顶部显示本地服务状态。模型来源用箭头标记当前选择，模型可用性请在设置中单独测试。
- 现有配置与会话无需迁移。等在途任务结束后重启后台，刷新 Dashboard。

[2.1.10 中文说明](docs/releases/2.1.10-status-feedback_zh.md)

## 2.1.9 - 2026-12-15

北京时间 11:58:57 发布稳定版 [v2.1.9](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.1.9)。[PR #122](https://github.com/wicm84266964/Ant-Code/pull/122) 合并后，标签指向 `754442ac65b0092efe4f576a148ec72664b64276`。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/49457786060)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/49458790212) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/49459306318) 最终均通过。

Windows 单元与集成测试 1,696 项通过，Linux 主分支同套件 1,687 项通过、9 项跳过，两端浏览器测试均为 47 项通过。Windows 首轮派单状态断言失败，降低并发后完整复验通过。Linux 候选首次清理测试目录失败，同一提交重跑通过。

- SuperAgent 阅读历史时可点「最新」回到末尾，窄屏侧栏按 Esc 返回会话。顶部集中显示模型与思考强度，底部显示上下文、任务和审批状态。
- Dashboard 对齐网关地址和协议选择框，精简来源列表，突出保存范围。聊天页调整输入焦点和气泡样式，手机端将权限与运行模式分行显示。
- 配置与会话无需迁移。等任务结束后重启旧后台，刷新 Dashboard 页面。

[2.1.9 中文说明](docs/releases/2.1.9-superagent-dashboard-layout_zh.md)

## 2.1.8 - 2026-12-14

北京时间 18:16:54 发布稳定版 [v2.1.8](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.1.8)。[PR #120](https://github.com/wicm84266964/Ant-Code/pull/120) 合并后，标签指向 `d6edbe57af0deac4c1f962e538717056ed8c69f1`。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/49261867441)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/49262564399) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/49263208748) 均通过。

Windows 单元与集成测试 1,696 项全部通过，Linux 主分支 CI 同套件 1,687 项通过、9 项跳过。两端 Dashboard 浏览器测试均为 47 项全部通过。

- SuperAgent 克隆体任务可多次接收子智能体回传，复查后能在原会话继续修改，定时维护进度独立保留。
- 主控支持按需查看任务树、操作记录和输出。可直接引导、暂停、继续或终止任务，也能单独停止后台子智能体。
- 终端详情展示模型与任务层级，支持双击过程行。关闭后台后重新启动时展示可跳过的欢迎动效。
- 升级前请等待在途任务结束，再完整重启后台。暂停状态和未处理回传不会跨后台退出自动恢复。

[2.1.8 中文说明](docs/releases/2.1.8-superagent-task-control_zh.md)

## 2.1.7 - 2026-12-14

北京时间 11:44:15 发布稳定版 [v2.1.7](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.1.7)。版本经 [PR #118](https://github.com/wicm84266964/Ant-Code/pull/118) 合并，标签指向 `2bfab33e8f77fcb7cc3bf4c454d326b2ee24388f`。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/49206428840)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/49206900388) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/49207360068) 均通过。

正式仓 Windows 单元与集成测试 1,689 项全部通过。主分支 Linux CI 同套件 1,680 项通过、9 项跳过。两端 Dashboard 浏览器测试均为 47 项全部通过。

- SuperAgent 可刷新模型、检测思考档位并分别保存启动模型、分身、克隆体、汇报和压缩模型。
- 主控按轮更新窗口预算，支持 `/context` 设置上限、`/compact` 主动整理长对话及 `/usage` 分项查看用量。
- 普通派发直接返回任务回执，快速任务独立整理汇报，减少主控历史的重复传输。

升级后请在任务结束时关闭旧后台再启动。详见 [2.1.7 中文说明](docs/releases/2.1.7-superagent-models-and-context_zh.md)。

## 2.1.6 - 2026-12-07

北京时间 20:12:07 发布稳定版 [v2.1.6](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.1.6)。版本经 [PR #116](https://github.com/wicm84266964/Ant-Code/pull/116) 合并，标签指向 `7097bb43b5f56cb7c05dd2f219874c208a47bf07`。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/47814825562)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/47815812423) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/47817586624) 均通过。

正式仓 Windows 完整发布验证通过；主分支 Linux CI 单元与集成测试共 1,685 项，1,676 项通过、9 项跳过、0 项失败；47 项 Dashboard 浏览器测试全部通过。跨仓校验覆盖 24 个字节一致文件和 1 项审阅差异。

- SuperAgent 时间轴和右侧任务历史按需翻页；任务和子智能体详情支持右键返回。
- 主控回复、任务完成汇报和克隆体定时任务汇报可流式显示。
- SuperAgent 后台保留本地运行日志和 Node 原生错误报告，便于排查异常退出。
- 更新后请在在途任务结束后关闭旧 SuperAgent 后台，再启动新版。
- [2.1.6 中文说明](docs/releases/2.1.6-superagent-history-and-streaming_zh.md)

## 2.1.5 - 2026-12-04

北京时间 17:44:09 发布稳定版 [v2.1.5](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.1.5)。版本经 [PR #113](https://github.com/wicm84266964/Ant-Code/pull/113) 合并，标签指向 `5c5743210a57342c6014fd342a007d3df1eece83`。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/47308056915)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/47308613288) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/47309263049) 均通过。

正式仓 Windows 完整发布验证通过，1,678 项单元与集成测试和 47 项 Dashboard 浏览器测试均通过，失败与跳过均为 0。跨仓校验覆盖 26 个字节一致文件和 3 项审阅差异。

- Dashboard、项目 TUI 和 SuperAgent 分身共用 `read_image`，可以按本地路径提取截图文字或查看界面。视觉子智能体也可以使用该工具。
- 多模态模型直接看图。纯文本模型获取同渠道视觉模型的一次分析结果。工具记录与会话历史保存文字。
- 更新后请关闭旧 SuperAgent 后台，再启动新版。
- [2.1.5 中文说明](docs/releases/2.1.5-local-image-reading_zh.md)

## 2.1.4 - 2026-12-04

北京时间 12:13:21 发布稳定版 [v2.1.4](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.1.4)。标签指向 `9c16b4b66d44e70c3d6423a863aa156a13ea4b97`，版本经 [PR #111](https://github.com/wicm84266964/Ant-Code/pull/111) 合并。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/47263962061)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/47264396390) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/47264932370) 均通过。

正式仓 Windows 完整发布验证通过，包含 1,675 项单元与集成测试和 47 项 Dashboard 浏览器测试，失败与跳过均为 0。跨仓校验覆盖 25 个字节一致文件和 3 项审阅差异。

- 主控的 `/model` 支持查看和切换多个渠道，同名模型按渠道区分。
- 聊天中可以请主控切换到已注册项目。回复期间按回车发送的补充逐条显示，并在当前步骤结束后按顺序处理。
- 主控按上下文预算压缩历史，摘要和压缩位置随聊天恢复。TUI 启动与向上翻页每次加载 25 条。
- 更新后请确认关闭旧 SuperAgent 后台，再启动新版。
- [2.1.4 中文说明](docs/releases/2.1.4-superagent-chat-continuity_zh.md)

## 2.1.3 - 2026-12-03

已于北京时间 21:55:31 发布稳定版 [v2.1.3](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.1.3)。标签指向 `fe66ea571e28a06c7d04d339484614739d22ee20`，版本经 [PR #109](https://github.com/wicm84266964/Ant-Code/pull/109) 合并。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/47119274282)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/47120015843) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/47120856655) 均通过。

正式仓 Windows 完整发布验收通过，包含 1,672 项单元与集成测试和 47 项 Dashboard 浏览器测试，失败与跳过均为 0。跨仓校验覆盖 22 个字节一致文件和 3 项审阅差异。

- 快速分身做完后，主控结合任务原文和近期聊天直接汇报结论。可以追问已有结果，任务名称也会完整保存。
- 主控可取消排队任务。立即执行可使用空余并发名额，达到默认三并发上限时，可确认让指定任务临时开始。
- 任务和子智能体详情支持拖动滚动条。主控的动作提示、上下文用量和缓存命中移到输入栏下方。
- TUI 和 Dashboard 识别兼容网关的缓存命中字段。Dashboard 区分未报告缓存数据和明确的零命中。
- 升级后请重启 SuperAgent 后台以加载新版本。
- [2.1.3 中文说明](docs/releases/2.1.3-superagent-task-reports_zh.md)

## 2.1.2 - 2026-12-03

已于北京时间 2026-12-03 17:06:17 发布稳定版 [v2.1.2](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.1.2)。发布标签指向 `96946be3ac4cd33b44a892a4b2d9855e253e9e82`。版本经 [PR #107](https://github.com/wicm84266964/Ant-Code/pull/107) 合并，[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/47071464877)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/47072124567) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/47072685552) 均通过。

开发仓和正式仓分别通过 Windows 完整发布验证。按各仓 Node 测试运行器口径，每仓单元与集成测试 1,668 项、Dashboard 浏览器测试 47 项均通过，失败与跳过均为 0。跨仓校验覆盖 30 个字节一致文件和 8 项审阅差异。

- SuperAgent 支持长期克隆体，可从项目页管理，也可交给主控办理。克隆体固定使用快速模式，可按上次进度继续维护项目，也支持每天或每周定时运行。
- TUI 支持拖动滚动条。新长回复与重连后的最近长回复从开头显示。
- 原项目目录不可用时，任务详情可回看主控已保存的操作、结果和子智能体记录。
- [2.1.2 中文说明](docs/releases/2.1.2-superagent-clones_zh.md)

## 2.1.1 - 2026-12-03

已于北京时间 2026-12-03 13:09:12 发布稳定版 [v2.1.1](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.1.1)。标签指向 `d141a512ca3c78518927865c7e7e8ef0f59b369c`，功能经 [PR #105](https://github.com/wicm84266964/Ant-Code/pull/105) 合并。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/47039473482)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/47039951365) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/47040445639) 均通过。

正式仓通过 Windows 完整发布验证。按 Node 测试运行器口径，单元与集成 1,664 项、Dashboard 浏览器 47 项，均通过。跨仓校验覆盖 27 个字节一致文件和 7 项审阅差异。

- SuperAgent 支持后台重启后接续主控聊天，可翻页和搜索历史。长对话按模型窗口控制上下文。
- 右栏按待处理、在途和近期任务分组。子智能体和文件页签只列出有相关记录的分身。
- 主控支持三个不同项目的分身并发，可从对话、项目页签或 `/unregister` 取消失效项目的注册。
- Windows 后台终端使用实际退出结果更新状态，强制终止返回的非零退出码会保留。
- [2.1.1 中文说明](docs/releases/2.1.1-superagent-continuity_zh.md)

## 2.1.0 - 2026-12-02

已于北京时间 2026-12-02 21:08:15 发布稳定版 [v2.1.0](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.1.0)。标签指向 `5ea6b1fa913427ab8d6a84d0488186eadc00ea2d`，功能通过 [PR #103](https://github.com/wicm84266964/Ant-Code/pull/103) 合并。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/46886618927)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/46887571026) 和[发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/46888225049) 均通过。

开发仓和正式仓均通过 Windows 完整发布验证。按 Node 测试运行器口径，单元与集成 1,656 项、Dashboard 浏览器 47 项，均通过。重复覆盖只计一次。跨仓比对覆盖 67 个字节一致文件和 13 项审阅差异。

- 默认终端启动 SuperAgent 全局主控。支持跨项目派发、一次性项目授权、后台续跑和共同记忆。
- TUI 支持鼠标拖选复制、任务和子智能体详情、过程与交付文件、终端表格和图表，以及居中的确认弹窗。
- Ink 8 限制终端文本布局缓存。状态未变化时跳过重复渲染。
- [2.1.0 中文说明](docs/releases/2.1.0-superagent-terminal_zh.md)

## 2.0.36 - 2026-11-30

已于北京时间 2026-11-30 12:08:45 发布稳定版 [v2.0.36](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.36)。标签指向 `e09cd6f83174ca21a3bb7e7a2c5f2a47f8352126`，功能经 [PR #101](https://github.com/wicm84266964/Ant-Code/pull/101) 合并。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/46350605225)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/46350986422) 和[官方发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/46351353408) 均通过。

开发仓与正式仓的 Windows 完整发布门禁均通过。按 Node 运行器口径，单元与集成 1,627 项、浏览器 47 项，无失败、取消或跳过。跨仓校验通过，包含 44 个字节一致文件和 8 项排除差异。两仓的重复覆盖只计一次。

- TUI 和 Dashboard 的新会话默认使用快速模式。TUI 支持 `/mode high`、`/mode quick` 和 `/mode`，Dashboard 可在输入区切换高性能模式。排队消息沿用提交时的选择。
- Dashboard 将自动附加的出处和摘录收进「思考过程」。正文保留引用编号，续聊仍读取完整回复和工具结果。
- 「交付文件」支持报告标签、分组和勾选清单、结果表格及引用式文件链接。回复仅确认完成且本轮仅记录一份新建文件时，交付栏可自动补入。
- 已有配置和会话无需迁移。升级后完整重启 TUI、CLI 和 Dashboard。包含 GitHub 源码和 [2.0.36 中文说明](docs/releases/2.0.36-quick-mode-and-deliverables_zh.md)。

## 2.0.35 - 2026-11-23

已于北京时间 2026-11-23 19:01:17 发布稳定版 [v2.0.35](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.35)。标签指向 `8915e3ebc91e6d31735324ca57145306338e86a5`，功能经 [PR #99](https://github.com/wicm84266964/Ant-Code/pull/99) 合并。[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/45160078053)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/45160731327) 和[官方发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/45161302787) 均通过。

开发仓和正式仓的 Windows 完整发布门禁均通过。按 Node 运行器口径，单元与集成 1,617 项、浏览器 46 项，无失败、取消或跳过。跨仓比对 34 个字节一致文件与 7 项内部资料或开发仓生成物排除通过，两仓重复覆盖不累加。本版提供 GitHub 源码与中文说明，发布记录保留以下候选内容。

- Dashboard 新增可选「快速」模式。常规模式仍是默认，排队消息保留发送时的模式。快速模式由主模型直接处理简短任务，查资料时用少量原文和出处支撑总结。
- 用户消息先保存再发给网关。首轮零响应后，可以在同一会话切换网关并继续，刷新页面时仍由实时事件重放当前轮。
- 文档读取失败显示具体原因。输入文件大小限制、预览输出上限和访问审批沿用既有规则。
- 配置和会话无需迁移。升级后完整重启 CLI/TUI、Dashboard 并刷新页面。本次提供 GitHub 源码和中文说明。
- [2.0.35 中文说明](docs/releases/2.0.35-dashboard-quick-mode-and-turn-recovery_zh.md)。公开 CI 和线上发布状态以实际发布记录为准。

## 2.0.34 - 2026-11-13

已于北京时间 2026-11-13 00:33:04 发布稳定版：[v2.0.34](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.34)。不可变标签指向 `7759bac6c41a6e0c46b5c7d2ac2937890b45d967`，功能经 [PR #97](https://github.com/wicm84266964/Ant-Code/pull/97) 合并；[候选 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/43258123004)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/43259051762) 与[官方发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/43259854341) 均通过。

开发仓与正式仓 Windows 完整发布门禁分别通过：单元/集成 1612/1612（Node 运行器口径，含父级汇总）、浏览器 45/45，无失败、取消或跳过。Ubuntu 候选 CI 单元/集成 1603 通过、9 项平台条件跳过、0 失败，浏览器 45/45；跨仓 25 个字节一致文件、11 项内部资料/本地生成物排除项通过，重复覆盖不累加。初次 Windows 40 项更新器相关失败已定位为父 PowerShell 模块路径干扰并修复，严格 ACL 检查未放宽。下方候选内容及已发布说明保持历史快照。

- Dashboard 文件栏区分“过程动态 / 交付文件”，最终交付依据成功完成回复中的本地链接识别；同路径更新刷新预览，支持暂停和恢复跟随。
- 异步会话保存对短暂文件占用有限重试，持续失败保留旧文件；Windows 源码更新隔离父 PowerShell 模块路径，保留严格权限检查。
- 配置和会话无需迁移，升级后完整重启 CLI/TUI、Dashboard 并刷新页面。仅源码发布，无新增二进制附件，不发布 npm 包，不更新 TaxaMask 内嵌版。
- [2.0.34 中文说明](docs/releases/2.0.34-dashboard-deliverables-and-session-save_zh.md)。开发仓 Windows 单元/集成 1612/1612、浏览器 45/45 通过，无跳过/取消。公开候选 CI、标签与线上发布状态以最终记录为准。

## 2.0.33 - 2026-11-06

已于北京时间 2026-11-06 18:27:32 发布稳定版：[v2.0.33](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.33)。标签指向 `7a9d2dac70990b2f0154942642532162e7d18192`；功能经 [PR #95](https://github.com/wicm84266964/Ant-Code/pull/95) 合并，最终候选 [CI](https://github.com/wicm84266964/Ant-Code/actions/runs/42200415709)、[主分支 CI](https://github.com/wicm84266964/Ant-Code/actions/runs/42200893824) 和[官方发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/42202804090) 均通过。仅源码发布，无二进制附件，不更新 TaxaMask 或 npm 包。

最终 Windows 本地检查：单元/集成 1604/1604（Node 运行器口径，含 5 个父级汇总）、浏览器 44/44，通过且无失败、取消或跳过。Ubuntu CI 为单元/集成 1596 通过、8 项按现有平台条件跳过、0 失败，浏览器 44/44。跨仓检查 32 个字节一致文件、7 项内部资料/生成物排除项通过。重复验证不累加测试数。

初始 Ubuntu 候选两次 PDF 文字像素断言失败，补充固定测试字体后通过，历史失败保留。Windows 补充全量复查曾出现后台交接等待超时、父进程退出可见性断言失败，相关套件独立复查 174/174 通过；最终将测试文件并发降为 2，逐项执行相同发布门禁后全部通过，没有删除断言或放宽超时，也不宣称已消除所有时序风险。既存 DOMPurify/KaTeX 安全告警仍待单独核验，详见本版说明。下方候选内容与已发布版本说明保留为历史快照。

- 修复长任务 Dashboard 历史回放断流与停止重连；页面恢复真实任务、权限及提问状态，重连不重复提交任务。
- 已完成工具按批保存检查点，写操作逐项保存；中断与网关错误保留结果，存储失败阻止下一操作。
- 明确直连时，Git 网络失败自动尝试官方 API 与 codeload，精确校验提交及源码后继续依赖准备、快进和原端口重启；代理失败不擅自直连。
- [2.0.33 中文说明](docs/releases/2.0.33-long-task-recovery-and-archive-update_zh.md)。本段记录发布候选内容，公开 CI、tag 与 Release 状态以线上记录为准。
- 仅源码发布，无二进制附件；不更新 TaxaMask、不发布 npm 包。备用更新仍受 API 额度、历史/归档上限及 npm 网络可达性限制；外部工具副作用与检查点不构成原子事务。

## 2.0.32 - 2026-10-30

- Dashboard 检查版本不再因活动会话或其他窗口而误拦；安装阶段保留工作和交接保护，更新子进程隔离个人 Git 配置。
- 模型测试确认的思考档位与视觉能力保存后立即刷新；修复来源弹窗延迟聚焦抢占输入的问题。
- [2.0.32 中文说明](docs/releases/2.0.32-update-check-and-model-probe_zh.md)。北京时间 2026-10-30 17:23:43 发布：[GitHub Release](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.32)。tag 对应提交 `f38cddac532dbe5ba9b6a4ad8e21fcc928e9c614`。
- PR #93 最终 CI 与合并后的主分支 CI 通过；早期浏览器 CI 失败定位后修复，未覆盖历史记录。正式仓最终 Windows 发布门禁单元/集成 1585/1585、浏览器 43/43，通过且无取消、跳过；此前一次 Windows 进程清理时序失败已单独复查通过。
- 仅源码发布，无二进制附件，不更新 TaxaMask、不发布 npm 包。真实其他设备升级仍待用户验证。

## 2.0.31 - 2026-10-27

已于 2026-10-26 16:53:55 UTC（北京时间 2026-10-27 00:53:55）发布稳定版：[v2.0.31](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.31)。标签指向 `9c1e8a1d01384b60778c07e9d18fb9310ee809ce`；功能经 [PR #91](https://github.com/wicm84266964/Ant-Code/pull/91) 合并。合并提交的 [CI](https://github.com/wicm84266964/Ant-Code/actions/runs/40363055435) 成功，[官方发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/40363483946) 已通过。仅源码发布，无额外二进制附件，未更新 Windows 成品包或 TaxaMask 内嵌版。

空闲的 Dashboard 可以继续使用源码更新。当前窗口确认后自动重启；同一安装里另一个没有任务的 Dashboard 会在更新时关闭。有任务或无法确认空闲的窗口、源码修改、不能安全快进的上游，以及其他 CLI/TUI，仍然阻止更新。正在运行的 2.0.29 或 2.0.30 如果被旧的空闲误判拦住，这一次仍须手动拉取。本次不更新 Windows 成品包或 TaxaMask 内嵌版，不发布 npm 包。完整变化与限制见 [2.0.31 中文说明](docs/releases/2.0.31-idle-dashboard-source-update_zh.md)。候选阶段不表示 CI、tag 或 GitHub Release 已经完成。

### 用户可见变化

- 当前这个 Dashboard 可以留着，确认后在原项目、原端口重启。
- 同一份源码安装里，另一个没有任务的 Dashboard 会在更新时关闭。
- 开着窗口本身的标题生成、后台快照、定时清理和活动检查超时，不再单独阻止更新。
- 已经结束、只是还没交回会话的任务组，不再单独阻止更新。
- 另一个窗口仍有真实任务，或旧登记无法确认它是否空闲时，更新停止，不会自动取消任务。

### 升级

需要 Node.js 22.18 或更高。被旧规则拦住的正在运行的 2.0.29 或 2.0.30 这一次须手动 git pull --ff-only、npm ci、npm link，退出旧进程后再启动。版本应显示 2.0.31。之后符合条件的安装可用 Dashboard 左上角“更新”。

## 2.0.30 - 2026-10-26

已于 2026-10-26 14:01:52 UTC（北京时间 22:01:52）发布稳定版：[v2.0.30](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.30)。标签指向 `dfd0eb34ccd1cfe78f5bebb518db7ebd6eb9459f`；功能经 [PR #89](https://github.com/wicm84266964/Ant-Code/pull/89) 合并。PR 首次浏览器检查失败后重跑通过，合并提交的 [CI](https://github.com/wicm84266964/Ant-Code/actions/runs/40335270896) 成功，[官方发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/40335827420) 已通过。仅源码发布，无额外二进制附件，未更新 Windows 成品包或 TaxaMask 内嵌版。

后台子任务完成后，结果并入当前会话，不再每个组各排成一条接续。已经在 2.0.29 且符合条件的源码安装可用 Dashboard 左上角“更新”；从尚无更新按钮的旧版首次升级仍须手动拉取。本次不更新 Windows 成品包或 TaxaMask 内嵌版，不发布 npm 包。完整变化与限制见 [2.0.30 中文说明](docs/releases/2.0.30-subagent-handoff-batch_zh.md)。候选阶段不表示 CI、tag 或 GitHub Release 已经完成。

### 用户可见变化

- 主控还在工作时，多个后台组的完成报告合成一条交接，在下一次模型请求前或本轮结束前交回，不再逐条排队。
- 主控已经空闲时，短合并后只开一轮接续。引导和随后的用户消息仍然优先，待交回报告附在那一轮里。
- 界面仍按组显示完成。已有配置和会话不需要迁移。
- Windows 源码更新的进程树清理继续使用原有最终预算，不再提前截断。

### 升级

需要 Node.js 22.18 或更高。退出旧的 CLI、TUI 和 Dashboard 后再启动，版本应显示 `2.0.30`。

正式仓 Windows 本地 `verify:release`：全量 1579/1579、浏览器 41/41，失败、取消、跳过均为 0。浏览器项已包含在该检查链中，不另计。安装检查与审计生成为检查项，不是独立测试总数。

## 2.0.29 - 2026-10-26

已于 2026-10-26 01:51:14 UTC（北京时间 09:51:14）发布稳定版：[v2.0.29](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.29)。标签指向 `cd3b75227aa742c16a3f89a125a6ba48fcf217f9`；功能经 [PR #87](https://github.com/wicm84266964/Ant-Code/pull/87) 合并，PR 与合并提交的 CI 均成功，[官方发布工作流](https://github.com/wicm84266964/Ant-Code/actions/runs/40256215064) 已通过。仅源码发布，无额外二进制附件，未更新 Windows 成品包或 TaxaMask 内嵌版。

正式仓 Windows 本地 `verify:release`：全量 1571/1571、浏览器 41/41；独立 `test:process` 19/19，失败、取消、跳过均为 0。套件包含重叠覆盖，不累加为独立测试数；安装检查为 4 项静态检查。Ubuntu / Node 24 CI 的发布检查与生成物洁净检查通过，不等同于完整 POSIX 更新或真实公网升级验收。原始候选说明作为发布快照保留，完整变化与限制见 [2.0.29 中文说明](docs/releases/2.0.29-source-update-and-goal-stop_zh.md)。

### 用户可见变化

- Dashboard 左上角显示当前进程启动版本，并增加源码“更新”入口：检查当前分支的官方 HTTPS 上游，确认目标后准备依赖，以 fast-forward 更新并在原项目、原端口重启；还会核验目标 commit 与新进程身份，不把端口恢复或版本文字变化当作成功。
- 历史会话即使模型已失效，也可关闭或暂停 Goal；启动或恢复仍要求有效模型。历史“运行中”记录不再冒充当前活动，打开历史 Goal 不会自动启动任务。
- 停止 Goal 后，尚未开始的用户队列保留原内容，不继承 Goal 的完全访问权限；真实执行尚未结束或停止尚未持久化成功时，不会伪装成已停止。

### 网络与源码安全边界

- 从真实应用、环境、Git/npm 与 Windows 静态系统代理配置发现 HTTP/HTTPS 地址，不扫描或猜端口。无可用代理时须手填或主动允许仅本次直连；Git 与 npm 使用同一路由，代理失败不静默直连、不换镜像、不关闭 TLS 校验。SOCKS、PAC/WPAD 暂不支持，临时代理与凭据不写入全局配置、浏览器存储或 journal。
- 仅支持普通独立官方 HTTPS clone。本地修改、无安全上游、分叉、其他登记的 Dashboard 或活动/排队/等待确认/不确定状态的工作会阻止更新；不强制取消、不覆盖源码、不自动 stash/reset/clean。候选准备失败保留旧服务；旧服务退出后的切换或重启失败保留 journal、锁与备份，要求人工核查，不自动回滚。
- 更新状态留在源码安装自身的私有 Git 状态目录，不写进用户项目。其他 CLI/TUI 尚未加入 Dashboard 租约，更新前仍须主动关闭；已有配置与会话无需重建。

### 首次升级与产物

从尚无按钮的旧版首次升级，仍须在源码安装根目录手动执行（Node.js 22.18 或更高）：

```sh
git pull --ff-only
npm ci
npm run verify:install
npm link
ant-code --version
```

版本应显示 `2.0.29`。退出旧 CLI/TUI/Dashboard，再启动 Dashboard 并刷新浏览器；只更新磁盘代码不会让旧进程获得按钮。完成首次升级后，符合条件的源码安装才可用按钮做后续更新。本次不更新 Windows 成品包或 TaxaMask 内嵌副本，不新增成品下载包，不发布 npm 私有包。

### 已知限制与验证范围

- 早期一次产品重启出现 `RESTART_EXITED`，当时诊断不足、根因未定位；后续隔离检查未复现，不宣称间歇风险已消除。
- 本地 Windows 隔离测试与 mock/offline 网关检查不等同于真实公网升级；开发门禁不能替代正式仓同一提交的 CI 与正式复验。
- 目标像素视觉、POSIX 完整更新（进程组、权限、rename/fsync、真实重启）、真实公网升级、真 TTY 与全局安装 smoke 均未验收；浏览器行为通过或有截图不代表像素验收通过。

## 2.0.28 - 2026-10-21

Published 2026-10-21: [v2.0.28](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.28).

Model rows can save a context window. A running turn keeps its current window, and the next turn uses the saved limit. The junior subagent now resolves to code-worker. The readonly research subagent now resolves to web-researcher. Restart Dashboard and refresh the browser. Existing configuration and sessions can continue.

## 2.0.27 - 2026-10-20

Published 2026-10-20: [v2.0.27](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.27).

Completed replies fold tool bars into the thinking summary, in the order they appeared with each thinking round. Tool bars stay narrow: green for success, red for failure, amber when blocked. Models without a detected thinking list default to low, medium, high, and xhigh. Restart Dashboard and refresh the browser. Existing configuration and sessions can continue.

## 2.0.26 - 2026-10-20

Published 2026-10-20: [v2.0.26](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.26).

Subagent model menus keep the prefixed model when the same bare name is already covered by the catalog or the saved list. Restart Dashboard and refresh the browser. Existing configuration and sessions can continue.

## 2.0.25 - 2026-10-20

Published 2026-10-20: [v2.0.25](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.25).

Tool calls appear in the Dashboard conversation as activity cards, in order with each thinking round. Expanding a card shows up to 1000 characters of the readable result. Reopening a session keeps those cards. Full tool output stays with the model and is not shown in full. Restart Dashboard and refresh the browser. Existing configuration and sessions can continue.

## 2.0.24 - 2026-10-18

Published 2026-10-18: [v2.0.24](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.24).

Refreshing a previously saved single-model channel updates that channel in place. An older project copy of the same gateway id no longer blocks startup or catalog refresh. Restart Dashboard and refresh the browser. Existing configuration and sessions can continue.

## 2.0.23 - 2026-10-18

Published 2026-10-18: [v2.0.23](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.23).

Model sources are saved as named routes and import the returned catalog at once. Chat switching uses the route name. Thinking effort can be selected for third-party models that do not publish a list. Scheduled tasks can be viewed and created from Settings. Restart Dashboard and refresh the browser. Existing configuration and sessions can continue.

## 2.0.22 - 2026-10-17

Published 2026-10-17: [v2.0.22](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.22).

Tool failures during a running turn stay a short hint. Confirmed schedules send their saved prompt later from the local Dashboard. One-time and repeating schedules run with full access after that confirmation, without another permission prompt. Restart Dashboard and refresh the browser. Existing configuration and sessions can continue.

## 2.0.21 - 2026-10-09

Published 2026-10-09: [v2.0.21](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.21).

The session list shows a drag bar when threads extend below the screen. Session history stays permanently when retention days are not set. Restart Dashboard and refresh the browser. Existing configuration and sessions can continue. A saved day count still expires on that schedule. Zero retention and high-sensitivity projects still keep no history.

## 2.0.20 - 2026-10-06

Published 2026-10-06: [v2.0.20](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.20).

Dashboard adds a left-edge filament rail for sent prompts, Enter-to-search saved prompts and replies, and a button to copy the current project path. Restart Dashboard and refresh the browser so the search route is available. Existing configuration and sessions can continue.

## 2.0.19 - 2026-09-24

Published 2026-09-24: [v2.0.19](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.19).

Parent sessions receive each child's complete final handoff report. Guide takeover keeps thinking drafts labeled as steered. Failed write receipts no longer claim the file was edited.

## 2.0.18 - 2026-09-22

Published 2026-09-22: [v2.0.18](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.18).

Long-session prompt budget rebuilds the next gateway request as a handoff summary plus a token-capped tail, including the current-turn tool chain. Subagents reuse the same gate. Thinking-only empty replies after compaction retry. Guide takeover shows as steered rather than interrupted.

## 2.0.17 - 2026-09-21

Published 2026-09-21: [v2.0.17](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.17).

Dashboard keeps failed and interrupted drafts in the conversation, including after refresh. Completed turns keep the thinking-process fold. Interrupted subagents store completed tool calls and visible drafts in the task record for later lookup, without auto-waking the parent.

## 2.0.16 - 2026-09-18

Published 2026-09-18: [v2.0.16](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.16).

Dashboard session search, cheap-model titles, and observational vision/thinking probes. Leftover project agent routes no longer block startup. Settings uses the saved API key for probes and a 64×64 image instead of a 1×1 PNG.

## 2.0.15 - 2026-09-18

Published 2026-09-18: [v2.0.15](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.15).

修复内置 HTTPS 代理在 TLS 握手断开时可能导致 Dashboard 进程退出的问题。现将网络错误返回给当前请求，并在 socket 关闭前持续处理错误事件。

升级后重启 Dashboard；现有配置和 session 可继续使用。


## 2.0.14 - 2026-09-14

Published 2026-09-14 14:52:10 UTC (2026-09-14 22:52:10 UTC+08:00): [v2.0.14](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.14).
Release commit: `8ca6ff4545f964ebc64dd1723e2ce2fce6824751`. PR #58 and main CI passed; local release verification passed 1,358 unit/integration tests and 38 browser tests, with no failures or skips. Cross-repository parity verified 10 exact paths and 12 reviewed differences.

This is a small Responses-search and Dashboard layout release on the 2.0 TypeScript runtime.
Hosted `web_search_call` events from a Responses gateway no longer abort the turn. Todo and plan stay in the header strip instead of duplicating into the chat. The settings gear is rotationally symmetric. Permission mode ids are unchanged.

### Fixed

- Responses hosted search no longer fails the turn as a protocol mismatch. Local function calls and visible text still run.
- Dashboard todo/plan live only in the top progress strip. Chat no longer inserts a second workflow panel or “任务状态已同步” cards.
- The settings gear icon is an eight-tooth symmetric mark.

### Upgrade

```sh
git pull
npm ci
npm run verify:install
npm link
ant-code --version
```

`ant-code --version` should print `2.0.14`. Restart a running Dashboard
and hard-refresh the browser. Gateway config and `.lab-agent` sessions
do not need to be recreated.

## 2.0.13 - 2026-09-14

Published 2026-09-14 13:40:52 UTC (2026-09-14 21:40:52 UTC+08:00): [v2.0.13](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.13).
Release commit: `60b6154174523a6653579feff88a458e54dfef6e`. PR #56 and main CI passed; local release verification passed 1,356 unit/integration tests and 38 browser tests, with no failures or skips. Cross-repository parity verified 34 exact paths and 12 reviewed differences.

This is a small Dashboard artifact, credential, and session-guard release on the 2.0 TypeScript runtime.
Generated plots and reports can appear in the right pane without a manual open. Same-URL credentials are chosen automatically so chat is not blocked before send. Empty-body diagnostics stay in the UI, not the next model prompt. A one-line tool promise with no tool call is retried once with a new gateway session binding. Permission mode ids are unchanged.

### Added

- Dashboard lists script-generated previewable files and opens the latest exhibit automatically.
- Optional `gatewaySessionAffinity` is persisted so a session can rebind the gateway conversation without changing the local session id.

### Fixed

- Multiple keys on one gateway URL no longer block chat until a settings click. HTTP 401/403 then asks the user to inspect or switch the active credential.
- Empty-visible-text diagnostics are no longer written into model context.
- A short “I will call this tool now” stop with no tool call is retried once after rotating gateway session affinity.
- Unsolicited Responses `web_search_call` events fail as a protocol mismatch instead of a silent completion.
- Dashboard event-stream disconnects show unknown task status instead of implying the turn finished.

### Upgrade

```sh
git pull
npm ci
npm run verify:install
npm link
ant-code --version
```

`ant-code --version` should print `2.0.13`. Restart a running Dashboard
and hard-refresh the browser. Gateway config and `.lab-agent` sessions
do not need to be recreated.

## 2.0.12 - 2026-09-14

Published 2026-09-14 02:04:48 UTC (2026-09-14 10:04:48 UTC+08:00): [v2.0.12](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.12).
Release commit: `27cdb0d2922987985b6b5b4115193829e3cc7ae9`. PR #54 and main CI passed; local release verification passed 1,342 unit/integration tests and 38 browser tests, with no failures or skips. Additional process tests passed; cross-repository parity verified 36 exact paths and 16 reviewed differences.

This is a small Dashboard interaction and send-stability release on the 2.0 TypeScript runtime.
A successful send no longer rewrites the current session or draft after the user has switched away. Session retention no longer blocks first paint or a new send. Long session resume reads the archive tail. Permission mode ids are unchanged.

### Fixed

- Late `/api/turns` responses no longer replace the last selected session or clear a draft written while waiting.
- While a turn is running, the main button queues when the composer has text or attachments, and interrupts only when empty.
- Session retention cleanup no longer blocks Dashboard first paint or a new-task send.
- Long session resume no longer hits the 15-second request timeout before the gateway is called. Turn start waits up to 60 seconds.
- TUI approval Tab/Shift+Tab stay inside the panel. Gateway 429 responses honor `Retry-After` up to 30 seconds.

### Upgrade

```sh
git pull
npm ci
npm run verify:install
npm link
ant-code --version
```

`ant-code --version` should print `2.0.12`. Restart a running Dashboard
and hard-refresh the browser. Gateway config and `.lab-agent` sessions
do not need to be recreated.

## 2.0.11 - 2026-09-10

Published 2026-09-10 09:14:36 UTC (2026-09-10 17:14:36 UTC+08:00): [v2.0.11](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.11).
Release commit: `474930e346a48f0ea919f0aaa1839498b067efc9`. PR #51 and main CI passed; local release verification passed 1,331 unit/integration tests and 38 browser tests, with no failures or skips. Additional process tests passed; cross-repository parity verified 27 exact paths and 13 reviewed differences.

This is a small Dashboard document and background-task release on the 2.0 TypeScript runtime.
Composer PDFs with a text layer are answered from extracted text. Scanned PDFs render the first few full pages for vision and cite those pages. Full visual reading is explicit. Background subagent groups merge wakeup settings so a later disable cannot cancel an existing wakeup. Permission mode ids are unchanged.

### Added

- Scanned paperclip PDFs render the first two full pages (text, vectors, and embedded images) for vision. Text-layer PDFs stay on extracted text.
- PDF chips accept optional start and end pages. Empty fields use the default window; filling both pages is the explicit full visual read.
- PNG pastes without a MIME type are classified by file extension.

### Fixed

- Joining a background subagent group merges `wakeParent` with OR and `waitForGroup` as all > any > none, so dispatch order cannot disable an existing wakeup.
- Sparse PDF text detection no longer counts synthetic page headings as body text.

### Upgrade

```sh
git pull
npm ci
npm run verify:install
npm link
ant-code --version
```

`ant-code --version` should print `2.0.11`. Restart a running Dashboard
and hard-refresh the browser. Gateway config and `.lab-agent` sessions
do not need to be recreated. Windows exe distributions now include
`@napi-rs/canvas` and the Windows x64 native binary; do not copy only
the exe.

## 2.0.10 - 2026-09-10

Published 2026-09-10 03:38:31 UTC (2026-09-10 11:38:31 UTC+08:00): [v2.0.10](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.10).
Release commit: `e51b203038a44d72575c99d0bf87a9ab98a7c8eb`. PR #49 and main CI passed; local release verification passed 1,312 unit/integration tests and 37 browser tests, with no failures or skips. Additional process tests passed; cross-repository parity verified 23 exact paths and 6 reviewed differences.

This is a small context-window release on the 2.0 TypeScript runtime.
After the full request reaches its configured budget, older tool results are summarized in bounded model batches instead of a fixed character clip. Tool summaries are distinct from conversation compaction. Permission mode ids are unchanged.

### Added

- Bounded model-batch summaries of older tool results, targeting a 10-20% context reserve.
- `tool_result_read` retrieves pre-summary tool text through a session-scoped evidence reference.

### Fixed

- Tool summaries no longer insert conversation compaction boundaries in Dashboard and TUI.
- Original tool text is kept when a summary fails, is cancelled, or does not save enough space.
- Config replacement retries transient file sharing on Windows.

### Upgrade

```sh
git pull
npm ci
npm run verify:install
npm link
ant-code --version
```

`ant-code --version` should print `2.0.10`. Restart a running Dashboard
and hard-refresh the browser. Gateway config and `.lab-agent` sessions
do not need to be recreated.

## 2.0.9 - 2026-09-10

Published 2026-09-09 17:37:09 UTC (2026-09-10 01:37:09 UTC+08:00): [v2.0.9](https://github.com/wicm84266964/Ant-Code/releases/tag/v2.0.9).
Release commit: `3f1a49b736c1f6ec1fbeba2d7854553382865f64`. PR and main CI passed; local release verification passed 1,304 unit/integration tests and 37 browser tests, with no failures or skips.

This is a small reliability and Dashboard model-source release on the 2.0 TypeScript runtime.
Tool evidence stays until the full request reaches its context budget. Dashboard groups models by source URL and selects one active credential per source. Permission mode ids are unchanged.

### Added

- Continuous file excerpts with original line numbers, plus byte-budgeted search and directory pagination.
- Dashboard model picker groups connections by source URL. New same-source duplicate models require a remark.
- Per-source active credential selection, saved as `lab.sourceCredentialSelections`.

### Fixed

- Tool results are no longer stubbed before the complete request reaches its context budget.
- Permission confirmation stays on screen and queues instead of being clipped by the composer.
- Windows storage lock release retries transient sharing violations.

### Upgrade

```sh
git pull
npm ci
npm run verify:install
npm link
ant-code --version
```

`ant-code --version` should print `2.0.9`. Restart a running Dashboard
and hard-refresh the browser. Gateway config and `.lab-agent` sessions
do not need to be recreated.

## 2.0.8 - 2026-09-06

This is a small Dashboard workflow release on the 2.0 TypeScript runtime.
The paperclip can attach PDF, docx, xlsx, pptx, and common text files.
Documents are saved under `ant-code-uploads/` with a bounded preview for
the model. The right pane can preview those files, and Open launches the
workspace copy with the system app. Permission mode ids are unchanged.

### Added

- Dashboard paperclip accepts PDF / Office Open XML / text documents in
  addition to images. Documents are stored in `ant-code-uploads/` and
  ingested through `document_intake`.
- PDF text-layer extraction via `unpdf`. Scanned PDFs are not OCR'd;
  composer-attached PDFs with no text layer send a few page images to
  the configured vision model.
- Right-pane preview for PDF, extracted Office text/tables, and
  clickable attachment chips after refresh.
- Open uses the OS file association on the workspace copy.
- `ant-code-uploads/` is added to the project `.gitignore` on send.

### Upgrade

```sh
git pull
npm ci
npm run verify:install
npm link
ant-code --version
```

`ant-code --version` should print `2.0.8`. Restart a running Dashboard
and hard-refresh the browser. Gateway config and `.lab-agent` sessions
do not need to be recreated.

## 2.0.7 - 2026-09-05

This is a dependency security patch on the 2.0 TypeScript runtime.
Dashboard Mermaid is updated to `11.17.2` with DOMPurify `3.4.14`.
The TUI `ink` stack now uses `ws` `8.21.3`. The Dashboard asset bundler
`esbuild` is `0.28.2`. Permission mode ids, search, and tool behavior are
unchanged.

### Fixed

- Mermaid `11.17.2` and DOMPurify `3.4.14` close the stacked Dashboard
  diagram/sanitizer advisories.
- `ws` `8.21.3` closes the high-severity WebSocket memory-exhaustion issue
  pulled in by `ink`.
- `esbuild` `0.28.2` closes the Windows development-server advisory. This
  package is not on the user runtime path.

### Upgrade

```sh
git pull
npm ci
npm run verify:install
npm link
ant-code --version
```

`ant-code --version` should print `2.0.7`. Restart a running Dashboard so it
loads the rebuilt local Mermaid bundle. Gateway config and `.lab-agent`
sessions do not need to be recreated.

## 2.0.6 - 2026-09-05

This is a small reliability release on the 2.0 TypeScript runtime.
`web_search` now queries Wikipedia's open MediaWiki API, then Bing HTML, then
DuckDuckGo HTML. Wikipedia is encyclopedia-only; Bing is the no-key web
fallback when Wikipedia is unreachable. Bundled ripgrep is used for `rg_*`
tools so Windows no longer depends on a system `rg`. Array tool results such as
`skill_list` keep their payloads in the model-facing short view. Permission
mode ids are unchanged.

### Fixed

- `web_search` merges Wikipedia, Bing HTML, and DuckDuckGo HTML (optional
  SearXNG still works). Wikipedia requests are capped at about eight seconds.
- `rg_search`, `rg_files`, and `rg_count` prefer the bundled ripgrep binary.
- `skill_list`, `todo_read`, `mcp_list`, and `rg_count` short views no longer
  collapse arrays to `{}`.

### Upgrade

```sh
git pull
npm ci
npm run verify:install
npm link
ant-code --version
```

`ant-code --version` should print `2.0.6`. Restart a running Dashboard so it
loads this runtime. Gateway config and `.lab-agent` sessions do not need to
be recreated.

## 2.0.5 - 2026-09-04

This is a small reliability release on the 2.0 TypeScript runtime. Tool
results sent to the model are now per-tool short views instead of pretty-printed
JSON. Older current-turn tool results beyond the most recent four are stubbed
without waiting for the context window to fill. User images and tool screenshots
are registered as in-session visual evidence: the main model can still see the
picture on the first round, then later requests keep evidence ids instead of
replaying pixels. `visual-verifier` can continue from those ids. Permission
mode ids are unchanged.

### Fixed

- Model-facing tool output uses bounded views: numbered file excerpts, limited
  search matches, head/tail shell output, and write results without a full diff.
  32KB remains the hard safety valve.
- Current-turn tool results older than the last four are replaced with a
  one-line stub on the next gateway request.
- After the first gateway round that uses tools, live image pixels are dropped
  from the main context. MCP images are recorded as evidence ids, not base64 in
  tool JSON.
- `agent_run` can pass `evidenceIds` to `visual-verifier`; pending evidence is
  attached when ids are omitted.
- TUI and Dashboard context usage prefer the live prompt estimate that will be
  sent to the gateway.

### Upgrade

```sh
git pull
npm ci
npm run verify:install
npm link
ant-code --version
```

`ant-code --version` should print `2.0.5`. Restart a running Dashboard so it
loads this runtime. Gateway config and `.lab-agent` sessions do not need to
be recreated.

## 2.0.4 - 2026-09-02

This is a small reliability release on the 2.0 TypeScript runtime. Automatic
compaction waits until the configured context window is full. Later gateway
rounds compact in-flight tool results first, then history if still over. If
the prompt remains over budget after both, the turn is cancelled locally as
`context_overflow` instead of sending a request that would likely return HTTP
400. Dashboard Goal text stays inside the status bar, and the composer
placeholder is no longer replaced by the Goal prompt. Permission mode ids are
unchanged.

### Fixed

- In-flight tool compaction defaults to 100% of the configured window, the
  same as history compaction. An explicit ratio of `1` is accepted.
- After tools land, later rounds compact those results before summarizing
  history. If the prompt is still over the window, Ant Code does not send
  the gateway request.
- Dashboard Goal status text no longer stretches the status bar. Completed,
  failed, and budget-paused goals stay on one ellipsis line; in-progress goals
  clamp to three lines. The composer placeholder keeps the original task hint.

### Upgrade

```sh
git pull
npm ci
npm run verify:install
npm link
ant-code --version
```

`ant-code --version` should print `2.0.4`. Restart a running Dashboard so it
loads this runtime. Gateway config and `.lab-agent` sessions do not need to
be recreated.

## 2.0.3 - 2026-09-02

This is a small reliability release on the 2.0 TypeScript runtime. Image
attachments no longer inflate the local prompt estimate into a false
compaction that drops the current picture. Switching to a larger-window
model raises the local context budget. An interrupted sibling subagent no
longer marks the whole parent turn interrupted. Permission mode ids are
unchanged.

### Fixed

- Prompt-budget estimates no longer treat image base64 as text tokens. After
  history compaction, the current turn's image or vision report is still sent
  to the model. If the first-round compact already brings the prompt under
  the threshold, in-flight tool compaction is not forced.
- Switching to a model with a larger advertised window raises local
  `context.maxTokens` / `maxBytes` to at least that window. A smaller model
  still caps the effective window.
- A single interrupted parallel readonly subagent no longer finishes the
  parent turn as `interrupted`. MCP timeouts are `MCP_REQUEST_TIMEOUT`
  failures, not user interrupts. An explicit stop still aborts the turn.

### Upgrade

```sh
git pull
npm ci
npm run verify:install
npm link
ant-code --version
```

`ant-code --version` should print `2.0.3`. Restart a running Dashboard so it
loads this runtime. Gateway config and `.lab-agent` sessions do not need to
be recreated.

## 2.0.2 - 2026-09-01

This is a small reliability release on the 2.0 TypeScript runtime. Dashboard
recycle of lost background subagents no longer requires a live in-process
controller. Parent tool results are capped so a broad scan cannot inflate the
next gateway request into an upstream HTTP 400. Permission mode ids are
unchanged.

### Fixed

- Dashboard recycle of lost background subagents now marks those tasks
  `interrupted` even when the current process has no live controller. A group
  recycle chip cancels every child in the group. Child agents that throw after
  heartbeat stops persist `failed` or `interrupted` instead of remaining
  `running` on disk.
- Parent tool results sent to the model are capped at 32KB. Later gateway
  rounds compact oversized in-flight tool output, not only older session
  messages. `glob`/`grep` default to 200 matches and `list_files` defaults to
  200 entries so a broad scan cannot inflate the next request into an upstream
  HTTP 400. Pass a higher `maxMatches` or `maxEntries` when a larger bounded
  slice is required.

### Upgrade

```sh
git pull
npm ci
npm run verify:install
npm link
ant-code --version
```

`ant-code --version` should print `2.0.2`. Gateway config and `.lab-agent`
sessions do not need to be recreated.

## 2.0.1 - 2026-08-31

This is a small release on the 2.0 TypeScript runtime. Default TUI and
Dashboard chrome are gold-on-black, transcript drag-select copies chat text
only, and search plus Windows terminal fixes are included. Permission mode
ids are unchanged.

### Changed

- TUI default theme is `gold-black`. `LAB_AGENT_TUI_THEME=sky-blue` still
  selects the older sky-blue theme.
- Transcript drag-select copies chat lines from the session pane. It does not
  copy pane borders or the right sidebar. Click still selects a block; double
  click still opens the excerpt panel.
- Dashboard chrome matches the same gold-on-black direction. Goal sits next to
  the permission radios. Context status shows cache-hit rate instead of the
  latest input token count.
- `web_search` uses built-in DuckDuckGo HTML. The `duckduckgo-search` MCP is
  disabled by default because public search often times out. `fetch` MCP is
  unchanged for `web_fetch`. A self-hosted SearXNG remains the stable no-key
  search backend when configured.
- User-facing copy no longer describes the current product as a clean-room MVP.

### Fixed

- Windows `background_shell` stays attached so a long-running task remains
  visible after launch returns. Cancellable background tasks can be reclaimed
  from the Dashboard live chips.
- `grep` on a single file no longer misses matches.
- Windows bash launched through WSL converts the workspace to `/mnt/<drive>/...`
  instead of passing a Windows path.

### Upgrade

```sh
git pull
npm ci
npm run verify:install
npm link
ant-code --version
```

`ant-code --version` should print `2.0.1`. Gateway config and `.lab-agent`
sessions do not need to be recreated.

## 2.0.0 - 2026-08-30

This is a runtime-generation release. TUI, Dashboard, permissions, Goal, tools,
and gateway behavior stay on the 1.4.1 product line. The source language and
module layout changed.

### Changed

- The runtime is TypeScript. Node.js 22.18+ runs `src/cli/index.ts` directly
  with type stripping. There is no compile-to-`dist` step for the CLI.
- Oversized modules were split behind the same public facades:
  `createDashboardRuntime`, `runTui`, session exports, and config exports.
  Dashboard still ships `public/app.js`. Permission radiogroup ids are unchanged.
- JavaScript 1.x checkouts (`src/cli/index.js`, Node 20) cannot run this tree.
  Upgrade Node, run `npm ci`, and re-run `npm link` so the global command points
  at `index.ts`. `git pull` alone is not enough.

### Added

- TUI `/goal` uses the same unattended Goal loop as the Dashboard: enable with
  an objective, lock full access, skip `ask_user`, and host-continue until the
  goal completes, pauses, fails, or hits the auto-continue budget.
- `/goal pause | resume | exit | status`. Shift+Tab does not clear Goal;
  permission stays locked until `/goal exit`.
- Goal completion recap on the Dashboard status bar and TUI footer: elapsed
  time, continue count, model rounds, and 输入/输出 tokens for the Goal interval.

### Fixed

- `/goal` on a brand-new TUI session no longer crashes when session metadata
  does not exist yet.
- TUI `/sessions` restore no longer throws on `null.choices`.
- Missing transcript archive chunks no longer fail the entire session resume.

### Upgrade

```sh
git pull
npm ci
npm run verify:install
npm link
ant-code --version
```

`ant-code --version` should print `2.0.0`. Gateway config and `.lab-agent`
sessions do not need to be recreated.

## 1.4.1 - 2026-08-29

### Added

- TUI `/goal` uses the same unattended Goal loop as the Dashboard: enable with
  an objective, lock full access, skip `ask_user`, and host-continue until the
  goal completes, pauses, fails, or hits the auto-continue budget.
- Goal completion recap on the Dashboard status bar and TUI footer: elapsed
  time, continue count, model rounds, and prompt/completion tokens for the Goal
  interval (`输入` / `输出`).

### Changed

- Shift+Tab no longer clears Goal. Permission stays locked until `/goal exit`.
- Token recap wording uses 输入/输出 instead of the abbreviated 入/出.

### Fixed

- `/goal` on a brand-new TUI session no longer crashes when session metadata
  does not exist yet. Goal now bootstraps a session file so it can be resumed.
- TUI `/sessions` restore no longer throws `Cannot read properties of null
  (reading 'choices')` when clearing an empty question draft.
- Missing transcript archive chunks no longer fail the entire session resume.

## 1.4.0 - 2026-08-29

### Added

- Dashboard Goal mode: an unattended full-access loop beside the permission
  control. Enable it with a confirmation and a required objective. The host
  continues finished turns until the goal is done, paused, failed, or the
  auto-continue budget is reached. Goal is not a fourth permission mode.
- Dashboard Settings can change the Goal auto-continue cap (default 12,
  range 1–100) under Agents.
- Config V2 model settings: durable provider identity, credential refs,
  catalog-backed reasoning efforts, and provider-local subagent routing.
- OpenAI Responses gateway adapter, including streaming and tool calls.
- Isolated credential store so gateway keys are not written into settings
  files.
- Automatic model capability discovery for reasoning efforts.

### Changed

- Session list status is a color dot only; the chat header keeps the
  idle/running pill.
- The chat header local identity and connection lamp are one control:
  "本地网关已连接" when the Dashboard event stream is live.

### Fixed

- Goal enable starts the first turn instead of only showing "in progress".
- Exiting Goal restores the previous permission mode even if a turn is
  still running.

## 1.3.7 - 2026-08-25

### Fixed

- Manual Dashboard context compaction no longer inherits the 15-second
  frontend timeout used by ordinary API requests. The browser now waits for
  the server-bounded model compaction to finish, avoiding a timeout error after
  compaction succeeds. Other Dashboard requests retain their existing timeout.

## 1.3.6 - 2026-08-22

### Fixed

- Deleting the final inherited global gateway in a project now remains deleted
  after Dashboard refresh and restart instead of restoring the global profiles.
- Unconfigured gateways now default to OpenAI Chat Completions. The Dashboard
  exposes the two common provider protocols: OpenAI Chat Completions and
  Anthropic Messages for Claude. The legacy private gateway protocol remains
  available only for existing configurations.

### Added

- Anthropic Messages request, authentication, JSON response, streaming SSE,
  image, and local tool-call adaptation.

## 1.3.5 - 2026-08-13

### Fixed

- A saved global gateway API key now remains effective when a project has a
  stale empty credential for the same protocol and URL. Switching that profile
  removes the empty project override without copying the secret into the
  project file, while different endpoints and intentional no-key profiles stay
  isolated.
- Same-endpoint profiles inherit their saved global credential even when an
  older profile omits its model list, so profile switching and real requests
  agree with the Dashboard's configured-key status.
- The Dashboard model configuration dialog now defaults its save scope to the
  current gateway source instead of always selecting the global user config.

## 1.3.4 - 2026-08-08

### Fixed

- Bundled example models are no longer exposed as runtime defaults for new or
  unconfigured installations.
- Gateway API keys are scoped to their matching gateway profile, preventing a
  stale project or environment key from leaking into a newly configured URL.
- Environment and user-level gateway keys are no longer copied into project
  gateway profiles, and explicit no-key profiles remain isolated after profile
  switches and model deletion.
- Clearing an optional gateway health URL now removes the stale value, while
  switching older profiles without agent routing clears previous-provider
  subagent model assignments.
- An explicitly empty model list is now preserved, so deleting the final model
  does not restore bundled examples.
- Deleting the active model or gateway now leaves Ant Code unconfigured instead
  of silently falling back to an older gateway profile.
- Deleting a gateway removes its no-longer-used Dashboard-managed hosts, and
  local context budgets are capped by the configured model context window.
- Environment keys without a matching environment gateway URL are no longer
  inherited by project gateways. Editing a gateway now collapses duplicate
  endpoint profiles while preserving custom profile IDs, and clearing a health
  URL removes its unused host from the Dashboard-managed allowlist.
- The Dashboard now exposes project and global model-config save scopes, uses
  the global user config when no scope is supplied, and reports which scope was
  updated after saving.
- Gateway retries remain the primary live status even while background work is
  active, and the final failure replaces the retry status instead of creating a
  disconnected activity entry.
- `rg_files` is classified as a directory-scoped file-list operation by the
  delegation guard instead of being treated as a glob search.
- TUI shell and slash commands now receive the active turn cancellation signal,
  so interrupting a turn also stops command work launched from that turn.
- Aborting an MCP tool request now sends the protocol cancellation notification
  before the local call settles as interrupted.
- Interrupted and failed gateway drafts now enter the model-context archive as
  explicitly marked non-final messages, keeping full-history resume consistent
  with the visible transcript.
- Global and project model catalogs now merge when they refer to the same
  gateway protocol and URL. A globally added model therefore remains available
  after switching back to a project-default model, while different gateway
  endpoints remain isolated.

### Added

- Gateway profiles can now be deleted from the Dashboard.

## 1.3.3 - 2026-07-25

### Fixed

- Windows background terminal workers are now tracked by their exact runtime
  process handles, so cancellation and external-exit reconciliation no longer
  depend on slow or restricted system-wide process enumeration.
- Verified Windows terminal cancellation now falls back to terminating the
  owned root process when process-tree control is unavailable, while recovered
  persisted tasks continue to require creation-identity checks before a PID can
  be terminated.

### Validation

- `node --test tests/unit/background-terminal-registry-safety.test.js`
- `node --test tests/unit/tools.test.js` (88 tests)

## 1.3.2 - 2026-07-17

### Fixed

- Session archives, metadata, memory records, and task registries now use
  durable atomic updates with cross-process coordination and crash recovery,
  preventing lost updates and partial files under concurrent writers.
- Encrypted session migration now serializes competing readers and writers so
  migration cannot publish stale data or temporarily fall back to plaintext.
- Background terminal state now reconciles externally terminated processes and
  writes its registry atomically, keeping list and cancellation results
  accurate after crashes or interrupted cleanup.
- Gateway callbacks now have bounded execution and consistent timeout/error
  convergence, while buffered and streaming responses enforce explicit size
  limits before unbounded data can accumulate.
- MCP connections now deduplicate concurrent startup, recover cleanly from
  failed handshakes, and reject oversized protocol frames.

### Validation

- Added cross-process crash-recovery, storage concurrency, property-sequence,
  background-terminal safety, oversized-frame, and reliability soak coverage.
## 1.3.1 - 2026-07-16

### Fixed

- Windows Dashboard file previews now compare only file identity fields that
  are available from both the open handle and path stat. This keeps the
  symlink/junction boundary check while avoiding false 409 responses when
  Windows reports a non-zero device only for the open handle.
- Dashboard browser coverage now waits for both the resize separator state and
  the rendered file-panel geometry, removing a race that could report 480px
  while the persisted 600px layout was still settling.
- Dashboard API requests now have bounded timeouts and preserve caller
  cancellation, so refresh, file preview, and turn interruption cannot remain
  pending forever during an event-stream reconnect.
- Dashboard shutdown activity checks can be cancelled and recover from a
  timeout with an explicit force-close path instead of staying on "checking".

### Validation

- `npm run check`: 841 unit/integration tests and 11 Microsoft Edge Dashboard
  tests pass on Windows with Node.js 22.

## 1.3.0 - 2026-07-11

### Security

- Dashboard is restricted to loopback hosts and now uses process-local session
  and CSRF credentials, strict cookie settings, exact Host/port and Origin
  validation, JSON-only mutations, anti-framing headers, and cross-site request
  rejection.
- Dashboard turn, image, file, SVG, remote media, and Office preview paths now
  enforce explicit size, type, canonical-path, signature, extraction, ratio,
  and worker-time boundaries.
- New Dashboard tasks default to `plan`; permission state is session-specific,
  and `fullAccess` requires an explicit risk confirmation.

### Changed

- Dashboard event streams resume from the last sequence with bounded
  exponential retry, visible stale/offline states, and manual reconnect.
- Mobile and tablet layouts provide dedicated Sessions, Conversation, and Files
  views with keyboard and modal focus handling.
- Transcript history uses cursor pagination and a bounded browser DOM. Idle
  active-session state is reclaimed without removing persisted history or
  compatibility with older transcript metadata and chunks.
- Shutdown reports active, quarantined, queued, background, and pending work;
  cancelling active work requires an explicit close decision and bounded
  cleanup.

### Validation

- `npm run check` now covers syntax, forbidden endpoints, dependency and lockfile
  policy, strict release-script types plus the Dashboard diagnostic ratchet,
  unit/integration tests, a real Microsoft Edge Dashboard suite, committed asset
  parity, and `git diff --check`.
- Windows executable builds verify the committed rich-renderer bundle, KaTeX
  CSS, and fonts before release output is changed.

## 1.2.4 - 2026-07-04

### Fixed

- Dashboard model settings can now save a user-level global default at
  `~/.ant-code/lab-agent.config.json`, while project defaults continue to save
  under `.lab-agent/config.json`.
- New workspaces now load the user global gateway/model defaults automatically,
  so users do not need to reconfigure the same gateway in every project.
- Project model/gateway settings still override global and environment defaults,
  while gateway API keys from environment variables remain available as a
  fallback when the project does not store a key.
- Environment-provided gateway/model defaults now present a single active
  gateway profile instead of mixing in stale profiles from older global config
  files.
- Template and placeholder project configs no longer override real global
  model/gateway defaults.

### Validation

- `node --test tests/unit/config.test.js`
- `node --test tests/unit/dashboard-runtime.test.js`

## 1.2.3 - 2026-07-01

### Fixed

- Dashboard model configuration now treats a saved model context window as the
  current project's local context budget, so the composer context limit and
  automatic compaction budget stay aligned with the configured model window.
- Saving model configuration while a turn is running no longer resets the
  Dashboard context badge to `0`; existing prompt/context usage is preserved
  while the updated configured limit is displayed.
- Idle Dashboard sessions rebuild their context window after model/config
  changes while retaining existing compaction summary metadata.
- Automatic context compaction now defaults to the configured context window
  itself instead of a hidden ratio, and the byte fallback budget follows larger
  token windows unless explicitly overridden.
- Resuming a compacted session no longer expands archived full context when the
  restored prompt would immediately exceed the configured context budget; Ant
  Code keeps the compacted summary active instead.
- Background terminal tasks can now be listed and cancelled by model tools,
  allowing agents to reuse or recycle an existing server/viewer before starting
  a replacement.

### Validation

- `npm test -- tests/unit/dashboard-runtime.test.js`
- `npm test -- tests/unit/dashboard-runtime.test.js tests/unit/dashboard-server.test.js tests/unit/context-window.test.js tests/unit/config.test.js`
- `npm test -- tests/unit/config.test.js`
- `npm test -- tests/unit/session.test.js`
- `node --test --test-name-pattern "createSession keeps compacted context when restored full archive would exceed prompt budget" tests/unit/session.test.js`
- `npm test -- tests/unit/tools.test.js`
- `npm test -- tests/unit/agent-profiles-config.test.js tests/unit/context.test.js`
