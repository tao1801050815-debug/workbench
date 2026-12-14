# 幸存者工作台（PC + iOS 双端轻小说写作工作台）

当前版本：`v0.2.0`

自用轻量级双端轻小说创作工作台，采用 Obsidian / Notion 极简工作区设计，配合网页端大模型（如 Gemini）零 API 消耗写作，支持本地磁盘直连、同一 WiFi 局域网双端自动 IP 检测快传、GitHub 私有仓库跨端同步，以及 GitHub Actions 云端自动编译未签名 iOS 安装包与自签名软件源。

---

## 核心功能

- **Obsidian / Notion 极简工作区**：可折叠分组文件树（设定 / 各卷 / 正文），PC 端支持一键收起侧栏专注写作；iOS 端优化原生惯性滚动，底部精简为 4 Tab（大纲 / 写作 / 设定 / 打包），顶栏左滑目录抽屉、右置同步与主题开关。
- **沉浸式书稿写作 + 三合一速查抽屉**：居中无框编辑区，支持切换黑体/书稿宋体与字号；底部实时状态胶囊一键呼出右侧抽屉，随时对照 **质量体检 / 本卷细纲 / 人物卡与知情边界**。
- **多卷与全链路创作管理**：支持自由切换与手动新增卷、手动添加章节、章节与任意文档重命名、一键新增角色设定与环境/世界观设定文档；章节正文自动按 `<对应卷>/正文/` 目录归档。
- **深色护眼模式**：支持「自动跟随系统 / 深色炭灰 / 浅色暖纸」三态切换与首帧防闪烁。
- **网页端 AI 协作打包台**：一键打包章节细纲、出场人物卡与文风红线；出稿后贴回自动清洗并按卷入库。
- **双端三层同步**：
  - **PC 端**：直接读写本地工作区 `.md` 文件。
  - **同一 WiFi 局域网**：PC 智能过滤虚拟网卡并持久化 PIN、展示双端 IP；iOS 支持 **一键自动检测双端 IP 并双向同步**（以最新修改时间为准）。
  - **GitHub 云端**：通过个人私有仓库 REST API 跨网 Pull / Push 同步。

---

## PC 端启动

双击 [workbench/启动工作台.bat](./workbench/启动工作台.bat)，或在命令行运行：

```bash
cd workbench
npm install
npm run dev
```

启动后浏览器访问 `http://127.0.0.1:5173`，详细说明见 [workbench/README.md](./workbench/README.md)。

---

## iOS 自签名软件源（随时更新）

本仓库已配置 GitHub Actions（[.github/workflows/ios-release.yml](./.github/workflows/ios-release.yml)），在 `macos-15` 上自动构建未签名 `.ipa` 并发布至 Release，同时自动更新以下两个软件源：

- **AltStore / SideStore 软件源**：
  `https://raw.githubusercontent.com/tao1801050815-debug/workbench/main/sources/altstore-source.json`
- **轻松签 (ESign) / 全能签软件源**：
  `https://raw.githubusercontent.com/tao1801050815-debug/workbench/main/sources/esign-source.json`
