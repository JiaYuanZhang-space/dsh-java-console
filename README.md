# SpringDock — Spring Boot 服务舱

![SpringDock icon](assets/icon-512.png)

**Package name:** `@jiayuanzhang-space/dsh-java-console` · **GitHub:** `JiaYuanZhang-space/dsh-java-console`

> 在 DSH 会话里管理 Spring Boot 服务：选工具链、并行构建启动、看实时日志、选中报错直接分叉排查。

SpringDock 是一个 DeepSeek Harness（DSH）插件，把类似 IDEA Services 的本地 Spring Boot 服务面板放进会话顶部的 **SpringDock** 视图。无需为了启停服务和查看日志而在编辑器与终端之间来回切换。

## 中文

### 功能

- **自动发现模块**：扫描当前工作区中的 Maven Spring Boot 应用，显示模块名、端口与运行状态。
- **服务控制**：单个启动、停止、重启或 Debug（JDWP）；支持分组批量启动/停止。Debug 会显示 `JDWP :端口`，用调试器连接 `127.0.0.1:端口` 即可。
- **文件夹管理**：标题栏「＋ 新建」可创建空分组，也可同时勾选成员；每个分组行有重命名/编辑与删除按钮，也可双击名称或使用右键菜单。删除只移除分组结构，不会停止或删除服务，组内服务会回到「未分组」。
- **拖动整理**：拖动模块到其他分组、同组上下排序，或拖到「未分组」；拖动分组标题调整顺序。所有分组保存在当前工作区 `.dsh/java-console/groups.json`。
- **JDK / Maven 可选配置**：点击左侧齿轮打开设置。默认「自动」按项目 `pom.xml` 的 Java 要求选择匹配的 JDK；下拉列出本机检测到的 JDK（含主版本）和 Maven，也可自填路径。配置按工作区保存在 `.dsh/java-console/settings.json`，从下一次启动或构建生效，不会重启正在运行的服务。
- **缺少工具时的下载入口**：设置中提供 JDK 8/17/21（Adoptium Temurin）和 Maven 的官方下载网页链接。插件不会自动下载、解压或安装工具。
- **多服务并行构建**：约 180ms 收集窗口内的多个启动请求会合并为一次 Maven reactor 构建，使用 `-T <2..4> -pl <模块列表> -am`，共享依赖只构建一次，避免并发写同一批 `target` 目录。构建完成后各服务独立启动 JVM、等待端口就绪；某个应用自身启动失败不会停止同批其他服务。
- **实时日志**：按级别着色，支持关键字与日志级别筛选、跟随末尾；每次运行日志保存在当前工作区 `.dsh/java-console/logs/`。
- **选中日志分叉排查**：在控制台用鼠标选中一段日志，点击浮出的「用选中日志分叉排查」。插件会从当前 DSH 会话创建一个普通分叉，把服务信息与选中日志（最多 16000 字符）作为首条请求发送到新会话，并打开它。原会话不受影响；新会话的代码修改仍遵循 DSH 的权限与审批。
- **主题适配**：界面颜色来自 DSH 的语义主题 token，自动跟随浅色/深色主题。

### 快速使用

1. 打开正在使用 Java 项目的 DSH 会话，在会话顶部切到 **SpringDock**。
2. 左侧默认显示 `Spring Boot → 常用模块 → 应用`。点击模块看日志，使用行内或右侧操作按钮启停、重启或 Debug。
3. 点击标题栏「＋ 新建」建立自己的分组；把模块拖入分组后，可一键启动/停止整组。连续点击多个服务或启动整组时，到达的请求会进入并行构建批次。
4. 点击齿轮配置 JDK / Maven。底部显示当前生效的 JDK；缺失或不匹配时会给出红色提示。
5. 在日志里拖选一段错误文本，点击「用选中日志分叉排查」，在新会话里继续定位和修复。

### 兼容范围与已验证环境

- 声明兼容 DSH `^0.3.0-rc.3 || ^0.4.0-rc.1`，需要 Node.js 24 或更新版本。
- Windows：已在 Windows 上完成服务启停、并行构建、JDK 选择、设置、分组和日志选区分叉的自动化/模拟验证。
- macOS：工具链探测、含空格路径、SDKMAN/Homebrew 布局及 POSIX Maven 调用有模拟测试；尚未在 macOS 实机完成整套端到端验收。
- DSH 0.4.0-rc.1：相关客户端会话接口和 `conversation.view` 注册面已对照官方 0.4.0-rc.1 发布包核对；实际端到端测试环境为 DSH 0.3.0-rc.3。

### 行为边界

- 只管理由 SpringDock 启动的 JVM；外部 IDE 或终端启动的进程不会被结束。端口被外部进程占用时会明确提示并拒绝启动。
- 停止操作会结束进程树，不保证执行应用优雅停机钩子。
- 重载插件或重启 DSH 会清空内存中的运行状态；日志文件仍保留，重新选中模块时作为历史日志显示。
- 并行批次只在同一 DSH 进程、同一项目与同一 JDK/Maven 组合内协调；绕过本插件同时执行的 Maven 不在协调范围。
- 分叉功能依赖 DSH 的会话服务；选中日志会进入新会话的提示词，请勿选择不希望交给模型的敏感内容。

## English

![SpringDock icon](assets/icon-512.png)

**SpringDock is a DeepSeek Harness (DSH) plugin that brings an IDEA-Services-like cockpit for local Spring Boot applications into a conversation tab.** Start, stop, debug, group, and watch services without switching between your editor and terminal.

### Features

- **Automatic discovery** of Maven Spring Boot applications in the current workspace, including module names, ports, and live status.
- **Service control**: start, stop, restart, or Debug with JDWP for one service, or start/stop a whole folder. Debug exposes `JDWP :port` so an IDE debugger can attach to `127.0.0.1:port`.
- **Folder management**: the labelled **＋ 新建 / New** button creates a group (empty groups are supported); each group row exposes rename/edit and delete controls, with double-click and context-menu shortcuts too. Deleting a folder never stops or deletes services; its members return to **未分组 / Ungrouped**. Folder state lives in `.dsh/java-console/groups.json`.
- **Drag and drop**: move services between groups, reorder within a group, or drag a group heading to reorder folders. Every service belongs to at most one custom folder.
- **Choose JDK and Maven**: the gear opens toolchain settings. **Auto** selects the installed JDK matching the project POM's Java requirement. Dropdowns enumerate detected JDKs (with major versions) and Maven installations; custom paths are also accepted. Settings are stored per workspace in `.dsh/java-console/settings.json` and apply to the next build/start without restarting running JVMs.
- **Download links for missing tools**: settings link to official Adoptium Temurin download pages for JDK 8/17/21 and the Apache Maven download page. SpringDock does **not** download, extract, or install tools automatically.
- **Parallel multi-service builds**: starts arriving in the same ~180ms window are coalesced into one Maven reactor command using `-T <2..4> -pl <comma-separated modules> -am`. Shared dependencies are built once instead of racing on the same `target` directories. After the build, each service launches its own JVM and reports readiness independently; one application failing at startup does not stop its batch peers.
- **Live logs** with level colouring, text/level filters, follow-tail, and persisted run logs under `.dsh/java-console/logs/`.
- **Fork a debugging session from selected logs**: drag-select log text and click **用选中日志分叉排查**. SpringDock creates a normal DSH fork, sends a first prompt with service metadata and the selected logs (up to 16,000 characters), and opens the child conversation. The parent is untouched; code changes in the child still obey DSH permissions and approvals.
- **Theme-aware UI** built on DSH semantic theme tokens, following light and dark themes.

### Quick start

1. Open a DSH conversation for your Java workspace and select the **SpringDock** tab at the top.
2. Pick a module in the tree to view its logs. Use its action buttons or the right-hand controls to start, stop, restart, or Debug it.
3. Click **＋ 新建 / New** to create your own folder, drag services into it, then run or stop the folder in one action. Multiple starts arriving together are placed into a parallel build batch.
4. Use the gear to choose JDK / Maven. The footer shows the active JDK and turns red when it is missing or incompatible with the POM.
5. Select an error snippet in logs and choose **用选中日志分叉排查** to continue investigation and fixing in a forked DSH session.

### Compatibility and verification status

- Declares DSH `^0.3.0-rc.3 || ^0.4.0-rc.1`; requires Node.js 24+.
- **Windows**: service control, parallel build, JDK selection, settings, folders, and log-selection fork flows were exercised with automated or simulated tests on Windows.
- **macOS**: toolchain discovery, paths with spaces, SDKMAN/Homebrew layouts, and POSIX Maven invocation are covered by simulation tests. Full end-to-end acceptance on a physical Mac is still pending.
- **DSH 0.4.0-rc.1**: the client session APIs and `conversation.view` registration surface were checked against the published 0.4.0-rc.1 packages. End-to-end runs used DSH 0.3.0-rc.3.

### Boundaries

- SpringDock only manages JVMs it launched. Processes started by an IDE or terminal are left alone; a port conflict is reported instead of killing another process.
- Stop terminates the process tree and does not guarantee graceful shutdown hooks.
- Reloading the plugin or restarting DSH clears in-memory runtime state; log files remain and are shown as history when the service is selected again.
- Parallel batching coordinates only within one DSH process for the same project and JDK/Maven combination. Maven processes started outside SpringDock are not coordinated.
- The fork action puts selected log text into the model prompt of the child conversation. Do not select logs containing content you do not want sent to the model.
