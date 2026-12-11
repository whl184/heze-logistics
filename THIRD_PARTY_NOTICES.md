# 第三方软件与来源声明

本工程使用开源框架和 npm 软件包构建。物流业务代码为本项目实现，没有复制下列调研候选中的物流业务源码：`gengwenhao/logistics-miniapp`、`pipipiwudi/logistics-miniprogram`、`jumbokun/MBBtranspot`、`itxinfei/xinfei-tms`。这些仓库仅用于调研公开功能及许可证，未将其图片、品牌或内置凭证用于本项目。

## uni-app

- 项目：https://github.com/dcloudio/uni-app
- 作者/版权归属：DCloud / 数字天堂（北京）网络技术有限公司及其贡献者，以各软件包附带声明为准。
- 开源源码许可：**Apache License, Version 2.0**。
- 原始许可证：https://github.com/dcloudio/uni-app/blob/master/LICENSE
- 官方使用许可：https://dcloud.io/license/uni-app.html
- 官方 Vue 3/Vite 工程参考：https://github.com/dcloudio/uni-preset-vue/tree/vite

本工程实际依赖的 `@dcloudio/uni-app`、`@dcloudio/uni-components`、`@dcloudio/uni-h5` 和 `@dcloudio/uni-mp-weixin` 的已安装 `package.json` 均声明 Apache-2.0。不要将 uni-app 的框架许可证改写成 MIT。Apache 2.0 许可文本随 npm 软件包分发，并在本项目 `licenses/uni-app-APACHE-2.0.txt` 中保留一份。

官方说明：使用 uni-app 编写的应用代码及输出物的知识产权归开发者；框架本身、Runtime、SDK 和第三方插件仍保留各自权利。当前项目面向 H5 与微信小程序，未使用未知授权的付费 DCloud 插件或商业物流系统。

## 主要直接依赖

以下许可依据本次安装的软件包 `package.json` 核查，具体锁定版本见 `package-lock.json`，完整文本以对应包附带的 LICENSE/NOTICE 为准。

| 软件包 | 许可 | 上游 |
| --- | --- | --- |
| `@dcloudio/uni-app`、`uni-components`、`uni-h5`、`uni-mp-weixin` 及构建工具 | Apache-2.0 | https://github.com/dcloudio/uni-app |
| `vue`、`@vue/runtime-core` | MIT | https://github.com/vuejs/core |
| `express` | MIT | https://github.com/expressjs/express |
| `cors` | MIT | https://github.com/expressjs/cors |
| `dotenv` | BSD-2-Clause | https://github.com/motdotla/dotenv |
| `express-rate-limit` | MIT | https://github.com/express-rate-limit/express-rate-limit |
| `helmet` | MIT | https://github.com/helmetjs/helmet |
| `zod` | MIT | https://github.com/colinhacks/zod |
| `vite` | MIT | https://github.com/vitejs/vite |
| `concurrently` | MIT | https://github.com/open-cli-tools/concurrently |
| `qrcode`（手机分享二维码生成工具） | MIT | https://github.com/soldair/node-qrcode |
| `leaflet`（H5 地图） | BSD-2-Clause | https://github.com/Leaflet/Leaflet |
| `coordtransform`（坐标转换） | MIT | https://github.com/wandergis/coordtransform |

H5 默认底图使用 OpenStreetMap 数据，地图内显示来源署名。https://www.openstreetmap.org/copyright

Node.js 和其内置 SQLite 相关软件使用各自上游许可证，参见 https://github.com/nodejs/node/blob/main/LICENSE 。Docker 基础镜像所含系统软件也适用各自许可。

Windows 临时手机分享脚本按需从 Cloudflare 官方 Releases 下载 `cloudflared`（https://github.com/cloudflare/cloudflared，Apache-2.0）；工具存于忽略提交的 `.local-share/`，不随本工程源码或应用构建产物分发。其隧道服务遵循 Cloudflare 服务条款。

发布源码、镜像或前端构建产物时，应保留实际分发依赖要求的版权、许可和 NOTICE 文本；本文件是来源索引，不替代这些完整条款。已复制到 `licenses/` 的文本来自实际安装的上游依赖，未将本项目业务代码声明为这些上游项目所有。
