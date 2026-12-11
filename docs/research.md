# 物流小程序开源调研与产品范围

调研日期：2026-10-26。搜索使用 AnySearch 的代码垂直检索及公开网页检索，并直接读取 GitHub 仓库页面、原始 `package.json`、许可文件和官方产品页面。以下“完整性”指本次能公开核实的内容，不代表已经替作者完成部署验收。

最终确认：产品名“菏泽物流通”，面向山东省菏泽市内的村镇物流。2026-10-30补充：用户提供三篇公众号资料，已转录并导入241条历史通讯录，接入167个乡镇街道选择项；16条多号码或来源分歧记录隔离待核。电话未逐号核验，实际班次、车辆和有序经停线路仍需运营方确认。资料范围见 [通讯录维护说明](DIRECTORY_AND_ADS.md)。

## 结论

找到多套物流小程序代码，但没有发现同时满足“可明确免费商用、维护活跃、前后端齐全、无需购买交付材料、可以直接验收上线”的现成项目。本项目采用成熟的开源 uni-app/Vue 3 框架开发用户端和工作台，自行实现可运行的持久化后端，而不将缺少后端或存在商业授权限制的仓库包装成完整产品。

uni-app 主框架的开源部分适用 **Apache-2.0**，不能笼统标记为 MIT。官方使用许可允许免费使用框架开发应用，开发者编写的代码和输出物的知识产权归开发者所有。框架、依赖和可能的第三方插件仍分别适用其自身许可。

## 乡村物流需求补充调研

需求进一步明确为：村镇寄件点查询，查看物流车发往哪里、途中经停点、发车班次与联系人电话，选择站点后到站交件，收件人与寄件人都能查看物流进度，并提供站内提醒与微信订阅消息。

为此追加搜索“乡村 农村 物流 小程序 开源 线路 班次 github gitee”“客货邮 源码 小程序”“农村物流 github.com 小程序”等关键词。找到相关技术介绍和商业源码文章，但本次没有核实到一套同时覆盖上述村镇站点、车辆线路班次、双端查件、完整后端且许可清晰的可直接复用工程。因此继续自行实现乡村业务模块，不因搜索结果标题含“开源”就复制代码。

- [xiaosloth/shenling-logistics_1](https://gitee.com/xiaosloth/shenling-logistics_1) 的检索摘要包含城配、城际、快递、调度、线路规划和运费模板，是相邻业务候选；随后提取的仓库页面显示 MIT 标记，但未进一步核实完整许可文件、全部组件及可部署材料，也未确认具有本需求的村镇查询、线路班次和双端提醒闭环，不采用其代码。
- [mikenote/crops](https://github.com/mikenote/crops) 的摘要涉及农村电商与物流痛点，不足以证明其包含所需的村镇物流小程序，也不作为本项目代码来源。
- 商业文章、付费下载和无法核实作者授权的“源码包”不作为可免费商用源码。

产品依据可以参考交通运输部办公厅的[《农村客货邮运营服务指南（试行）》](https://xxgk.mot.gov.cn/2020/jigou/ysfws/202408/t20240815_4150466.html)，公开说明统筹利用农村客运、货运物流、邮政快递的基础设施、运输线路和运营信息资源。村镇站点、线路经停和运营信息查询符合这一业务背景，但本项目不冒充政府或公共运输平台。

本项目的站点与车辆线路必须由运营方维护，不能承诺自动掌握全国“所有物流车”。没有接入 GPS 服务时，展示班次和人工更新的履约节点，不将其标记为实时车辆位置。正式收件列表需通过微信验证手机号匹配，修改个人资料不能替代身份验证；微信订阅需用户授权及模板配置，站内消息保存基础记录。

## 候选源码及许可核查

| 项目 | 核实到的技术栈、内容 | 许可证证据与商用条件 | 本次决定 |
| --- | --- | --- | --- |
| [dcloudio/uni-app](https://github.com/dcloudio/uni-app) | Vue 跨端应用框架，可发布 H5 和微信小程序；框架本身不是物流业务系统 | [DCloud 官方许可](https://dcloud.io/license/uni-app.html) 明确写明开源源码遵循 Apache-2.0，允许免费开发自己的应用；分发依赖时应保留相应许可和声明 | 采用开源框架作为工程基础，自行开发物流业务 |
| [dcloudio/uni-preset-vue，vite 分支](https://github.com/dcloudio/uni-preset-vue/tree/vite) | 官方 Vue 3/Vite 工程配置参考；`package.json` 提供 `dev:h5`、`build:h5`、`dev:mp-weixin`、`build:mp-weixin` 等命令 | 本次读取到该分支未提供根 `LICENSE`（请求返回 404），因此不将脚手架本身错误地声称为 MIT；使用官方框架许可及 npm 依赖声明管理实际使用的软件 | 参考官方工程组织和构建方式；不复制未知许可的业务代码 |
| [gengwenhao/logistics-miniapp](https://github.com/gengwenhao/logistics-miniapp) | Vue 2、uni-app、uView；用户登录、订单列表/详情、发货、个人中心、地址簿；目录包含 `api` 和页面，但未见配套服务端 | [dev/package.json](https://github.com/gengwenhao/logistics-miniapp/blob/dev/package.json) 声明 `"license": "MIT"`；GitHub 未识别根 LICENSE。若直接复制代码，应进一步核实完整 MIT 授权文本和所带组件的许可，保留作者声明。仓库于 2021-08-25 归档 | 用于公开功能调研；缺后端且技术版本旧，不直接改造为本项目 |
| [pipipiwudi/logistics-miniprogram](https://github.com/pipipiwudi/logistics-miniprogram) | uni-app，包含页面、组件、uniCloud 数据目录和 uni_modules；仅 1 次提交；README 主要是 uni-id 多方式登录模板介绍 | [main/package.json](https://github.com/pipipiwudi/logistics-miniprogram/blob/main/package.json) 写 `"license": "ISC"`，但包名/说明仍为登录模板；GitHub 未识别根许可证。不能由一个 ISC 字段推断全部插件、素材及业务代码都可直接商用 | 未核实到完整物流服务端与交付文档，不采用 |
| [itxinfei/xinfei-tms](https://github.com/itxinfei/xinfei-tms) | 运输管理系统，Java/Spring 微服务、Vue 3、uni-app；有用户、管理、司机、作业等模块；涉及 MySQL、Redis、Nacos 等多个服务 | [LICENSE](https://github.com/itxinfei/xinfei-tms/blob/master/LICENSE) 实际是 **BUSL-1.1**，附加条款明确要求生产环境、商业运营、对外提供服务和二次开发商用事先取得书面商业许可；不是可直接免费商用的 OSI 开源许可 | 不复制、不绕过授权；仅参考公开业务范围 |
| [jumbokun/MBBtranspot](https://github.com/jumbokun/MBBtranspot) | 微信物流公司小程序，JavaScript；GitHub 描述为 “A Miniprogram for Wechat, which is used for logistics company” | 本次 GitHub API 返回 `license: null`；未核实可商用授权 | 不采用 |

核查补充：GitHub 的 `license: null` 仅表示平台未识别许可证，不能替代逐文件检查。上述两个小程序确实在 `package.json` 有 MIT/ISC 字段，但仍不能据此宣称已经获得所有内置插件、图片和服务端的完整商用授权。

进一步读取 `gengwenhao/logistics-miniapp/dev/settings/index.js` 可见写死的开发者局域网服务地址以及前端内嵌的小程序凭证字段。这也说明它不能不经重构就上线；本项目不得使用其中的凭证，AppSecret 应只放在服务端环境变量。uni-app 的 [master/LICENSE 原文](https://raw.githubusercontent.com/dcloudio/uni-app/master/LICENSE) 已另行核实为 Apache License 2.0。

## 市场产品可核实的通用能力

顺丰官方服务支持页面包含“我要寄件、运单查询、运费时效查询、服务范围查询、服务网点查询、收寄标准查询”。[运单查询公告](https://www.sf-express.com/chn/sc/notice/329) 也说明了在微信服务号中通过“寄查快递 → 查快递”输入运单/关键字查询的流程。[运费时效查询](https://www.sf-express.com/chn/sc/price-query) 公开说明实际重量与体积重量的计费关系。[官方寄件页](https://htm.sf-express.com/we/ow/) 展示登录后下单查件及服务范围提示。

这些信息来自官方公开页面，未登录用户的微信账号，也未把官网界面等同于对当前小程序每个页面的实机验证。

建议采用下列闭环，而不是只制作首页展示：

1. 用户添加寄件人与收件人地址，填写货物、重量及体积，选择运输产品和预约时间，查看服务端计算的费用。
2. 用户提交订单，服务端生成唯一单号和可追踪记录；可查看订单、查询轨迹、在允许的阶段取消订单。
3. 管理员查看待处理订单，分配快递员，处理客服工单，维护计费参数及服务网点。
4. 快递员查看分配给自己的任务，完成揽收、运输、派送、签收或异常登记；用户端随之显示真实保存的事件。
5. 地址簿、站内消息、个人资料和客服工单均写入数据库；不同用户和角色之间实施访问限制。
6. 本地体验支付应明确标记为体验流程；正式微信登录、支付、快递公司轨迹服务须接入真实账号与凭证，不能使用演示数据冒充第三方物流记录。

## 为什么本次不直接拿某个物流仓库改名

旧物流用户端缺少可部署服务端，近期名称相似的仓库存在模板内容和业务说明不一致的问题，完整 TMS 又有商业授权和多服务部署成本。采用当前 uni-app 开源框架并实现本项目自己的后端，可以使本地验收、数据持久化、角色协作和微信构建都落在同一份可维护的工程中。

## 上线与“完整可用”的验收边界

本地验收应覆盖：地址增删改查 → 估价 → 下单 → 工作台派单 → 快递员推进节点 → 用户查看轨迹 → 签收/异常/取消；还需验证重启后数据保留、用户间数据隔离、金额由后端计算、非法状态跳转被拒绝。H5 和微信小程序都需构建成功，微信真机能力另需开发者工具和真实主体账号验证。

正式发布还需要运营主体提供微信小程序 AppID/密钥、审核所需的服务类目及隐私资料、合法 HTTPS 域名和服务器，以及实际承运业务或物流服务商接口。如果启用微信支付，需要商户号、API v3 密钥、证书及回调配置。这些属于外部运营条件，不能由公共源码自动获得。

## 主要来源

- https://github.com/dcloudio/uni-app
- https://dcloud.io/license/uni-app.html
- https://github.com/dcloudio/uni-preset-vue/tree/vite
- https://raw.githubusercontent.com/dcloudio/uni-preset-vue/vite/package.json
- https://github.com/gengwenhao/logistics-miniapp
- https://raw.githubusercontent.com/gengwenhao/logistics-miniapp/dev/package.json
- https://raw.githubusercontent.com/gengwenhao/logistics-miniapp/dev/api/index.js
- https://github.com/pipipiwudi/logistics-miniprogram
- https://raw.githubusercontent.com/pipipiwudi/logistics-miniprogram/main/package.json
- https://github.com/itxinfei/xinfei-tms
- https://raw.githubusercontent.com/itxinfei/xinfei-tms/master/LICENSE
- https://github.com/jumbokun/MBBtranspot
- https://www.sf-express.com/chn/sc/notice/329
- https://www.sf-express.com/chn/sc/price-query
- https://htm.sf-express.com/we/ow/
