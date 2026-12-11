import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createApp } from '../server/app.js';
import { DEMO_ROUTES, DEMO_STATIONS } from '../server/network.js';

const seedKey = 'local_share_network_initialized';
const addressReminder = '交件前请确认具体地点';
const stationWorkLinks = [
  'caoxian', 'dingtao', 'yuncheng', 'mudan', 'juancheng',
];
const newAccount = (username, name, entry) => ({
  username,
  name,
  password: randomBytes(24).toString('base64url'),
  entry,
});
const onlineStations = DEMO_STATIONS.map((station) => ({
  ...station,
  name: station.name.replace(/（示例）$/u, ''),
  address: addressReminder,
  hours: '按预约确认',
  directoryOnly: false,
}));
const onlineStationMap = new Map(onlineStations.map((station) => [station.id, station]));

function credentialsAt(privateDir) {
  mkdirSync(privateDir, { recursive: true, mode: 0o700 });
  if (process.platform === 'win32') {
    const account = execFileSync('whoami.exe', ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8' });
    const sid = /S-1-(?:\d+-)*\d+/.exec(account)?.[0];
    if (!sid) throw new Error('无法确认当前 Windows 用户，未能保护本机凭据文件。');
    execFileSync('icacls.exe', [
      privateDir, '/inheritance:r', '/grant:r', `*${sid}:(OI)(CI)F`,
    ], { stdio: 'pipe' });
  }
  const file = join(privateDir, 'accounts.json');
  if (!existsSync(file)) {
    const accounts = {
      administrator: newAccount('logistics-admin', '运营管理员', '/#/pages/admin/index'),
      courier: newAccount('logistics-driver', '运输工作账号', '/#/pages/courier/index'),
      stations: onlineStations.map((station, index) => ({
        ...newAccount(
          'logistics-' + stationWorkLinks[index], station.name + '工作账号', '/#/pages/station/index',
        ),
        stationId: station.id,
      })),
    };
    writeFileSync(file, JSON.stringify(accounts, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  }
  return JSON.parse(readFileSync(file, 'utf8'));
}

export async function openLocalShare(projectRoot, { development = false } = {}) {
  const privateDir = development
    ? join(projectRoot, '.local-share', 'private', 'development')
    : join(projectRoot, '.local-share', 'private');
  const accounts = credentialsAt(privateDir);
  const app = createApp({
    environment: 'production',
    demoMode: false,
    dbPath: join(privateDir, 'logistics.sqlite'),
    adminUsername: accounts.administrator.username,
    adminPassword: accounts.administrator.password,
    allowedOrigins: development ? ['http://127.0.0.1:5173', 'http://localhost:5173'] : [],
    wechat: { appid: '', secret: '', templateId: '', fields: {} },
  });
  try {
    await initializeNetwork(app, projectRoot, accounts);
  } catch (error) {
    app.locals.close();
    throw error;
  }
  return app;
}

async function initializeNetwork(app, projectRoot, accounts) {
  const db = app.locals.db;
  if (db.prepare('SELECT 1 FROM settings WHERE key=?').get(seedKey)) return;
  const directoryStations = ['heze-stations.json', 'heze-stations-current.json']
    .flatMap((filename) => JSON.parse(readFileSync(join(projectRoot, 'data-import', filename), 'utf8')))
    .map((station) => ({ ...station, directoryOnly: true }));
  const seedRoutes = DEMO_ROUTES.map((route) => ({
    ...route,
    bookingMode: 'by_request',
    departureTime: '按预约排班',
    schedule: '按预约排班',
    priceNote: '运营确认预约方案后登记寄件，运费到付',
    stops: route.stops.map((stop) => ({
      ...stop,
      name: onlineStationMap.get(stop.stationId).name,
      address: addressReminder,
      arrivalTime: '按预约排班',
    })),
  }));
  // Run the same catalog and staff-account validation used by the operations console.
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  let token;
  async function request(path, method = 'GET', body) {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(`初始化 ${path} 失败，${data.error?.message || response.status}`);
    return data.data;
  }
  async function mergeCatalog(path, seedItems) {
    const { items, revision } = await request(path + '?format=versioned');
    const known = new Set(items.map((item) => item.id));
    const missing = seedItems.filter((item) => !known.has(item.id));
    if (missing.length) await request(path, 'PUT', { revision, items: [...items, ...missing] });
  }
  try {
    const credentials = accounts.administrator;
    token = (await request('/auth/login', 'POST', {
      username: credentials.username,
      password: credentials.password,
    })).token;
    await mergeCatalog('/admin/stations', [...onlineStations, ...directoryStations]);
    await mergeCatalog('/admin/routes', seedRoutes);
    const existing = db.prepare('SELECT role FROM users WHERE username=?');
    for (const account of [accounts.courier, ...accounts.stations]) {
      const role = account.stationId ? 'station' : 'courier';
      const user = existing.get(account.username);
      if (user?.role === role) continue;
      if (user) throw new Error('已有工作账号的角色与初始化配置不一致。');
      const endpoint = account.stationId ? '/admin/station-accounts' : '/admin/couriers';
      await request(endpoint, 'POST', {
        username: account.username,
        password: account.password,
        name: account.name,
        ...(account.stationId ? { stationId: account.stationId } : {}),
      });
    }
    db.prepare('INSERT OR IGNORE INTO settings(key,value) VALUES (?,?)').run(seedKey, '1');
    await request('/auth/logout', 'POST');
  } finally {
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
}
