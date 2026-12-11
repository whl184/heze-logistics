import QRCode from 'qrcode';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const url = new URL(process.argv[2]);
if (url.protocol !== 'https:' || !url.hostname.endsWith('.trycloudflare.com')) {
  throw new Error('请传入本次生成的 HTTPS 分享地址');
}
const folder = fileURLToPath(new URL('../.local-share/', import.meta.url));
await mkdir(folder, { recursive: true });
await QRCode.toFile(resolve(folder, '手机分享二维码.png'), url.href, {
  type: 'png', width: 600, margin: 4, errorCorrectionLevel: 'M',
});
const qr = await QRCode.toString(url.href, { type: 'svg', margin: 4 });
await writeFile(resolve(folder, '手机分享卡.html'), `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>菏泽乡运通 · 寄件服务</title><style>
*{box-sizing:border-box}body{margin:0;background:#f3f6fa;color:#172238;font-family:system-ui,"Microsoft YaHei",sans-serif;min-height:100vh;display:grid;place-items:center;padding:24px}
main{width:min(100%,480px);text-align:center;background:white;border-radius:28px;padding:36px 24px;box-shadow:0 12px 44px #1722380d}
.tag{display:inline-block;color:#116d52;background:#e8f7ef;border-radius:20px;padding:6px 14px;font-size:13px}h1{font-size:30px;margin:18px 0 10px}p{color:#687386;line-height:1.8}svg{width:100%;max-width:330px;display:block;margin:10px auto}
a{display:block;background:#176a52;color:white;border-radius:12px;padding:14px;text-decoration:none;font-weight:600}small{display:block;color:#8b929d;margin-top:18px;line-height:1.7}.url{word-break:break-all;font-size:12px;margin-top:18px}</style>
<main><span class="tag">菏泽市乡村物流</span><h1>菏泽乡运通</h1><p>找寄件点 · 看运输线路 · 查物流进度</p>${qr}<a href="${url.href}">打开菏泽乡运通</a><div class="url">${url.href}</div><small>手机扫码进入寄件服务</small></main></html>`, 'utf8');
await writeFile(resolve(folder, '分享链接.txt'), `${url.href}\n`, 'utf8');
console.log(resolve(folder, '手机分享二维码.png'));
