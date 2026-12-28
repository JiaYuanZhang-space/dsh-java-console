# SpringDock — Spring Boot 服务舱

SpringDock 是自研的本地 Spring Boot 服务驾驶舱，用来替代“只为了启停和看日志而打开 IDEA”的场景。

## 当前试用版能力

- 兼容 DSH `0.3.0-rc.3` 与 `0.4.0-rc.1`：0.4.0-rc.1 的 Host/Client API 与主题 token 经核对未破坏本插件所用表面。
- 左下角显示真实 JDK 发行版名（如 `JDK · temurin-21`、`JDK · openjdk@21`）；macOS 的 `/usr/bin/java` 系统启动器不会被误当成 JDK 目录，鼠标悬停可查看完整 `javaHome`。
- 按项目根 `pom.xml` 的 `maven.compiler.release` / `java.version` / `maven.compiler.source` 选择匹配主版本的 JDK；本机会枚举多个 JDK（如同时装了 JDK 8/17/21）优先选匹配项。若没有匹配 JDK，底部会以红色提示“需要 JDK N”，启动时提前给出明确错误，不再把不兼容 JDK 送进 Maven 编译。
- 界面样式取自 DSH 的 `--dsw-alias-*` 主题 token，会随软件在浅色/深色主题之间自动切换，无需单独设置。
- 打开会话顶部的「SpringDock」视图，自动识别当前工作区里的 Maven Spring Boot 模块。
- 左侧是 `Spring Boot → 常用模块 → 应用` 的树形列表；右侧是控制台。
- 支持单个服务启动、停止、重启；支持创建分组并批量启动/停止。分组保存到工作区的 `.dsh/java-console/groups.json`，关闭页面或重新进入会话都不会丢。
- 鼠标按住模块可拖到其他分组、在同一分组内拖动排序，也可拖到「未分组」移出原分组；拖动分组标题可调整分组顺序。每个模块属于一个分组。
- 右键模块会出现 `启动` / `调试（Debug）` / `停止` / `重启` / `重新扫描工作区` 菜单；右键分组可批量启动、停止、编辑或新建分组。
- 调试模式会用 JDK 的 JDWP 代理启动服务并自动分配本机调试端口，头部显示 `JDWP :端口` 徽标。用 IDEA/其他调试器建立 Remote JVM Debug 连接 `127.0.0.1:端口` 即可；与 IDEA 一样，停止后才可重新以 Debug 启动，重启会保留 Debug 模式。
- 启动前用 Maven reactor 增量构建该模块及其内部依赖，再用 JDK 直接启动可执行 JAR。Windows 通过 `cmd.exe` 执行 `mvn.cmd`，macOS/Linux 直接以 argv 启动 `mvn`（不再依赖 `cmd.exe` 或写死 `mvn.cmd`），并自动查找 Homebrew、MacPorts、SDKMAN、asdf/mise 等常见工具位置。
- 实时日志按级别着色，支持关键字/级别筛选与自动跟随末尾；每轮日志写入 `.dsh/java-console/logs/`。
- 服务若配置端口已被其他进程占用，会明确提示并拒绝启动，不会结束其他进程。

## 使用

1. 回到正在使用 Java 项目的会话，在会话顶部切到「SpringDock」。
2. 左侧默认有 `Spring Boot → 常用模块`。点击模块行可在右侧看日志；用右上角 `▶`、`■`、`↻` 启动、停止、重启，紫色虫子按钮以 Debug 模式启动。
3. 点击左侧「＋」创建自己的分组并勾选服务；勾选的服务会从其他分组移入本组。悬停分组行或用右键菜单，可一次启动或停止本组中可操作的服务。
4. 鼠标拖动模块到其他分组可移动，拖到同组某行上下可排序；拖动分组标题可排序。空文件夹和「未分组」也可以作为落点。
5. 分组保存到 `.dsh/java-console/groups.json`。首次使用新版本时会尝试把旧版 localStorage 中的分组迁移成互斥文件夹，然后清理旧键。
6. 成功构建时的 Maven 输出不混入控制台，构建失败时显示输出末尾便于定位。

如果 IDEA 里已有服务占着同一端口，本试用版会把对应模块显示为已停止（它只运行自己启动的 JVM）；点击启动会提示端口被占用，不会抢占或结束 IDEA 的进程。

## 试用边界

- 只支持 Windows + Maven Spring Boot；Gradle、Linux/macOS 暂不在本次范围。
- 只管理由本插件启动的 JVM，不接管已经由 IDEA/终端启动的 JVM 的原控制台。
- 停止操作是进程树强制结束，不保证执行应用优雅停机钩子。
- `停止` 即 IDEA Services 的 Stop（结束进程），不是挂起线程；Debug 启动后需要在调试器里执行暂停/继续。
- 重新加载插件或重启 DSH 会清掉内存里的运行状态；由它启动的 JVM 会被结束。最近一轮日志文件仍保留，选中该模块时会以历史日志形式显示。
- 这是试用版，不承诺稳定接口。后续根据试用反馈再决定是否继续演进。
