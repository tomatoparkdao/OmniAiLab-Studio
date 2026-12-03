# Omniflow Windows 桌面端回归清单

每次桌面端构建和便携版装配后，按以下顺序验证，禁止把个人数据复制进构建目录：

1. Windows 用户数据根目录必须是 `%LOCALAPPDATA%\Omniflow\data`；`TOONFLOW_DATA_DIR` 仅作为显式覆盖。
2. 构建前确认该目录已备份；不得用旧备份覆盖其中的 `settings.json`、供应商配置、项目索引、插件、Skill、MCP 或素材。
3. 便携版仅装配程序和资源，`portable-restored\data` 不作为用户数据源。
4. 启动入口必须设置 `Omniflow.Desktop` AppUserModelID；Splash 使用 `WS_EX_TOOLWINDOW | WS_EX_LAYERED`，不得创建任务栏入口。
5. Splash 首次显示前加载 `Resources\desktop-icon-v2.ico`；主窗口首次显示前完成窗口图标设置，且标题为 `Omniflow`。
6. 启动全过程检查：无 Bun 默认图标、无白屏、无旧品牌闪现、无重复任务栏入口；启动动画结束后主窗口正常显示。
7. 首页不得渲染「新版」按钮/红点；设置页「关于」不得显示更新红点；根 App 不得自动挂载更新说明弹窗。底层更新模块仍可保留。
8. 连续关闭、启动至少三次；确认历史项目、供应商、插件、Skill、MCP、素材和个人配置仍来自用户数据根目录。

当前关键实现：`apps/desktop/src/index.ts`、`apps/desktop/native/startupLauncher.cs`、`packages/startup/src/windowsSplash.ts`、`apps/web/src/App.vue`、`apps/web/src/pages/home/homeAccount.vue`、`apps/web/src/components/settings/index.vue`。
