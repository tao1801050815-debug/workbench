# 幸存者工作台（Survivor Workbench）开发交接文稿

> **用途**：供切换至独立工作区继续开发、重构或由新会话接手时快速对齐上下文。本文档仅包含工作台工程信息，不含任何小说隐私文本。

---

## 一、 项目概况与当前基线

* **GitHub 仓库**：`https://github.com/tao1801050815-debug/workbench`（公开仓库，用于托管工作台源码、Release `.ipa` 与自签名软件源）
* **当前分支与基线提交**：`main` 分支，最新提交 `806abc0`（标签 `v0.10.0`）
* **当前版本号**：`0.10.0`（`workbench/package.json`）
* **核心定位**：PC（Windows）+ iOS（Capacitor 6 自签名侧载）双端轻小说创作工作台，主打配合 **Gemini 网页端**零 API 消耗写作，支持本地磁盘直连、同 WiFi 局域网双向快传、GitHub 私有小说仓库同步。
* **技术栈**：
  * 前端：`React 18` + `TypeScript 5.6` + `Vite 5` + `Tailwind CSS 3` + `lucide-react` + `qrcode`
  * iOS 桥接：`@capacitor/core` / `@capacitor/ios` / `filesystem` / `preferences` / `clipboard` / `network`（v6）
  * PC 本地服务：纯 Node.js 20+ 内置模块（`http` / `fs` / `path` / `os` / `crypto`），零后端第三方框架依赖
  * CI/CD：GitHub Actions（`macos-15` runner）自动编出未签名 `.ipa` 并刷新双格式自签名软件源

---

## 二、 代码结构与模块职责

```text
.
├── .github/workflows/ios-release.yml      # iOS 云端编译未签名 .ipa + Release + 双软件源回推
├── .gitignore                             # 隔离本地小说目录（设定/、第一卷/、正文/ 等）与编译产物
├── README.md                              # 仓库根目录说明与自签名源订阅地址
├── sources/
│   ├── altstore-source.json               # AltStore / SideStore 标准软件源
│   └── esign-source.json                  # 轻松签 (ESign) / 全能签软件源
└── workbench/
    ├── package.json                       # 依赖与脚本（dev / build / start / test / cap:sync）
    ├── capacitor.config.ts                # Capacitor 6 配置（appId: com.kasuga.survivor.workbench）
    ├── index.html                         # 入口页（含 icon.png 引用）
    ├── public/icon.png                    # 1024x1024 应用图标（兼作软件源图标与 Xcode AppIcon）
    ├── server/
    │   └── localSyncServer.mjs            # PC 本地文件读写 API + 同 WiFi 局域网差异同步服务（端口 4174）
    ├── scripts/
    │   ├── dev.mjs                        # 并行拉起 Vite(5173) 与 localSyncServer(4174)
    │   └── generate_sources.mjs           # 生成 altstore-source.json 与 esign-source.json
    ├── tests/
    │   └── core.test.mjs                  # Node 内置单测（5 个用例：路径安全、扫描、diff、软件源、HTTP 集成）
    └── src/
        ├── App.tsx                        # 主框架（PC 侧边栏 + 手机底部 Tab + 设定/大纲/编辑器与质检面板）
        ├── components/
        │   ├── PromptPanel.tsx            # Gemini 网页端一键打包复制 & 正文贴回清洗入库
        │   └── SyncPanel.tsx              # 局域网二维码/快传 + GitHub 私有仓库 Pull/Push 面板
        └── core/
            ├── types.ts                   # 全局类型定义
            ├── workspaceAdapter.ts        # 双端存储适配（PC 走 /api/* 写磁盘，iOS 走 IndexedDB + Capacitor Filesystem）
            ├── draftChecker.ts            # 轻小说质量门（字数 3000~4000、对话占比 35%~65%、10 项禁用 AI 词、超长段）
            ├── promptBuilder.ts           # 解析总设定集人物卡 & 细纲章节，拼装 Gemini Prompt
            └── githubSync.ts              # GitHub REST API v3 拉推 + 局域网同步客户端
```

---

## 三、 切换工作区时的关键注意事项

### 1. 小说目录路径耦合（换工作区必看）
* 当前 `workbench/server/localSyncServer.mjs` 默认将**工作台的上级目录**视为小说根目录：
  ```js
  const WORKBENCH_DIR = path.resolve(__dirname, '..');
  const NOVEL_ROOT = path.resolve(WORKBENCH_DIR, '..');
  ```
* 如果你把本仓库单独 `git clone` 到一个独立目录开发，**`NOVEL_ROOT` 将不再指向你的小说文件夹 `e:\antigravity\work\novel2`**。
* **建议第一项改造**：支持环境变量 `process.env.NOVEL_ROOT`（或在工作台设置里配置本地小说目录路径），并把 `tests/core.test.mjs` 里依赖真实小说文件的测试改为使用临时夹具目录，避免独立仓库跑 `npm test` 时因缺少 `设定/总设定集.md` 而失败。

### 2. 已踩过并根治的 CI / 构建坑（切勿回退）
1. **macOS Runner 标签**：GitHub 已下线 `macos-14`，必须保持 `runs-on: macos-15`（或 `macos-latest`）。
2. **Capacitor 6 编译目标**：必须用 `-workspace ios/App/App.xcworkspace`，不可改为 `-project App.xcodeproj`，否则报 `no such module 'Capacitor'`。
3. **Tag 触发回推软件源**：`push: tags: ['v*']` 检出的是 `detached HEAD`。已通过 `fetch-depth: 0` + 暂存 `/tmp` + `git checkout -B main origin/main` + `git push origin main` 解决。
4. **版本号与图标对齐**：
   * `Info.plist` 中的 `CFBundleShortVersionString` 已在归档与打包阶段强制同步为 `VERSION`，确保与软件源 JSON 一致；
   * `generate_sources.mjs` 输出的 ISO 时间去掉了毫秒后缀（兼容旧版 SideStore/AltStore）；
   * `workbench/public/icon.png` 必须保留，供软件源 `iconURL` 与 Xcode `AppIcon` 共用。
5. **依赖兼容**：`package.json` 中 `postcss` 需保持 `^8.4.47`（不可误写 10.x，否则与 `autoprefixer` peer 依赖冲突）。
6. **隐私边界**：小说内容（`设定/`、`第一卷/`、`正文/`、`初始大纲.md`）必须留在 `.gitignore` 外，仅通过 App 内的「同步中心」连往**私有小说仓库**。

---

## 四、 已验证命令速查

在 `workbench/` 目录下执行：

```bash
npm install                       # 安装依赖
npm test                          # 运行 5 项核心单元测试与本地同步服务集成测试
npm run build                     # TypeScript 严格检查 (tsc -b) + Vite 生产打包
npm run dev                       # 同时启动前端(5173)与本地同步服务(4174)
npm run start                     # 生产模式单端口(4174)托管静态页与局域网同步接口
```

发布新 iOS 版本：
```bash
# 修改 workbench/package.json 的 version 后：
git tag v0.10.1
git push origin v0.10.1
```

---

## 五、 下一阶段推荐迭代清单（Backlog）

按优先级排序，方便在新工作区直接开工：

1. **[P0] 解耦 `NOVEL_ROOT` 路径与测试夹具**：支持 `NOVEL_ROOT` 环境变量或配置文件指定任意本地小说目录；让 `npm test` 在无小说文件的独立仓库中也能 100% 通过。
2. **[P1] iOS 端真机扫码配对**：目前 PC 端已生成局域网地址 + PIN 的二维码，iOS 端还需手动输入；可接入 `@capacitor-mlkit/barcode-scanning` 或摄像头扫码直接填入 `lanServerUrl` 和 `lanPin`。
3. **[P1] 多卷细纲与自由新建目录支持**：目前 `App.tsx` 默认读取第一个 `第一卷/细纲_*.md`，后续扩展到多卷切换（`第二卷/`、`第三卷/`）及自定义新建设定/人物卡文件。
4. **[P2] 人物卡结构化编辑**：目前人物书卡片为解析展示、编辑走源码；可增加表单直接修改“当前知情边界 / 关系刻度”并精准回写对应 Markdown 段落。
5. **[P2] 同步冲突可视化 Diff**：当 PC 与 iOS 同时改了同一章节时，在同步中心弹出左右对比视图让用户手动选保留哪一版，而不是仅按 `updatedAt` 覆盖。
6. **[P3] 编辑器体验增强**：正文编辑器增加禁用 AI 套话的**行内高亮跳转**、自动定时保存草稿（防意外切后台丢字）以及深色护眼主题。
