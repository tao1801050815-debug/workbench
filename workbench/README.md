# 幸存者工作台（PC + iOS 双端轻小说创作工作台）

专为《反正恋爱喜剧里没有幸存者》打造的双端写作与同步工作台，配合 **Gemini 网页端** 零 API 消耗写作，支持本地直接读写、GitHub 私有仓库直连、同一 WiFi 局域网快传，以及 **GitHub Actions 自动编译未签名 `.ipa` + 自签名软件源更新**。

---

## 一、 PC 端快速启动

```bash
cd workbench
npm install
npm run dev
```

* 浏览器访问：`http://127.0.0.1:5173`
* 同步服务端口：`4174`（启动时终端会打印本机局域网 WiFi 地址与 4 位配对 PIN 码；也可以直接在工作台「同步」页扫码或复制地址）。
* 生产模式单端口启动（同时托管构建好的前端与局域网接口）：
  ```bash
  npm run build
  npm run start
  ```

---

## 二、 iOS 自签名软件源自动打包与更新

1. 将整个仓库推送到你的 GitHub 仓库（建议开启 GitHub Actions 读写权限：`Settings -> Actions -> General -> Workflow permissions -> Read and write permissions`）。
2. 在 GitHub 仓库的 **Actions** 页面手动运行 `Build iOS Unsigned IPA & Update Self-Sign Sources`，或直接推送版本标签：
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```
3. Action 会在 `macos-14` 云端编译出未签名 `.ipa` 发布到 GitHub Release，并自动更新仓库根目录下的两份软件源：
   * **AltStore / SideStore 软件源 URL**：
     `https://raw.githubusercontent.com/<你的用户名>/<你的仓库名>/main/sources/altstore-source.json`
   * **轻松签 (ESign) / 全能签软件源 URL**：
     `https://raw.githubusercontent.com/<你的用户名>/<你的仓库名>/main/sources/esign-source.json`
4. 后续每次修改工作台代码后，只需再打一个新 tag（或手动点一次 Workflow），手机端软件源刷新即可直接覆盖更新。

> 提示：如果小说正文存放在私有仓库，而 AltStore / 轻松签需要公开链接才能免密下载软件源与 `.ipa`，建议把「公开的发行/软件源仓库」和「私有的小说正文仓库」分开：软件源发在公开仓库，iOS App 里的「同步中心」依然配置你的**私有小说仓库 + Token** 来拉取和推送正文。
