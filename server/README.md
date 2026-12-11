# 菏泽乡运通 API

Node.js 24 + Express 5 + 内置 SQLite。数据库默认 `data/logistics.sqlite`，金额全部为整数分，响应为 `{data: ...}`，失败为 `{error:{message,code}}`。

复制项目根 `.env.example` 为 `.env`，开发设置 `DEMO_MODE=true` 后运行 `npm run dev:server`。测试运行 `npm test`。API 位于 `/api`，H5 构建文件存在时同服务提供网页。

## 账号与正式模式

体验模式允许 `/api/auth/demo` 选择 customer / courier / admin。示例账号 customer / DemoCustomer123!、courier / DemoCourier123!、admin / DemoAdmin123!，仅用于本地体验。正式环境 `NODE_ENV=production` 会拒绝启用体验模式。体验与正式环境必须使用独立的 `DB_PATH` 文件，服务器会拒绝在正式模式打开含示例账号的数据，也会拒绝向正式数据库注入示例账号。正式数据库第一次启动必须设置 `ADMIN_USERNAME`、至少12位的 `ADMIN_PASSWORD`；已有管理员不会因改环境变量而重置密码。正式客户通过微信小程序 `uni.login` 得到 code，提交 `/api/auth/wechat`，配置 `WECHAT_APP_ID` / `WECHAT_APP_SECRET` 后服务器验证真实 openid。微信密钥仅在服务器保存。

正式模式使用到站交件、运费到付。后台管理员创建真实承运司机账号，配置乡村寄件点、物流线路、经停点和计价规则，然后分配和推进运单。在线支付、自动对接第三方承运商尚未接入，服务器会明确返回 503，不能伪装支付成功或生成第三方快递单号。系统生成 TA 前缀内部运单号，物流轨迹由自营工作人员更新。示例网点、线路、车辆、联系人只在体验模式出现。

体验收件人可调用 `POST /auth/demo {role:"customer",persona:"recipient"}`，账号 `recipient / DemoRecipient123!`，已验证示例手机号 `13900139000`。默认寄件人手机号 `13800138000`。演示提供“曹县→定陶→牡丹城区”和“郓城→鄄城→牡丹城区”两条菏泽市内示例线路、五个区县示例点位。地址均明确标为“示例点位，非真实营业地址”，真实站点地址、联系人、电话、坐标、班次与车牌尚未提供，因此保持待配置，不编造营业资料。正式运行线路保存时必须填写完整司机、车牌及站点联系人电话。

## 乡村线路与站点交件

`GET /routes?origin=&destination=&q=` 查询运行中的线路。origin 和 destination 按沿途站点名称、地址、省市区及线路起终点做模糊检索，目的地支持中途到货站；只有至少一组起点位于目的地之前才返回线路，因此逆向查询会排除。q 对整条线路做关键词搜索。`GET/PUT /admin/routes` 由管理员整体读取和事务保存线路数组，字段为：

```json
{
  "id":"route-village-city", "name":"乡村至城市专线", "origin":"起点村镇", "destination":"目的地城市",
  "stops":[
    {"stationId":"station-village","name":"村寄件点","address":"完整地址","contactName":"负责人","phone":"13800138000","arrivalTime":"08:00"},
    {"stationId":"station-city","name":"城市到货站","address":"完整地址","contactName":"负责人","phone":"13900139000","arrivalTime":"11:00"}
  ],
  "departureTime":"08:00", "schedule":"每天一班", "driverName":"司机姓名", "driverPhone":"13700137000",
  "vehicleNo":"车牌", "priceNote":"运费说明", "active":true
}
```

每条线路有 2 至 40 个经停点。启用线路至少按顺序关联两个不同的在线网点。调整网点属性或删除网点前，先解除线路及有效站点账号的关联。线路可用 `serviceWeekdays` 数组配置每周发车日，用 `closedDates` 配置临时停班日期，以 `cutoffTime` 配置当天北京时间交件截止，省略时以发车时间作为截止。公开接口通过 `bookingAvailability.dates` 返回未来 30 天内可预约的日期，`nextDate` 为默认日期。`POST /orders` 可传 `bookingDate` 指定可预约日期，缺省时按最近班次登记，确认日期随线路快照保存。

网点、线路和广告管理接口通过 `GET /admin/{stations|routes|banners}?format=versioned` 返回 `{items,revision}`。使用同一结构 PUT，保存成功返回新版本。旧数组写入返回 HTTP 428，列表变化后使用旧版本号写入返回 HTTP 409。

下单必须提交 `routeId`、`stationId`，`pickupMethod` 固定 `station_dropoff`。`destinationStationId` 指定收货/提货站，兼容旧请求时默认为线路中最后一个关联的实际站点。服务器验证线路在运行、站点存在且属于该线路，收货站必须沿线路顺序位于寄件站之后，因此可以在中途站卸货，禁止同站、逆向站或无关站点。订单保存 `routeSnapshot`、`stationSnapshot` 和 `destinationStationSnapshot`，后续线路停运、资料修改不会改写已产生运单的承诺。旧运单有完整线路快照时自动补充默认目的站快照。保价声明和体积数据以 `insuredValue` / `volume` 持久保存。发车时间均以当地北京时间描述，实际运营班次由管理员维护，不代表实时车辆 GPS 定位。

## 运单规则

`POST /quotes` 与 `POST /orders` 服务端重新计算金额；体积单位厘米，体积重为 长×宽×高 / 6000，计费重为实重/体积重较大者向上取整。普通快递省内首重12元续重4元，跨省18元续重8元；极速首重22元续重10元。保价费为声明价值0.3%，最少1元。优惠券在创建订单时锁定，取消时释放。

在线体验订单：待付款 → 体验付款 → 待交件 → 站点已收件 → 运输中 → 到站待取 → 已签收。到付订单从待交件开始，签收请求必须带 `codCollected:true`，表示工作人员已收取真实到付运费；演示时只记录状态。只允许待付款/待交件取消，体验已支付订单会记录体验退款。所有订单地址为不可变快照。数据库状态名保持 `pending_pickup` / `picked_up` / `delivering` 兼容，界面含义已经改为站点交件、站点收件、到站待取。

创建订单必须传至少8字符的 `idempotencyKey`，相同用户、相同键、相同有效请求重复调用会返回同一订单，键对应不同内容则409。更新计价规则只影响新订单。

## 收件身份与站内提醒

用户资料包含 `phoneVerified`。正式环境 `PATCH /me` 可以修改姓名，不能手工改变收件绑定号码。必须在微信小程序通过 `getPhoneNumber` 授权取得一次性 code，提交 `POST /auth/wechat-phone {code}`；服务器持有 access_token 调用微信 `getuserphonenumber`，仅接受成功响应、中国大陆号段和86国家码，并校验返回的 appid（若有）。微信 token 仅服务端缓存，不向前端返回。

`GET /orders?direction=sent|received|all` 默认 sent。received 只返回已验证手机号与收件号码匹配的订单；未验证返回403。收件人可以读取完整运单并提交关联工单，但不能替寄件人付款或取消。所有订单返回原寄件账号 `userId` 供界面显示操作权限，服务器仍独立校验权限。

新建运单与物流状态变化会按收件号码生成站内提醒，即使收件人当时尚未注册。到站待取提醒包含实际提货站名称、地址、联系人、电话和营业时间。号码验证后调用 `GET /notifications` 即可查询，`PATCH /notifications/:id/read` 标记已读。只能读取和标记自己已验证收件号码的提醒。公开查件可展示经营站点快照，仍不公开收件人私人详细地址。微信配置缺失不会影响站内提醒。

## 微信一次性到站提醒

使用微信公众平台获准的到站取件模板，并设置实际的微信 AppID、AppSecret 和模板字段：

```dotenv
WECHAT_SUBSCRIBE_TEMPLATE_ID=实际模板ID
WECHAT_SUBSCRIBE_FIELDS_JSON={"character_string1":"waybillNo","thing2":"statusLabel","thing3":"stationName","time4":"updatedAt"}
WECHAT_MINIPROGRAM_STATE=formal
```

示例 JSON 的字段名只演示映射写法，必须改为微信公众平台对应模板真实字段；支持的数据源是 `waybillNo`、`statusLabel`、`stationName`、`routeName`、`updatedAt`、`recipientName`。模板类型、数据含义和字段长度必须匹配微信批准内容。`WECHAT_MINIPROGRAM_STATE` 可使用 formal / trial / developer，与当前联调版本对应。

`GET /config` 返回 `subscriptionEnabled` 和 `subscriptionTemplateId`。AppID、密钥、模板ID或有效字段映射任一缺失时，enabled 为 false，订阅接口明确503。前端应在用户点击后调用 `wx.requestSubscribeMessage`，仅在返回 accept 后调用 `POST /subscriptions {templateId,orderId?}`。当前账号必须具有真实微信 openid 和已验证手机号，指定 orderId 时必须是该运单收件人。

每次 accept 登记一次授权。「收件提醒」页的授权用于下一个待取件包裹，运单详情的授权仅对应当前运单。运单进入「到站待取」时，在同一数据库事务中消费一份授权并写入发送队列，优先使用该运单的专用授权。微信平台校验真实授权。发送前重新核对收件手机号、验证状态、openid 和运单当前状态。消息打开运单详情，登录已过期时可登录、验证收件手机号后返回该运单。

微信明确返回数字 `errcode:0` 时记为 sent。模板不匹配、用户拒收等平台错误记为 failed 并保存错误码。响应缺少确认码记为 UNKNOWN_RESPONSE。网络异常或平台繁忙最多自动尝试三次，重试前重新检查包裹是否仍待取。对于到站后仍待取且因暂时故障耗尽次数的记录，管理员可在「微信提醒」再尝试一次。异常退出留下的 sending 任务超过两分钟后在剩余次数内重新入队。网络超时或重启时微信可能已接收请求，存在重复送达的可能。失败时保留站内提醒。

当前没有真实微信账号、模板和手机授权条件，自动化测试使用注入的微信 API 响应验证缓存、手机号校验、授权消费、真实消息结构以及失败落库；上线前仍须在实际微信真机对手机号授权和订阅送达进行联调。

## 运营补充接口

- `POST /admin/couriers`：`{username,password,name,phone}`，密码至少12位。
- `GET /admin/stations`、`PUT /admin/stations`：网点数组，元素为 `{id,name,province,city,district,address,phone,hours,services:[]}`。
- `PATCH /me`：`{name,phone}`，更新个人联系资料。
- `GET /admin/audit`：最近200条审计记录。
- `GET /admin/notification-outbox`：最近200条微信订阅发送状态。
- `POST /admin/notification-outbox/:id/retry`：补试因暂时故障耗尽自动发送次数、且当前仍可重发的到站提醒，记入审计。

会话随机生成并仅在数据库存 SHA-256 摘要，有效期7天；密码以 scrypt 加盐哈希保存。客户只能修改自己的地址/寄件订单，已验证的收件人拥有收件只读权限，承运司机仅能访问指派给自己的订单，跨用户订单统一404。公开运单查询同时要求寄件人或收件人手机号后4位并脱敏联系方式与详细地址，自由填写的事件描述不会在公开查询中泄露。API 对请求大小、登录、手机号授权、订阅登记、公开查询及总体请求做限流，CORS 来源可用 `CORS_ORIGINS` 逗号分隔配置。反向代理只有设置 `TRUST_PROXY=1` 后才信任一层代理，请确保公网无法绕过代理直接访问 API 端口。

数据备份应停止服务后复制 SQLite 文件，或使用 SQLite online backup 工具；运行中的 WAL 数据库不要仅拷贝主文件。正式部署使用 HTTPS、持久化挂载 `data/`，并限制 API 监听到反向代理可访问的网络。
