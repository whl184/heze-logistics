import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const manifest = JSON.parse(await readFile(join(root, 'src/manifest.json'), 'utf8'));
const appid = (process.env.WECHAT_APP_ID || manifest['mp-weixin']?.appid || '').trim();
if (!/^wx[\da-f]{16}$/i.test(appid)) {
  throw new Error('请在 WECHAT_APP_ID 中填写菏泽乡运通的正式小程序 AppID');
}

const api = URL.parse((process.env.VITE_API_BASE_URL || '').trim());
if (
  !api ||
  api.protocol !== 'https:' ||
  api.username ||
  api.password ||
  api.search ||
  api.hash ||
  !api.pathname.endsWith('/api')
) {
  throw new Error('请在 VITE_API_BASE_URL 中填写微信后台已登记的 HTTPS 接口地址，需以 /api 结尾');
}

const output = join(root, 'dist/build/wechat-release');
const cli = join(root, 'node_modules/@dcloudio/vite-plugin-uni/bin/uni.js');
const build = spawnSync(process.execPath, [cli, 'build', '-p', 'mp-weixin'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, UNI_OUTPUT_DIR: output, VITE_API_BASE_URL: api.href },
});
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status || 1);

const compiledApi = await readFile(join(output, 'lib/api.js'), 'utf8');
if (!compiledApi.includes(api.href)) {
  throw new Error('构建后的接口地址与配置不一致，请检查构建日志');
}
const projectFile = join(output, 'project.config.json');
const project = JSON.parse(await readFile(projectFile, 'utf8'));
project.appid = appid;
project.setting = { ...project.setting, urlCheck: true };
await writeFile(projectFile, JSON.stringify(project, null, 2) + '\n');
console.log(`微信开发者工具导入目录：${output}`);
