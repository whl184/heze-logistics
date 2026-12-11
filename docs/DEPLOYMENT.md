# 正式部署与运营

## 源码部署包

`python scripts/package-release.py` 将应用源码、依赖锁文件、配置示例、Dockerfile 和可导入的公开网点目录打包至 `artifacts/heze-logistics-source.zip`。将 ZIP 解压后，可按本指南安装依赖、构建 H5 和小程序以及启动后端。首次启动正式服务使用独立数据库，微信凭据和合法域名由运营方配置。目录清洗底稿、历史验收截图和公网分享记录保存在研发工作区。

## 运行方式与当前边界

本工程的后端同时提供 `/api` 和构建后的 `dist/build/h5` 静态资源，适合部署在同一个 HTTPS 域名下。SQLite 适合单实例运行，数据保存在 `DB_PATH` 指定的文件中。不要让多个容器共用同一个 SQLite 文件来实现水平扩容。

工程面向自营乡村物流：历史通讯录提供咨询资料，实际营业站点、车辆线路、目的地、经停点和班次由运营方维护。uni-app / Vue 3用户端采用大字、大按钮的简版，地点选择器包含菏泽市167个乡镇街道；寄件表单自动带入站点地址，使用标准寄递、运费到付。管理员派单，运输员登记实际履约节点并确认签收到付收款。

已确认品牌为“菏泽乡运通”，服务区域为山东省菏泽市内。已整理2024年公开历史通讯录257条合并记录，其中241条单个完整号码且无来源分歧的记录已导入当前分享库，16条多号码或来源分歧记录隔离待核。114项审核记录包括92项经营目的地核对、6项残缺号码及16项多号码核对。所有号码均未逐号电话验证，来源日期与备注随通讯录保留。

历史通讯录使用 `directoryOnly: true`，提供地址、电话和经营方向，客户可按意向网点提交寄件申请。本机分享服务使用已有的 5 个自营站和 2 条按预约排班的线路。运营人员在每份方案中确认实际交件和取件地点、日期，按实际业务维护车辆、经停顺序和班次。

系统记录运营方维护的服务网络、工作人员提交的履约信息和运输员主动共享的车辆位置。正式环境在线支付接口会返回未配置。真实退款、第三方下单或电子面单、自动短信和自动运费结算尚待接入。

## 环境配置

使用 `.env.example` 创建服务器上的 `.env`，设置以下字段。环境文件不能提交到源码仓库。客户端编译变量只允许放可公开的 API 地址，所有密钥保留在服务端。

| 字段 | 正式环境设置 |
| --- | --- |
| `NODE_ENV` | `production` |
| `DEMO_MODE` | 必须为 `false`；生产环境禁止启用演示模式 |
| `HOST` | 容器内使用 `0.0.0.0`；宿主机反向代理部署可使用 `127.0.0.1` |
| `PORT` | 例如 `3001` |
| `DB_PATH` | 全新正式数据库的绝对路径，例如 `/app/data/logistics.sqlite` |
| `ADMIN_USERNAME` | 首次初始化正式管理员的用户名 |
| `ADMIN_PASSWORD` | 首次初始化正式管理员的密码，至少 12 位，使用自己的强密码 |
| `CORS_ORIGINS` | 允许的 H5 HTTPS 来源，多个用英文逗号分隔，不带路径与末尾 `/` |
| `WECHAT_APP_ID` | 与微信小程序客户端一致的 AppID |
| `WECHAT_APP_SECRET` | 同一小程序的服务端 AppSecret |
| `WECHAT_SUBSCRIBE_TEMPLATE_ID` | 微信公众平台批准的到站取件通知模板 ID，未配置时使用站内提醒 |
| `WECHAT_SUBSCRIBE_FIELDS_JSON` | 按实际模板字段配置通知内容映射，具体结构需与后端通知模块一致，不能拿其他模板的字段直接套用 |
| `WECHAT_MINIPROGRAM_STATE` | 订阅消息跳转环境，正式发布为 `formal`；开发/体验联调按微信规则使用 `developer` / `trial` |
| `SUPPORT_PHONE` | 企业真实客服电话，不能沿用演示号码 |
| `OPERATOR_NAME` | 在隐私政策中展示的运营主体全称 |
| `TRUST_PROXY` | 仅在服务前确有一层可信反向代理时设为 `1`，并通过网络策略阻止用户绕过代理直连 |
| `VITE_API_BASE_URL` | 小程序构建时设置完整 HTTPS API，例如 `https://logistics.example.com/api`；它是编译配置，修改后必须重新构建 |

必须用全新的正式数据库和持久化目录，不能把本地演示库复制到正式环境。更改 `ADMIN_PASSWORD` 环境变量不会自动重置已存在管理员的数据库密码；该配置用于首次创建。请在首次部署时保存正式账号凭据。

`WECHAT_APP_ID` 和 `WECHAT_APP_SECRET` 配置在后端。正式 H5 的客户用个人账号和密码注册、登录，寄件人可按运单关联收件人的个人账号。小程序可使用微信登录和授权手机号。运营、运输和站点人员各用自己的工作账号。

本机开发运行 `npm run dev`，打开 `http://127.0.0.1:5173`。开发接口监听 `127.0.0.1:3001`，首次启动初始化独立正式库 `.local-share/private/development/logistics.sqlite`。同目录的 `accounts.json` 保存该开发库的工作账号。外网分享使用另一份独立数据库和账号，见 [分享说明](SHARING.md)。

## 不使用 Docker 的部署

在 Node.js 24 环境中：

```powershell
npm ci
npm run check
npm start
```

启动前应完成 `.env` 中的正式配置并确保数据库目录可写。首次启动后用后台导入所需通讯录，再录入运营站点、承运线路和工作账号。线路可设置固定班次，也可由运营收到寄件需求后按次给出交件日期。测试使用各自的临时数据库。使用进程管理器或系统服务保持运行，并配置进程异常重启和日志轮转。

构建后的 H5 由后端同源提供，例如 `http://127.0.0.1:3001`。使用 Nginx、Caddy 或云负载均衡在外层提供 HTTPS，将同一站点的请求转发到后端。反向代理必须转发正确的请求 Host 和客户端来源；只有配置了真实可信代理时再启用 `TRUST_PROXY=1`。

## Docker 部署

根目录提供多阶段 `Dockerfile`。构建阶段生成 H5，运行阶段仅保留后端实际使用的依赖和静态文件，不安装整套 uni-app 编译工具；后端直接依赖版本从项目锁文件提取，以 `node` 用户运行。镜像默认 `DEMO_MODE=false`，不会包含本地 `.env`、数据库和演示操作记录。

```powershell
docker build -t heze-logistics:1.0 .
docker volume create heze-logistics-data
docker run -d --name heze-logistics --restart unless-stopped --env-file .env.production -e HOST=0.0.0.0 -e PORT=3001 -e DB_PATH=/app/data/logistics.sqlite -p 127.0.0.1:3001:3001 -v heze-logistics-data:/app/data heze-logistics:1.0
```

`.env.production` 需要预先创建，至少配置正式模式、管理员用户名和至少 12 位密码，并填写微信登录和真实运营参数。它不会自动从开发 `.env` 转换。首次运行使用全新的 Docker volume，后续版本更新复用同一正式 volume。Linux 宿主机如使用绑定目录，需确保容器 `node` 用户（通常 UID 1000）有该目录读写权限。

查看运行状态：

```powershell
docker logs heze-logistics
docker inspect --format='{{json .State.Health}}' heze-logistics
```

通过本机反向代理将 `https://你的域名` 转发到 `127.0.0.1:3001`。上述命令不申请证书、不修改 DNS，也不会自动开放外部端口或发布微信小程序。

镜像默认 H5 使用同源 `/api`。若确实需要独立 API 域名，可以在构建时使用 `--build-arg VITE_API_BASE_URL=https://你的API域名/api`，同时正确配置 CORS。镜像不包含微信小程序产物，小程序在源码目录单独构建并上传。

## 微信小程序发布

本项目沿用原「压了么」账号，计划以「菏泽乡运通」发布。登录有上传权限的微信公众平台账号，核对名称审核、运营主体、备案和服务类目。

1. 确认微信公众平台的小程序主体、服务类目、运营资质和备案满足实际业务要求，准备真实客服电话、隐私政策、用户协议及服务条款。
2. 将后端部署到正式数据库和稳定的 HTTPS 地址。服务端设置小程序的 `WECHAT_APP_ID`、`WECHAT_APP_SECRET`、`OPERATOR_NAME`、`SUPPORT_PHONE`，并按实际模板配置订阅消息。按实际运营范围录入站点与线路。
3. 在微信公众平台登记该 HTTPS 域名为 `request` 合法域名，并填写用户隐私保护指引。
4. 在项目根目录设置 API 地址并执行构建。构建默认读取 `src/manifest.json` 中的 AppID，也可通过 `WECHAT_APP_ID` 指定。AppSecret 仅配置在后端。

```powershell
$env:VITE_API_BASE_URL = 'https://你的域名/api'
npm run build:wechat-release
```

5. 在微信开发者工具中导入 `dist/build/wechat-release`。构建会写入所选 AppID 并开启域名校验。
6. 使用真实微信账号验证登录、个人资料、地址、报价、到付下单、后台派单、运输员推进节点、用户查件和工单反馈；随后上传体验版，完成真机验收，再提交审核和发布。

小程序手机号授权用于验证收件身份，微信订阅授权用于发送到站取件提醒。按实际开通能力配置平台隐私信息。隐私声明需说明收寄件姓名、电话、地址、订单、客服及定位信息的处理目的与保存方式。

## 运营车辆定位

1. 在「运营工作台 → 服务网点」录入站点的 GCJ-02 经纬度。在「运输线路」填写车辆号牌并选择对应的车辆定位账号。填写整条实际行驶线路时，按行驶顺序在「地图线路坐标」逐行填写 `纬度,经度`。留空时，页面以虚线连接已录入坐标的沿途站点。
2. 在微信公众平台开通 `getLocation` 接口，并在用户隐私保护指引说明运输员定位的用途和向线路访客展示的范围。升级后端并上传小程序体验版，用两台手机分别验证开启共享、移动、停止共享和退出前台。
3. 运输员在工作台选择车辆，点击「开启共享」并授权定位。工作台在前台时约每 15 秒上报一次，地图页会自动刷新。停止共享时清除最后的位置，连续一分钟没有新数据时地图会隐藏车辆标记。

微信小程序使用微信原生地图。H5 定位需要 HTTPS 或本机回环地址，底图默认使用 OpenStreetMap。单独构建 H5 时，可通过 `VITE_VEHICLE_MAP_TILES` 配置符合 Leaflet XYZ 格式的 HTTPS 瓦片地址，通过 `VITE_VEHICLE_MAP_ATTRIBUTION` 填写对应的来源署名。

## 正式自营到付运营流程

先确认自己实际覆盖的城市、服务范围和时效，再在后台设置与运营一致的运价。系统当前的计价按同省/跨省、标准/极速产品区分，计费重量取实际重量和体积重量的较大者后向上取整到 kg；体积重除数为 6000，保价费按现有规则计算。这些是本系统的规则，不是顺丰或其他承运公司的官方报价。

1. 在后台「村镇网点」录入自营寄件站和提货站。在「运输线路」按行驶顺序关联站点，填写班次、车辆和联系人。通过「运输员和站点人员」创建运输员及站点账号，并给站点人员指定所属站点。
2. 用户选择班次、寄件站和提货站，填报重量并确认预估运费。寄件站录入实称重量，系统按该单保存的运价重算。运输员可以在收件前或收件后指派，发运前须完成指派。
3. 寄件站办理交给运输员的手续，提货站登记到站。到站事件会产生站内通知，已经同意订阅且平台配置有效的微信用户可收到到站提醒。提货站按取件码核验，也可当面登记领件人姓名、收件手机号尾号与人工核验依据。
4. 签收前核对金额和线下收款方式，可登记收据号或交易号。「到付对账」按北京时间汇总当日已收款，H5 支持下载当前页 CSV。将记录与实际收款账户或现金交班表核对。
5. 发生拒收、破损、疑似遗失、超期未取或改站请求时，在运单详情或工作台登记异常，配送会暂停。运营人员核实后可恢复配送、更换可送达的提货站、安排退回或登记遗失结案。退回包裹交到原寄件站后确认交接。赔付通过售后工单和企业实际付款流程处理。

收件人使用微信验证手机号后，可以查看与其验证号码匹配的收件和状态。自填资料手机号不作为权限证明。请用独立的真实微信账号分别测试寄件和收件，不应让后台直接填写一个手机号就授予访问他人完整订单的权限。

站内消息作为基础通知记录保存；微信订阅消息需要实际可用的模板和服务端配置，也需要用户在微信中主动授权。授权不是永久推送许可，发送受微信平台次数、模板字段和场景规则限制。不能在用户未授权、拒绝授权或服务商发送失败时声称微信通知一定已送达；这类情况下用户仍可在站内查看。

当前微信提醒发给已验证收件手机号且主动授权的收件人。`requestSubscribeMessage` 同意后，客户端向 `/api/subscriptions` 保存一次授权。服务端仅在匹配运单进入「到站待取」时消费授权，并写入发送队列。运营可在后台「微信提醒」查看状态、尝试次数和错误码。网络异常或微信服务繁忙最多自动尝试三次，包裹仍待取时可在后台再尝试一次。平台明确拒绝会记录失败。

`WECHAT_SUBSCRIBE_FIELDS_JSON` 的键是实际微信模板字段名，值只能是 `waybillNo`、`statusLabel`、`stationName`、`routeName`、`updatedAt`、`recipientName`。例如模板确实具有下面字段时才可以使用：

```dotenv
WECHAT_SUBSCRIBE_FIELDS_JSON={"character_string1":"waybillNo","thing2":"statusLabel","time3":"updatedAt"}
```

应按照自己获准使用的模板逐项匹配字段及内容类型，并在真机中确认消息显示和跳转正常。未配置模板、字段映射无效或用户未授权时，站内消息仍保存。小程序手机号授权也需在微信平台开通相应能力，联调时核查主体资质、接口权限、配额/费用及后台 IP 白名单；本地模拟接口测试不代表真实服务已经开通。

小程序中的寄件请求不会自动向顺丰、中通等第三方派单。若采用第三方承运，需要额外采购服务商接口授权并实施下单、电子面单、状态回调及异常处理后才能提供对应服务。若需要在线支付，需要接入微信支付商户、API v3 证书/密钥、预支付、验签回调、订单对账和退款，完成资金链路验收后再开放。

## 管理 API 与初始化运营数据

接口返回成功结构为 `{ "data": ... }`，错误结构为 `{ "error": { "message": "...", "code": "..." } }`。登录、报价、公开网点、已启用广告及手机尾号查件可免登录访问；完整订单及其他业务接口需要 Bearer token，管理员接口需管理员角色。

| 方法与路径 | 用途 |
| --- | --- |
| `POST /api/auth/login` | 使用正式运营账号登录，返回 token 和角色 |
| `GET /api/admin/couriers` | 列出运输员 |
| `POST /api/admin/couriers` | 创建运输员，字段 `username`、`password`、`name`、`phone`，密码至少 12 位 |
| `GET /api/admin/stations` | 读取运营网点 |
| `PUT /api/admin/stations` | 使用版本号与完整列表保存网点，数量上限 2000 个 |
| `GET /api/tracking?phoneLast4=9000` | 只凭收寄手机号后四位查件，返回最多50条最新脱敏结果；无需输入单号 |
| `GET /api/banners` | 公开读取启用的首页广告，按排列顺序返回 |
| `GET /api/admin/banners`、`PUT /api/admin/banners` | 读取或整体保存最多10张首页广告及启停、排序 |
| `POST /api/admin/banner-images` | 管理员上传PNG/JPEG/WebP图片，单张最多2MB；返回本服务图片地址 |
| `GET /api/routes` | 公开查询启用线路，可传 `origin`、`destination`、`q` |
| `GET /api/admin/routes`、`PUT /api/admin/routes` | 读取或整体保存线路、经停点、班次、司机及电话 |
| `GET /api/admin/pricing`、`PUT /api/admin/pricing` | 读取或保存六项基础运价，单位为分 |
| `GET /api/admin/audit` | 查看最近 200 条操作审计 |
| `POST /api/admin/orders/:id/assign` | 传 `courierId` 为待取件订单派单 |
| `POST /api/orders/:id/events` | 登记下一物流节点；到付签收需 `codCollected: true` |
| `PATCH /api/admin/tickets/:id` | 回复工单，字段 `status` 和 `reply` |
| `POST /api/auth/wechat-phone` | 当前微信用户提交手机号授权 `code`，由服务器验证绑定 |
| `GET /api/orders?direction=received` | 读取验证手机号匹配的收件；`sent` 为自己寄件，`all` 合并两类 |
| `GET /api/notifications`、`PATCH /api/notifications/:id/read` | 收件人的站内提醒及已读状态 |
| `POST /api/subscriptions` | 提交 `templateId` 及可选 `orderId`，记录一次收件更新授权 |
| `GET /api/admin/notification-outbox` | 查看最近 200 条微信发送记录，不返回 openid/访问密钥 |
| `POST /api/admin/notification-outbox/:id/retry` | 对仍可发送的暂时故障记录补试一次并记入审计 |

下面是 PowerShell 初始化例子，密码通过交互输入，不写进命令文本。先将域名替换为自己部署的地址：

```powershell
$apiBase = 'https://你的域名/api'
$adminCredential = Get-Credential -Message '输入正式管理员账号和密码'
$loginBody = @{ username = $adminCredential.UserName; password = $adminCredential.GetNetworkCredential().Password } | ConvertTo-Json
$loginResult = Invoke-RestMethod -Method Post -Uri "$apiBase/auth/login" -ContentType 'application/json' -Body $loginBody
$authHeaders = @{ Authorization = "Bearer $($loginResult.data.token)" }
$courierCredential = Get-Credential -Message '设置新运输员账号和至少12位密码'
$courierBody = @{ username = $courierCredential.UserName; password = $courierCredential.GetNetworkCredential().Password; name = '实际运输员姓名'; phone = '实际手机号' } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "$apiBase/admin/couriers" -Headers $authHeaders -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($courierBody))
```

运输员用户名为 3–40 位英文字母、数字、下划线或连字符；姓名和手机号应填写真实工作资料。创建后可在运输员工作台登录，管理员派单列表会读取该账号。

后台先读取 `GET /api/admin/stations?format=versioned`，取出 `data.revision` 与 `data.items`，编辑后提交 `PUT /api/admin/stations`，请求体为 `{ "revision": "...", "items": [...] }`。线路和广告使用相同方式。普通 GET 仍返回数组。旧客户端直接 PUT 数组会收到 HTTP 428，两个管理员基于同一版本保存时，后提交的请求会收到 HTTP 409。请保留本地编辑，重新加载后合并。

网点和线路请求体上限分别为 16 MB 与 8 MB。Nginx 等外部代理采用更小的默认上限时，将对应管理路径的限制与应用保持一致。

后台“村镇网点”支持批量追加历史通讯录、按站名/街道/电话/经营目的地搜索，以及分批显示编辑项；最终仍保存完整列表。通讯录可额外保留 `phones`、`destinations`、`sourceUrl`、`sourceDate`、`sourceNote` 和 `directoryOnly`。其中 `phones` 支持中国大陆手机号或带0530区号的座机；残缺号码应留在待核资料中。导入与广告维护方法见 [DIRECTORY_AND_ADS.md](DIRECTORY_AND_ADS.md)。

```json
[
  {
    "id": "your-station-id",
    "name": "实际服务站名称",
    "province": "实际省份",
    "city": "实际城市",
    "district": "实际区县",
    "address": "实际营业地址",
    "contactName": "实际联系人",
    "phone": "实际服务电话",
    "hours": "08:00–20:00",
    "services": ["寄件", "自提"]
  }
]
```

线路包含 `id`、`name`、`origin`、`destination`、`departureTime`、`schedule`、`driverName`、`driverPhone`、`vehicleNo`、`priceNote`、`active` 和按行驶顺序排列的 `stops`。每个经停点包含 `name`、`address`、`contactName`、`phone`、`arrivalTime`，关联已创建站点时另填 `stationId`。启用线路至少要按顺序关联两个不同的在线网点，同一网点只关联一次。正式启用线路须提供完整班次、各站时间和真实联系人。

用 `serviceWeekdays` 配置每周发车日，数字 1 至 7 对应周一至周日，旧线路默认为每天发车。`closedDates` 指定临时停班日期，`cutoffTime` 指定北京时间当天交件截止，省略时使用当地发车时间。页面提供未来 30 天内最近可交件日期，村民可以选择其他合规日期，确认的日期写入运单。

下单时必须提交 `routeId` 与寄件 `stationId`，可传 `destinationStationId` 指定提货站；未传时使用线路末站。提货站必须处于该线路寄件站之后，后端会验证并保存路线、寄件站及提货站快照，防止后续改班次覆盖历史订单。收件人到指定提货站领取包裹，“到站待取”表示货物到站，不代表已交到收件人手中。

当前站点页支持关键词和167个乡镇街道的地点选择。正式版查件先登录，再按寄件人或收件人手机号后四位筛选自己寄出的包裹和收件手机号已验证的包裹。匹配多个包裹时从列表选择。演示版的示例包裹支持免登录查件。

## 数据备份与升级

`DB_PATH` 所在目录必须持久化，上传的广告图片保存在该目录的 `uploads/ads/`，需要一并保留和备份。SQLite 使用 WAL，数据库运行期间不能只随意复制主 `.sqlite` 文件而遗漏尚未写回的 WAL。简单可靠的方式是在维护窗口停止应用后完整备份数据目录，再启动；更高级的在线备份应使用 SQLite 官方备份能力。

升级前保存当前镜像/源码版本和完整数据库备份，先在测试环境验证后再更新正式实例。当前工程在启动时自动创建所需表结构，不提供任意历史版本之间的迁移承诺；后续调整数据库结构时应编写迁移脚本并测试恢复流程。

发布验收至少检查：正式模式未显示演示入口、健康接口正确、微信真机登录及手机号验证成功、实际运价/站点/线路/班次/电话一致、到站交件与到付闭环完成、收发双方可查看自己的运单、未验证手机号不能读取收件、微信订阅授权/实际发送/跳转均可用、运输员仅访问分配任务、重启后数据保留、备份可恢复。

微信发布检查清单

- 确认平台 AppID、服务端 AppID 和构建产物 AppID 一致，使用已备案并登记为合法域名的 HTTPS 地址，开启域名校验。
- 使用已获批的到站取件模板，逐项核对真实字段和收件站名。体验版使用 `trial`，发布版使用 `formal`。
- 用独立的寄件与收件微信账号操作同一运单。授权一次后，依次登记交件、发运和到站。确认微信只在到站时发一条，站内能看到各节点。
- 打开微信提醒跳转详情。会话过期时验证重新登录后能返回同一运单。拒绝授权、模板拒绝发送时核对站内提醒和运营发送记录。
- 完成真机验收、运营人员核对网点班次和客服联系信息后，再提交平台审核。
