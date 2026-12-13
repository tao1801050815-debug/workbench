import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  computeSyncDiff,
  createSyncServer,
  inferCategory,
  listLanInterfaces,
  resolveSafeNovelPath,
  scanNovelFiles,
} from '../server/localSyncServer.mjs';
import { buildSourceDocuments } from '../scripts/generate_sources.mjs';

test('路径安全校验拦截越界与非 md 文件', () => {
  assert.equal(resolveSafeNovelPath('../secrets.txt'), null);
  assert.equal(resolveSafeNovelPath('设定/../../evil.md'), null);
  assert.equal(resolveSafeNovelPath('workbench/package.json'), null);
  assert.equal(resolveSafeNovelPath('设定/总设定集.txt'), null);

  const ok = resolveSafeNovelPath('设定/总设定集.md');
  assert.ok(ok);
  assert.equal(ok.normalized, '设定/总设定集.md');

  const volChapter = resolveSafeNovelPath('第一卷/正文/第01章_序幕.md');
  assert.ok(volChapter);
  assert.equal(volChapter.normalized, '第一卷/正文/第01章_序幕.md');
  assert.equal(inferCategory('第一卷/正文/第01章_序幕.md'), 'chapter');
  assert.equal(inferCategory('第二卷/正文/第11章_新篇.md'), 'chapter');
  assert.equal(inferCategory('第一卷/卷纲.md'), 'volume');
});

test('工作区扫描能读取设定与第一卷文档', () => {
  const files = scanNovelFiles();
  const paths = files.map((f) => f.path);
  assert.ok(paths.includes('设定/总设定集.md'));
  assert.ok(paths.includes('第一卷/卷纲.md'));
  assert.ok(paths.includes('第一卷/细纲_第01-10章.md'));
});

test('局域网同步双向差异计算准确', () => {
  const pcFiles = [
    { path: '设定/总设定集.md', sha256: 'aaa', updatedAt: 200 },
    { path: '正文/第01章.md', sha256: 'bbb', updatedAt: 100 },
    { path: '正文/第02章.md', sha256: 'ccc', updatedAt: 100 },
  ];
  const iosFiles = [
    { path: '设定/总设定集.md', sha256: 'aaa', updatedAt: 200 },
    { path: '正文/第01章.md', sha256: 'bbb-edit', updatedAt: 300 },
    { path: '正文/第03章.md', sha256: 'ddd', updatedAt: 400 },
  ];

  const diffs = computeSyncDiff(pcFiles, iosFiles);
  const byPath = Object.fromEntries(diffs.map((d) => [d.path, d.status]));
  assert.equal(byPath['设定/总设定集.md'], 'same');
  assert.equal(byPath['正文/第01章.md'], 'ios-newer');
  assert.equal(byPath['正文/第02章.md'], 'pc-only');
  assert.equal(byPath['正文/第03章.md'], 'ios-only');
});

test('双格式自签名软件源 JSON 字段完整', () => {
  const { altstoreSource, esignSource } = buildSourceDocuments({
    version: 'v1.2.3',
    downloadUrl: 'https://example.com/app.ipa',
    ipaSize: 12345678,
    releaseDateIso: '2026-12-13T14:00:00.000Z',
    repoSlug: 'demo/survivor',
  });

  assert.equal(altstoreSource.apps[0].versions[0].version, '1.2.3');
  assert.equal(altstoreSource.apps[0].versions[0].size, 12345678);
  assert.equal(esignSource.apps[0].version, '1.2.3');
  assert.equal(esignSource.apps[0].downloadURL, 'https://example.com/app.ipa');
});

test('网卡智能排序优先选择物理 Wi-Fi/以太网并降权虚拟网卡', () => {
  const mockNets = {
    'vEthernet (WSL)': [{ family: 'IPv4', internal: false, address: '172.24.16.1' }],
    'VMware Network Adapter VMnet8': [{ family: 'IPv4', internal: false, address: '192.168.183.1' }],
    'Clash Meta': [{ family: 'IPv4', internal: false, address: '198.18.0.1' }],
    'WLAN': [{ family: 'IPv4', internal: false, address: '192.168.31.88' }],
    'Loopback Pseudo-Interface 1': [{ family: 'IPv4', internal: true, address: '127.0.0.1' }],
  };

  const list = listLanInterfaces(mockNets, 4174);
  assert.equal(list.length, 4);
  assert.equal(list[0].ip, '192.168.31.88');
  assert.equal(list[0].recommended, true);
  assert.equal(list[0].isVirtual, false);
  assert.equal(list.find((i) => i.name.includes('WSL'))?.isVirtual, true);
  assert.equal(list.find((i) => i.name.includes('Clash'))?.isVirtual, true);
});

test('PC 本地同步服务 HTTP 接口集成测试', async () => {
  const server = createSyncServer({ pin: '4321' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const infoRes = await fetch(`${baseUrl}/api/info`);
    assert.equal(infoRes.status, 200);
    const info = await infoRes.json();
    assert.equal(info.name, 'survivor-workbench-sync');
    assert.equal(info.pin, '4321');
    assert.ok(Array.isArray(info.allLanUrls));
    assert.equal(info.clientIp, '127.0.0.1');
    assert.ok(info.hostname);

    const filesRes = await fetch(`${baseUrl}/api/files`);
    assert.equal(filesRes.status, 200);
    const filesJson = await filesRes.json();
    assert.ok(filesJson.files.length >= 4);

    const badRes = await fetch(`${baseUrl}/api/file?path=${encodeURIComponent('../package.json')}`);
    assert.equal(badRes.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('PC 本地同步服务支持在卷内正文目录新建并重命名章节文件', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'workbench-rename-test-'));
  const server = createSyncServer({ novelRoot: tmpRoot, pin: '5678' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const putRes = await fetch(`${baseUrl}/api/file`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: '第二卷/正文/第01章_旧标题.md',
        content: '# 第 1 章：旧标题\n\n测试正文',
      }),
    });
    assert.equal(putRes.status, 200);
    const created = await putRes.json();
    assert.equal(created.category, 'chapter');

    const renameRes = await fetch(`${baseUrl}/api/file/rename`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromPath: '第二卷/正文/第01章_旧标题.md',
        toPath: '第二卷/正文/第01章_新标题.md',
        content: '# 第 1 章：新标题\n\n测试正文',
      }),
    });
    assert.equal(renameRes.status, 200);
    const renamed = await renameRes.json();
    assert.equal(renamed.path, '第二卷/正文/第01章_新标题.md');
    assert.equal(fs.existsSync(path.join(tmpRoot, '第二卷', '正文', '第01章_旧标题.md')), false);
    assert.equal(fs.existsSync(path.join(tmpRoot, '第二卷', '正文', '第01章_新标题.md')), true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
