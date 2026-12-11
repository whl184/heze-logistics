import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { uniqueItems, stationSchema } from '../server/network.js';
import { directoryPhonePattern, stationDirectoryKey } from '../shared/station-catalog.js';

const { values } = parseArgs({
  options: {
    file: { type: 'string', default: 'data-import/heze-stations.json' },
    api: { type: 'string', default: 'http://127.0.0.1:3002/api' },
    demo: { type: 'boolean', default: false },
    apply: { type: 'boolean', default: false },
  },
});
const apiBase = values.api.replace(/\/$/, '');
const importRow = stationSchema.refine(
  (row) => (row.phone ? directoryPhonePattern.test(row.phone) : row.phones.length > 0),
  '请填写中国大陆手机号或带0530区号的座机',
);
const incoming = z.array(importRow).max(2000).parse(
  JSON.parse(await readFile(resolve(values.file), 'utf8')),
);
let token = process.env.HEZE_IMPORT_TOKEN || '';
async function request(path, options = {}) {
  const response = await fetch(apiBase + path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(30000),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message || `请求失败 (${response.status})`);
  return body.data;
}
if (values.demo) {
  const health = await request('/health');
  if (!health.demoMode)
    throw new Error('--demo 只能连接体验服务，正式环境请设置 HEZE_IMPORT_TOKEN');
  token = (await request('/auth/demo', { method: 'POST', body: JSON.stringify({ role: 'admin' }) }))
    .token;
}
if (!token) throw new Error('请设置管理员 HEZE_IMPORT_TOKEN；本地体验可显式加 --demo');
const { items: existing, revision } = await request('/admin/stations?format=versioned');
const knownIds = new Set(existing.map((row) => row.id));
const knownKeys = new Set(existing.map(stationDirectoryKey));
const additions = incoming.filter((row) => {
  const key = stationDirectoryKey(row);
  if (knownIds.has(row.id) || knownKeys.has(key)) return false;
  knownIds.add(row.id);
  knownKeys.add(key);
  return true;
});
const next = uniqueItems(stationSchema, 2000).parse([...additions, ...existing]);
console.log(
  `原有 ${existing.length} 条，本次 ${incoming.length} 条，去重后新增 ${additions.length} 条，合计 ${next.length} 条。`,
);
if (!values.apply) {
  console.log('当前仅预览；确认数据后加 --apply 保存。');
} else if (additions.length) {
  const backupDirectory = resolve('.local-share/import-backups');
  await mkdir(backupDirectory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await writeFile(
    resolve(backupDirectory, `stations-${stamp}.json`),
    JSON.stringify(existing, null, 2),
    'utf8',
  );
  const saved = await request('/admin/stations', {
    method: 'PUT',
    body: JSON.stringify({ revision, items: next }),
  });
  console.log(`已保存 ${saved.items.length} 个站点；导入前资料已备份。`);
} else {
  console.log('资料已在站点列表中，无需重复导入。');
}
