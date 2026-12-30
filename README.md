# PerchTodo

一款受 PixelPerch 视觉风格启发的 Windows 桌面顶部悬浮待办 + 番茄钟绿色便携工具（Electron + React + TypeScript + Tailwind CSS v4）。

## 核心特性

- **顶部迷你胶囊与悬浮面板**：不遮挡工作区，支持顶边左右拖动、悬停/点击展开、鼠标移出自动隐藏、钉住固定与全局快捷键（默认 `Alt+Q`）。
- **待办与多点到期提醒**：支持今日待办 / 全部清单 / 归档管理、自定义时间选择与快捷预设，以及类似钉钉的提前多点提醒与不抢焦点双通道提示（轻玻璃提示音 + Windows 原生通知）。
- **任务绑定番茄钟与专注统计**：支持自定义专注/短休/长休分钟数与 `2 / 3 / 4 / 5 / 6` 轮长休间隔，支持自由专注或绑定指定待办并在顶部胶囊实时倒计时。
- **11 套主题与不透明度调节**：包含壁纸取色、玻璃、黑白、黑色、石墨、浅色、海洋、森林、日落、玫瑰、紫罗兰，支持面板透明度与「收起时不透明」。
- **零原生编译依赖 & 绿色便携存储**：纯 TypeScript 原子替换写入 `./data/store.json`，无需 C++ Build Tools，支持设置页一键导出/导入 JSON 备份。

## 开发与打包

### 环境要求
- Windows 10 / 11
- Node.js 22+（推荐 v24）
- pnpm

### 常用命令

```powershell
# 安装依赖
pnpm install

# 本地开发模式
pnpm dev

# 类型检查与单元测试
pnpm typecheck
pnpm test

# 构建免安装绿色便携目录（输出至 release/win-unpacked/PerchTodo.exe）
pnpm build:portable
```

如国内网络下载 Electron 较慢，可在打包前临时配置镜像：

```powershell
$env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
$env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/'
pnpm build:portable
```

> `pnpm build:portable` 会在重新打包前自动备份并还原 `release/win-unpacked/data/` 中的用户数据。

## 自动打包发版（GitHub Actions）

仓库已配置 [.github/workflows/release.yml](.github/workflows/release.yml)。每次推送 `v*` 版本标签后，GitHub 云端会自动执行类型检查、单元测试、打包 Windows 绿色版 `.zip` 并发布到 **Releases**：

```powershell
git tag v1.0.0
git push origin v1.0.0
```

也可在 GitHub 仓库的 **Actions → Release Windows Portable → Run workflow** 手动触发一次云端构建（产物会作为临时 Artifact 保留 7 天）。

## 跨电脑迁移数据

- 所有待办、专注统计与设置均保存在 `PerchTodo.exe` 同级的 `data/store.json`。
- 可在旧电脑「设置 → 导出 JSON 备份」，在新电脑打开 PerchTodo 后点击「导入恢复」。
