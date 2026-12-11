import 'dotenv/config';
import { createApp } from './app.js';

const demoMode = process.env.DEMO_MODE === 'true';
const app = createApp({ demoMode });
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const server = app.listen(port, host, () => {
  console.log(`菏泽乡运通 API: http://${host}:${port}`);
  console.log(
    demoMode
      ? '体验模式：使用示例数据，支付不会产生真实交易。'
      : '正式模式：微信登录及运营账号按环境配置启用。',
  );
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
