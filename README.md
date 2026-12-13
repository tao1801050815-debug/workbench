# 幸存者工作台（PC + iOS 双端轻小说写作工作台）

自用轻量级双端轻小说创作工作台，配合网页端大模型（如 Gemini）零 API 消耗写作，支持本地磁盘直连、GitHub 私有仓库跨端同步、同一 WiFi 局域网快传，以及 GitHub Actions 云端自动编译未签名 iOS 安装包与自签名软件源。

---

## 核心功能

- **设定集 & 结构化人物书**：解析 Markdown 设定集，集中管理角色卡片、知情边界与关系刻度，支持源码直编。
- **卷纲 & 分章细纲看板**：按章节浏览主事件、关系推进与章末钩子，一键新建或打开正文。
- **网页端 AI 协作打包台**：一键将章节细纲、出场人物卡与文风红线打包复制到剪贴板；出稿后贴回即可自动清洗入库。
- **轻小说质量门体检仪**：毫秒级统计有效字数（目标 3000~4000）、对话占比（建议 35%~65%）、超长纯叙述段与禁用 AI 套话高亮。
- **双端三层同步**：
  - **PC 端**：直接读写本地工作区 `.md` 文件。
  - **同一 WiFi 局域网**：PC 自动生成局域网地址、PIN 码与配对二维码，iOS 端秒级双向增量同步。
  - **GitHub 云端**：通过个人私有仓库 REST API 跨网同步。

---

## PC 端启动

```bash
cd workbench
npm install
npm run dev
```

启动后浏览器访问 `http://127.0.0.1:5173`，详细说明见 [workbench/README.md](./workbench/README.md)。

---

## iOS 自签名软件源（随时更新）

本仓库已配置 GitHub Actions（[.github/workflows/ios-release.yml](./.github/workflows/ios-release.yml)），在 `macos-14` 上自动构建未签名 `.ipa` 并发布至 Release，同时自动更新以下两个软件源：

- **AltStore / SideStore 软件源**：
  `https://raw.githubusercontent.com/tao1801050815-debug/workbench/main/sources/altstore-source.json`
- **轻松签 (ESign) / 全能签软件源**：
  `https://raw.githubusercontent.com/tao1801050815-debug/workbench/main/sources/esign-source.json`
