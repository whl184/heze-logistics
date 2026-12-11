import { fileURLToPath } from 'node:url';
import { openLocalShare } from './initialize-local-share.mjs';

process.env.NODE_ENV = 'production';
process.env.DEMO_MODE = 'false';
const development = process.argv.includes('--development');
process.env.TRUST_PROXY = development ? '0' : '1';
process.env.SUPPORT_PHONE = '';
for (const key of Object.keys(process.env)) {
  if (key.startsWith('WECHAT_') || key.startsWith('ADMIN_')) delete process.env[key];
}
const prepare = process.argv[2] === '--prepare';
const port = prepare ? null : Number(process.argv[2] || 3002);
if (!prepare && (!Number.isInteger(port) || port < 1024 || port > 65535)) {
  throw new Error('分享端口必须在 1024–65535 之间');
}
const app = await openLocalShare(fileURLToPath(new URL('..', import.meta.url)), { development });
if (prepare) {
  app.locals.close();
  const directory = development ? '.local-share/private/development' : '.local-share/private';
  console.log(`正式数据已准备。本机工作账号见 ${directory}/accounts.json。`);
  process.exit();
}
const server = app.listen(port, '127.0.0.1', () => {
  console.log(`菏泽乡运通正式${development ? '开发' : '分享'}服务 http://127.0.0.1:${port}`);
});
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  server.close(() => {
    app.locals.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
