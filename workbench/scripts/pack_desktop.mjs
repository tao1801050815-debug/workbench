import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKBENCH_DIR = path.resolve(__dirname, '..');
const ELECTRON_DIST = path.join(WORKBENCH_DIR, 'node_modules', 'electron', 'dist');
const DIST_DIR = path.join(WORKBENCH_DIR, 'dist');
const RELEASE_DIR = path.join(WORKBENCH_DIR, 'release', '幸存者工作台');
const APP_DIR = path.join(RELEASE_DIR, 'resources', 'app');
const TARGET_EXE = path.join(RELEASE_DIR, '幸存者工作台.exe');

if (!fs.existsSync(path.join(ELECTRON_DIST, 'electron.exe'))) {
  console.error('未找到本地 Electron 运行时，请先运行: node node_modules/electron/install.js');
  process.exit(1);
}
if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  console.error('未找到前端构建产物 dist/index.html，请先运行: npm run build');
  process.exit(1);
}

if (!fs.existsSync(TARGET_EXE)) {
  console.log('[桌面打包] 首次初始化独立桌面运行时...');
  fs.rmSync(RELEASE_DIR, { recursive: true, force: true });
  fs.mkdirSync(RELEASE_DIR, { recursive: true });
  fs.cpSync(ELECTRON_DIST, RELEASE_DIR, { recursive: true });
  fs.renameSync(path.join(RELEASE_DIR, 'electron.exe'), TARGET_EXE);
  const defaultAsar = path.join(RELEASE_DIR, 'resources', 'default_app.asar');
  if (fs.existsSync(defaultAsar)) {
    fs.rmSync(defaultAsar, { force: true });
  }
} else {
  console.log('[桌面打包] 检测到已有桌面运行时，执行增量刷新 resources/app...');
}

fs.rmSync(APP_DIR, { recursive: true, force: true });
fs.mkdirSync(APP_DIR, { recursive: true });
fs.cpSync(DIST_DIR, path.join(APP_DIR, 'dist'), { recursive: true });
fs.cpSync(path.join(WORKBENCH_DIR, 'electron'), path.join(APP_DIR, 'electron'), { recursive: true });
fs.cpSync(path.join(WORKBENCH_DIR, 'server'), path.join(APP_DIR, 'server'), { recursive: true });

fs.mkdirSync(path.join(APP_DIR, 'public'), { recursive: true });
const iconSrc = path.join(WORKBENCH_DIR, 'public', 'icon.png');
if (fs.existsSync(iconSrc)) {
  fs.copyFileSync(iconSrc, path.join(APP_DIR, 'public', 'icon.png'));
}

const rootPkg = JSON.parse(fs.readFileSync(path.join(WORKBENCH_DIR, 'package.json'), 'utf8'));
const runtimePkg = {
  name: rootPkg.name,
  version: rootPkg.version,
  private: true,
  type: 'module',
  main: 'electron/main.mjs',
  description: rootPkg.description,
};
fs.writeFileSync(path.join(APP_DIR, 'package.json'), JSON.stringify(runtimePkg, null, 2), 'utf8');

console.log(`[桌面打包] 完成！独立桌面程序已就绪：${TARGET_EXE}`);
