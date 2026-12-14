# 幸存者工作台（PC + iOS 双端轻小说创作工作台）

当前版本：`v0.2.0`

专为轻小说创作打造的 **PC + iOS 双端极简工作台**，采用 Obsidian / Notion 风格低噪分组工作区，支持配合 **Gemini 网页端**零 API 消耗写作、本地磁盘直连、同一 WiFi 局域网双端自动 IP 检测快传、GitHub 私有仓库同步，以及 **GitHub Actions 自动编译未签名 `.ipa` + 自签名软件源更新**。

---

## 一、 核心特性

* **Obsidian / Notion 极简工作区**：
  * 左侧可折叠分组文件树（按 `设定`、`各卷 → 卷纲 / 细纲 / 正文`、`其他文档` 清晰归类），PC 端支持一键收起侧栏进入专注模式；
  * iOS 端深度优化 WKWebView 滚动流畅度，底部精简为 4 个核心 Tab（大纲 / 写作 / 设定 / 打包），顶栏左拉目录抽屉、右置同步与主题图标。
* **沉浸式书稿写作 + 三合一速查抽屉**：
  * 默认全宽居中无框书稿画布，支持一键切换 **无衬线黑体 / 书稿宋体** 与 **小 / 中 / 大字号**，支持 `Ctrl/Cmd + S` 快捷保存；
  * 底部实时状态胶囊（字数、对话占比、质量警告数），点击呼出右侧三合一抽屉，随时对照 **轻小说质量门体检 / 本卷细纲 / 人物卡与知情边界**。
* **完整卷 / 章节 / 设定管理**：
  * 支持多卷切换与手动新增卷（自动生成 `卷纲.md` 与 `细纲.md`）；
  * 章节正文统一归档在 `<对应卷>/正文/第XX章_<标题>.md`（如 `第一卷/正文/`）；
  * 支持手动添加新章节、章节与任意文档重命名（同步更新细纲与正文首行标题）；
  * 支持一键新增角色设定（追加至 `设定/总设定集.md`）与新增独立环境/世界观/物品/势力设定文档。
* **三态外观主题（自动 / 深色护眼 / 浅色暖纸）**：跟随系统或手动切换，首帧防闪烁适配。
* **双端同步中心**：
  * **局域网 WiFi 快传**：PC 端自动过滤 WSL / VMware / VPN 等虚拟网卡并持久化 PIN，展示双端 IP 状态与多网卡切换；iOS 端支持 **一键自动检测双端 IP 并同步**（自动探测局域网 PC 并完成双向差异同步，以最新修改时间为准）。
  * **GitHub 私有仓库同步**：支持 Pull / Push 跨网同步。

---

## 二、 PC 端快速启动

直接双击 `workbench/启动工作台.bat`，或在 `workbench/` 目录下运行：

```bash
npm install
npm run dev
```

* 浏览器访问：`http://127.0.0.1:5173`
* 同步服务端口：`4174`（支持环境变量 `NOVEL_ROOT` 指定小说根目录，默认指向工作台上级目录）。
* 生产模式单端口启动（同时托管构建好的前端与局域网接口）：
  ```bash
  npm run build
  npm run start
  ```
* 运行单元测试：
  ```bash
  npm test
  ```

---

## 三、 iOS 自签名软件源自动打包与更新

1. 在 GitHub 仓库开启 Actions 读写权限（`Settings -> Actions -> General -> Workflow permissions -> Read and write permissions`）。
2. 在 **Actions** 页面手动触发 `Build iOS Unsigned IPA & Update Self-Sign Sources`，或推送版本标签：
   ```bash
   git tag v0.2.0
   git push origin v0.2.0
   ```
3. Workflow 会在 `macos-15` 云端自动编译未签名 `.ipa` 发布到 GitHub Release，并同步更新仓库根目录下的两份软件源：
   * **AltStore / SideStore 软件源 URL**：
     `https://raw.githubusercontent.com/<你的用户名>/<你的仓库名>/main/sources/altstore-source.json`
   * **轻松签 (ESign) / 全能签软件源 URL**：
     `https://raw.githubusercontent.com/<你的用户名>/<你的仓库名>/main/sources/esign-source.json`

> 提示：建议将「公开的发行/软件源仓库」与「私有的小说正文仓库」分开，App 内的「同步中心」仍可绑定私有小说仓库 Token 拉推正文，确保小说隐私安全。
