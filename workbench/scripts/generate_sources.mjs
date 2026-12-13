import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKBENCH_DIR = path.resolve(__dirname, '..');

/**
 * 生成 AltStore/SideStore 与 轻松签(ESign)/全能签 兼容的双格式自签名软件源 JSON。
 */
export function buildSourceDocuments({
  version,
  downloadUrl,
  ipaSize,
  releaseDateIso,
  repoSlug,
  releaseNotes = '《反正恋爱喜剧里没有幸存者》双端工作台常规更新：设定集同步、Gemini打包器与局域网WiFi快传。',
}) {
  const safeVersion = String(version).replace(/^v/i, '');
  const bundleId = 'com.kasuga.survivor.workbench';
  const appName = '幸存者工作台';
  const iconUrl = `https://raw.githubusercontent.com/${repoSlug}/main/workbench/public/icon.png`;

  const altstoreSource = {
    name: '幸存者小说工作台源',
    subtitle: '《反正恋爱喜剧里没有幸存者》PC+iOS 双端同步创作工具',
    description: '自建私人轻小说创作工作台与设定同步软件源，支持 AltStore / SideStore。',
    identifier: `${bundleId}.source`,
    sourceURL: `https://raw.githubusercontent.com/${repoSlug}/main/sources/altstore-source.json`,
    apps: [
      {
        name: appName,
        bundleIdentifier: bundleId,
        developerName: 'Kasuga Haruma',
        subtitle: '轻小说设定同步 · Gemini打包 · 质检编辑器',
        localizedDescription:
          '专为《反正恋爱喜剧里没有幸存者》打造的随身写作工作台。支持设定集与人物书查看、Gemini 网页端 Prompt 一键打包、3000~4000字轻小说体检仪，以及 GitHub 仓库与同 WiFi 局域网双向同步。',
        iconURL: iconUrl,
        tintColor: '#2B547E',
        category: 'productivity',
        versions: [
          {
            version: safeVersion,
            date: releaseDateIso,
            size: ipaSize,
            downloadURL: downloadUrl,
            localizedDescription: releaseNotes,
            minOSVersion: '14.0',
          },
        ],
        appPermissions: {
          entitlements: [],
          privacy: {
            NSLocalNetworkUsageDescription: '用于在相同 WiFi 下发现并连接 PC 本地同步服务，完成设定与正文快传。',
          },
        },
      },
    ],
    news: [],
  };

  const esignSource = {
    name: '幸存者小说工作台源 (ESign)',
    identifier: `${bundleId}.esign`,
    sourceURL: `https://raw.githubusercontent.com/${repoSlug}/main/sources/esign-source.json`,
    apps: [
      {
        name: appName,
        bundleIdentifier: bundleId,
        version: safeVersion,
        versionDate: releaseDateIso,
        size: ipaSize,
        downloadURL: downloadUrl,
        developerName: 'Kasuga Haruma',
        localizedDescription: releaseNotes,
        iconURL: iconUrl,
        tintColor: '#2B547E',
      },
    ],
  };

  return { altstoreSource, esignSource };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const pkg = JSON.parse(fs.readFileSync(path.join(WORKBENCH_DIR, 'package.json'), 'utf8'));
  const repoSlug = process.env.GITHUB_REPOSITORY || 'yourname/your-repo';
  const version = process.env.APP_VERSION || pkg.version;
  const ipaSize = Number(process.env.IPA_SIZE || 0);
  const downloadUrl =
    process.env.IPA_DOWNLOAD_URL ||
    `https://github.com/${repoSlug}/releases/download/v${version}/SurvivorWorkbench-v${version}-unsigned.ipa`;
  const releaseDateIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  const { altstoreSource, esignSource } = buildSourceDocuments({
    version,
    downloadUrl,
    ipaSize,
    releaseDateIso,
    repoSlug,
  });

  const outDir = path.resolve(WORKBENCH_DIR, '..', 'sources');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'altstore-source.json'), JSON.stringify(altstoreSource, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(outDir, 'esign-source.json'), JSON.stringify(esignSource, null, 2) + '\n', 'utf8');
  console.log(`已生成双格式软件源至 ${outDir}`);
}
