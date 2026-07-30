# Change Log

本扩展的所有重要变更都会记录在此文件。

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/)，版本号遵循 [SemVer](https://semver.org/lang/zh-CN/)。

## [0.3.0] - 2026-07-30

### 新增

- 发行打包压缩提速（`hbxPack.fastMinify`，默认关）：启动编译进程时预加载钩子脚本（`node --require`），JS 压缩改用 HBuilderX 自带的 esbuild 替换默认单线程 terser。实测（vue2、296 个页面的真实项目）：H5 发行 63.9s → 26.4s（约 2.4 倍），App 资源 35.6s → 25.5s；产物大小相当。
  - 仅在编译进程内存中生效，不修改 HBuilderX 安装目录与用户项目文件。
  - 逐文件先按 ES5 目标压缩，文件本身含 ES6 语法时退回原语法级别，兼容性与 terser 直通行为一致；单文件压缩失败保留未压缩原样，不中断构建。
  - esbuild 缺失（老版 HBuilderX 无 `uniapp-cli-vite`）或要求生成 sourcemap 时，自动退回 terser 多进程方案。
  - vue3（vite）：发行 minify 由 terser 换为 esbuild；项目 vite.config 显式配置过 `minify` 时不干预。
- 发行打包前清空 dist（`hbxPack.cleanDistBeforeBuild`，默认关）：H5 / App / 微信小程序发行构建启动前整体删除项目 `dist`，避免旧产物残留；调试 H5 与打包 wgt（以 dist 内 App 资源为输入）不受影响。
- 打包结束后输出面板显示打包用时（`[HBX] 打包用时: …`），成功失败均输出。
- 侧边栏「配置」区新增「发行打包前删除 dist」「压缩提速（发行）」两个开关，均默认关闭、不改变既有打包行为，按项目（工作区）保存。

## [0.2.0] - 2026-07-08

### 新增

- 支持登记多个 HBuilderX 版本路径（`hbxPack.hbuilderxPaths`，全局级）：离线打包 SDK 与 HBuilderX 版本绑定、无法统一升级时，不同项目可各自选用版本。
  - `hbxPack.hbuilderxPath` 改为按项目（工作区）保存，表示本项目使用的版本；留空自动探测（先查版本列表，再查常见安装位置）。原全局配置仍可读到，向后兼容。
  - `HBX: Set HBuilderX Path` 命令改为版本选择器：从已登记列表选择 / 自动探测 / 添加新路径（校验含 `plugins\node\node.exe` 后登记）。
  - 侧边栏「HBuilderX 路径」输入框支持下拉选择已登记版本；保存时新的有效路径自动登记进全局列表。
  - 环境诊断输出已登记版本列表及各项有效性。

### 变更

- 调试 H5 改为经任务终端启动 dev server(原经 Node 调试器启动):终端不再逐条回显环境变量,也不再出现调试器注入的 `NODE_OPTIONS` / `VSCODE_INSPECTOR_OPTIONS` 与 `Debugger attached` 提示。页面调试本就在浏览器进行,不受影响。

## [0.1.1] - 2026-06-16

本次为缺陷修复 + 内部重构版本，对外行为保持不变（除下述修复）。

### 修复

- `manifest.json` 解析失败时不再静默退化为默认 appid / Vue 版本（原会导致输出目录、wgt 文件名、编译入口选错而静默打出错误包），改为明确报错并中止。

### 变更

- 内部重构（行为等价）：单文件 `extension.ts`（约 645 行）按职责拆分为 8 个模块（output / config / project / build / sidebar / tasks / commands / extension）。
- 命令、菜单、任务的平台 / 模式 / 文案收敛为单一声明源（`PACK_ACTIONS`），避免三处文案漂移。
- 打包子进程隐藏控制台窗口（`windowsHide`）；侧栏状态栏改为显示完整的最近一行编译输出。

## [0.1.0] - 2026-06-15

### 新增

- 首个发布版本：在 VSCode 侧边栏直接调用 HBuilderX 内置编译器打包 uni-app，无需打开 HBuilderX。
- 打包 H5 / 网站（发行）、生成 App 本地打包资源（发行）、打包 wgt（基于 App 资源）、微信小程序（发行）。
- H5 调试（开发 / 热更），通过 VS Code 调试终端启动。
- 自动识别 vue2（webpack / `uniapp-cli`）与 vue3（vite / `uniapp-cli-vite`）。
- 环境诊断命令，以及 HBuilderX 路径、项目目录、Vue 版本、App 平台等配置项。
- 注册 `hbx-pack` 任务类型，可在 `tasks.json` / `launch.json` 中引用。
