import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve, dirname, join, basename } from 'node:path';
import { tmpdir } from 'node:os';
import {
  AppError,
  fail,
  parse,
  addressSchema,
  quoteSchema,
  orderSchema,
  pricingSchema,
  calculateQuote,
  STATUS_LABELS,
  NEXT_STATUS,
} from './domain.js';
import { openDatabase, transaction, hashPassword, verifyPassword, now } from './db.js';
import {
  DEMO_STATIONS,
  routeBookingAvailability,
  routeSchema,
  stationSchema,
  uniqueItems,
  validRouteTimes,
} from './network.js';
import { createWechatService } from './wechat.js';
import {
  collectionReport,
  courierTaskGroups,
  eventFields,
  fulfillmentDetails,
  fulfillmentFor,
  pickupError,
  recordPickup,
  registerFulfillment,
  weighOrder,
} from './fulfillment.js';
import { initializeOperations, registerOperations, servesOrder, checkHandoverStation, activeException } from './operations.js';
import { bannerListSchema, LOCAL_BANNER_IMAGE, pruneBannerImages, saveBannerImage } from './banner.js';
import { registerShippingRequests } from './shipping-requests.js';
import { assertStaffUsernameAvailable, registerStaffApplications } from './staff-applications.js';
import { registerVehicleTracking } from './vehicle-tracking.js';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const ARRIVAL_SUBSCRIBABLE_STATUSES = new Set(['pending_payment', 'pending_pickup', 'picked_up', 'in_transit']);
const WECHAT_SEND_ATTEMPTS = 3;
const WECHAT_RETRY_CODES = new Set(['-1', 'WECHAT_NETWORK', 'WECHAT_UNAVAILABLE', 'SEND_INTERRUPTED']);
const RECIPIENT_ORDER_ACCESS = '(o.recipient_user_id=? OR (o.recipient_user_id IS NULL AND o.recipient_phone=?))';
const verifiedPhone = (user) => (user.phone_verified && user.phone ? user.phone : null);
const routeForBooking = ({ trackingCourierId, mapPath, ...route }) => route;
const shanghaiDate = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
const publicUser = (row) => ({
  id: row.id,
  name: row.name,
  phone: row.phone,
  phoneVerified: Boolean(row.phone_verified),
  role: row.role,
  ...(row.role === 'customer' && row.username?.startsWith('customer/') ? { username: row.username.slice(9) } : {}),
  ...(row.role === 'station' ? { stationId: row.work_station_id } : {}),
});
const addressFromRow = (row) => ({
  id: row.id,
  name: row.name,
  phone: row.phone,
  province: row.province,
  city: row.city,
  district: row.district,
  detail: row.detail,
  isDefault: Boolean(row.is_default),
});
const ticketFromRow = (row) => ({
  id: row.id,
  orderId: row.order_id,
  userId: row.user_id,
  type: row.type,
  content: row.content,
  phone: row.phone,
  status: row.status,
  reply: row.reply,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});
const couponFromRow = (row) => ({
  id: row.id,
  code: row.code,
  title: row.title,
  discountCents: row.discount_cents,
  minSpendCents: row.min_spend_cents,
  expiresAt: row.expires_at,
  used: Boolean(row.used_order_id),
});

export function createApp(options = {}) {
  const demoMode = options.demoMode ?? process.env.DEMO_MODE === 'true';
  const environment = options.environment || process.env.NODE_ENV || 'development';
  if (environment === 'production' && demoMode) throw new Error('正式环境禁止启用 DEMO_MODE');
  const databasePath = options.dbPath || process.env.DB_PATH || resolve('data/logistics.sqlite');
  const bannerImageDirectory =
    databasePath === ':memory:'
      ? join(tmpdir(), `heze-banner-${randomUUID()}`, 'uploads', 'ads')
      : join(dirname(resolve(databasePath)), 'uploads', 'ads');
  const db = openDatabase(databasePath, {
    demoMode,
    adminUsername: options.adminUsername || process.env.ADMIN_USERNAME,
    adminPassword: options.adminPassword || process.env.ADMIN_PASSWORD,
  });
  initializeOperations(db);
  const app = express();
  const wechat = createWechatService(options.wechat || {});
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
  const origins =
    options.allowedOrigins ||
    (
      process.env.CORS_ORIGINS ||
      'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173,http://localhost:3000,http://127.0.0.1:3000'
    )
      .split(',')
      .map((value) => value.trim());
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-site' },
      contentSecurityPolicy: { directives: { imgSrc: ["'self'", 'data:', 'https:'] } },
    }),
  );
  app.use(
    '/api',
    cors((req, callback) =>
      callback(null, {
        origin(origin, done) {
          const sameOrigin = origin === `${req.protocol}://${req.get('host')}`;
          const allowed = !origin || sameOrigin || origins.includes(origin);
          done(allowed ? null : new AppError(403, '不允许的访问来源', 'ORIGIN_REJECTED'), allowed);
        },
      }),
    ),
  );
  const smallJson = express.json({ limit: '64kb' });
  app.use((req, res, next) => {
    const largeUpload = req.method === 'POST' && /^\/api\/admin\/banner-images\/?$/i.test(req.path);
    const largeCatalog = req.method === 'PUT' && /^\/api\/admin\/(stations|routes)\/?$/i.test(req.path);
    return largeUpload || largeCatalog ? next() : smallJson(req, res, next);
  });
  app.use(
    '/api',
    rateLimit({
      windowMs: 10 * 60 * 1000,
      limit: options.rateLimit || 600,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: {
        error: { message: '请求过于频繁，请稍后再试', code: 'RATE_LIMITED' },
      },
    }),
  );
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: options.authRateLimit || 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: { message: '登录尝试过多，请15分钟后再试', code: 'RATE_LIMITED' },
    },
  });
  app.use((req, _res, next) => {
    const match = /^Bearer ([a-f0-9]{64})$/i.exec(req.headers.authorization || '');
    if (match)
      req.user = db
        .prepare(
          'SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?',
        )
        .get(sha256(match[1]), Date.now());
    next();
  });
  const send = (res, data, status = 200) => res.status(status).json({ data });
  const auth = (req, _res, next) => {
    if (!req.user) fail(401, '请先登录', 'UNAUTHORIZED');
    next();
  };
  const role = (...roles) => [
    auth,
    (req, _res, next) => {
      if (!roles.includes(req.user.role)) fail(403, '没有此操作权限', 'FORBIDDEN');
      next();
    },
  ];
  function audit(actorId, action, targetId = '', detail = '') {
    db.prepare(
      'INSERT INTO audit(actor_id,action,target_id,detail,created_at) VALUES (?,?,?,?,?)',
    ).run(actorId, action, targetId, detail, now());
  }
  function issueSession(user) {
    const token = randomBytes(32).toString('hex');
    db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(Date.now());
    db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,?)').run(
      sha256(token),
      user.id,
      Date.now() + 7 * 86400000,
    );
    return { token, user: publicUser(user) };
  }
  function orderRow(id) {
    const row = db
      .prepare(
        `SELECT o.*,u.name AS courier_name,u.phone AS courier_phone,r.username AS recipient_username
         FROM orders o LEFT JOIN users u ON u.id=o.courier_id
         LEFT JOIN users r ON r.id=o.recipient_user_id WHERE o.id=?`,
      )
      .get(id);
    if (!row) fail(404, '订单不存在', 'NOT_FOUND');
    return row;
  }
  const isRecipient = (user, row) =>
    row.recipient_user_id ? row.recipient_user_id === user.id : verifiedPhone(user) === row.recipient_phone;
  function authorizedOrder(req, id, write = false) {
    const row = orderRow(id);
    if (
      req.user.role !== 'admin' &&
      !(
        req.user.role === 'customer' &&
        (row.user_id === req.user.id || (!write && isRecipient(req.user, row)))
      ) &&
      !(req.user.role === 'courier' && row.courier_id === req.user.id) &&
      !servesOrder(req.user, row)
    )
      fail(404, '订单不存在', 'NOT_FOUND');
    return row;
  }
  function events(id) {
    return db
      .prepare('SELECT * FROM events WHERE order_id=? ORDER BY created_at DESC,rowid DESC')
      .all(id)
      .map((row) => ({
        id: row.id,
        status: row.status,
        title: row.title,
        description: row.description,
        location: row.location,
        createdAt: row.created_at,
      }));
  }
  function orderFromRow(row, withEvents = true, viewer = null) {
    return {
      id: row.id,
      userId: row.user_id,
      waybillNo: row.waybill_no,
      status: row.status,
      statusLabel: STATUS_LABELS[row.status],
      sender: JSON.parse(row.sender_json),
      recipient: JSON.parse(row.recipient_json),
      goods: row.goods,
      weight: row.weight,
      service: row.service,
      remark: row.remark,
      pickupTime: row.pickup_time,
      quote: JSON.parse(row.quote_json),
      amountCents: row.amount_cents,
      insuredValue: row.insured_value,
      volume: row.volume_json ? JSON.parse(row.volume_json) : null,
      paymentMethod: row.payment_method,
      paymentStatus: row.payment_status,
      routeId: row.route_id,
      stationId: row.station_id,
      pickupMethod: row.pickup_method,
      routeSnapshot: row.route_snapshot_json ? JSON.parse(row.route_snapshot_json) : null,
      stationSnapshot: row.station_snapshot_json ? JSON.parse(row.station_snapshot_json) : null,
      destinationStationId: row.destination_station_id,
      destinationStationSnapshot: row.destination_station_snapshot_json
        ? JSON.parse(row.destination_station_snapshot_json)
        : null,
      courierId: row.courier_id,
      courierName: row.courier_name || null,
      courierPhone: row.courier_phone || null,
      cancelReason: row.cancel_reason,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      ...(viewer?.role === 'customer' && viewer.id === row.user_id && row.recipient_username
        ? { recipientAccount: { username: row.recipient_username.slice(9) } }
        : {}),
      ...(withEvents ? {
        events: events(row.id),
        activeException: activeException(db, row.id),
        ...(viewer?.role === 'customer' ? {
          canSubscribeToOrder: isRecipient(viewer, row) &&
            Boolean(viewer.openid && verifiedPhone(viewer) === row.recipient_phone),
        } : {}),
        ...fulfillmentDetails(fulfillmentFor(db, row.id), row, {
          canViewPickupCode: Boolean(viewer?.role === 'customer' && isRecipient(viewer, row)),
          canReviewEvidence: ['admin', 'station', 'courier'].includes(viewer?.role),
        }),
      } : {}),
    };
  }
  function addEvent(orderId, status, description, location = '', notify = true) {
    db.prepare(
      'INSERT INTO events(id,order_id,status,title,description,location,created_at) VALUES (?,?,?,?,?,?,?)',
    ).run(randomUUID(), orderId, status, STATUS_LABELS[status], description, location, now());
    if (notify) createNotification(orderId);
  }
  function stations() {
    const configured = db.prepare("SELECT value FROM settings WHERE key='stations'").get();
    return configured ? JSON.parse(configured.value) : demoMode ? DEMO_STATIONS : [];
  }
  function catalogSnapshot(items) {
    return { items, revision: sha256(JSON.stringify(items)) };
  }
  function sendCatalog(req, res, items) {
    return send(res, req.query.format === 'versioned' ? catalogSnapshot(items) : items);
  }
  function catalogUpdate(req, schema) {
    if (Array.isArray(req.body) || !req.body?.revision)
      fail(428, '请重新加载列表后再保存', 'CATALOG_REVISION_REQUIRED');
    return parse(
      z.object({ revision: z.string().regex(/^[a-f0-9]{64}$/), items: schema }),
      req.body,
    );
  }
  function verifyCatalogRevision(revision, currentItems) {
    if (catalogSnapshot(currentItems).revision !== revision)
      fail(409, '其他工作人员已更新此列表。请保留本次修改，重新加载后再合并保存。', 'CATALOG_CONFLICT');
  }
  function bookingAvailability(route) {
    return routeBookingAvailability(route, options.bookingClock?.());
  }
  function banners() {
    const configured = db.prepare("SELECT value FROM settings WHERE key='banners'").get();
    return (configured ? JSON.parse(configured.value) : []).sort(
      (left, right) => left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
    );
  }
  function routes() {
    const liveStations = new Map(stations().map((station) => [station.id, station]));
    return db
      .prepare('SELECT data_json FROM routes ORDER BY rowid')
      .all()
      .map((row) => {
        const route = JSON.parse(row.data_json);
        return {
          ...route,
          bookingMode: route.bookingMode || 'fixed',
          stops: route.stops.map((stop) => {
            const station = liveStations.get(stop.stationId);
            return station
              ? {
                  ...stop,
                  name: station.name,
                  address: station.address,
                  contactName: station.contactName || stop.contactName,
                  phone: station.phone,
                }
              : stop;
          }),
        };
      });
  }
  function createNotification(orderId) {
    const row = orderRow(orderId),
      order = orderFromRow(row, false),
      id = randomUUID(),
      stamp = now();
    const title = `货物${order.statusLabel}`;
    const destination = order.destinationStationSnapshot;
    const pickupInfo =
      destination && order.status === 'delivering'
        ? `请到${destination.name}领取，地址：${destination.province}${destination.city}${destination.district}${destination.address}，联系人：${destination.contactName || '待配置'}，电话：${destination.phone || '待配置'}，营业时间：${destination.hours || '待配置'}。`
        : '';
    const content = `运单${order.waybillNo}：${order.statusLabel}。${order.routeSnapshot?.name || '请打开运单查看物流进度'}。${pickupInfo}`;
    db.prepare(
      'INSERT INTO notifications(id,target_phone,order_id,title,content,event_status,created_at) VALUES (?,?,?,?,?,?,?)',
    ).run(id, row.recipient_phone, row.id, title, content, order.status, stamp);
    if (!wechat.enabled || order.status !== 'delivering') return;
    for (const user of db
      .prepare(
        `SELECT u.* FROM users u
         WHERE u.phone=? AND u.phone_verified=1 AND u.openid IS NOT NULL AND u.role='customer'
         AND (? IS NULL OR u.id=?)
         AND NOT EXISTS (
           SELECT 1 FROM notification_outbox o JOIN notifications n ON n.id=o.notification_id
           WHERE o.order_id=? AND o.user_id=u.id AND o.template_id=? AND n.event_status='delivering'
         )`,
      )
      .all(row.recipient_phone, row.recipient_user_id, row.recipient_user_id, row.id, wechat.templateId)) {
      const consent = db
        .prepare(
          'SELECT id FROM subscription_consents WHERE user_id=? AND template_id=? AND consumed_at IS NULL AND (order_id=? OR order_id IS NULL) ORDER BY CASE WHEN order_id IS NULL THEN 1 ELSE 0 END,created_at LIMIT 1',
        )
        .get(user.id, wechat.templateId, row.id);
      if (!consent) continue;
      db.prepare(
        'UPDATE subscription_consents SET consumed_at=? WHERE id=? AND consumed_at IS NULL',
      ).run(stamp, consent.id);
      db.prepare(
        'INSERT INTO notification_outbox(id,notification_id,user_id,order_id,openid,template_id,payload_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
      ).run(
        randomUUID(),
        id,
        user.id,
        row.id,
        user.openid,
        wechat.templateId,
        JSON.stringify(wechat.payload(order)),
        stamp,
        stamp,
      );
    }
    setImmediate(() => {
      drainOutbox().catch(() => {});
    });
  }
  let draining = false,
    stopped = false;
  function finishWechatFailure(row, code, message, retryable = false) {
    const attempts = row.attempts + 1;
    const retry = retryable && attempts < WECHAT_SEND_ATTEMPTS;
    db.prepare(
      'UPDATE notification_outbox SET status=?,provider_code=?,last_error=?,next_attempt_at=?,updated_at=? WHERE id=?',
    ).run(retry ? 'pending' : 'failed', code, message, retry ? Date.now() + attempts * 30000 : 0, now(), row.id);
  }
  async function drainOutbox() {
    if (draining || stopped || !wechat.enabled) return;
    draining = true;
    try {
      const staleBefore = new Date(Date.now() - 120000).toISOString();
      db.prepare(
        "UPDATE notification_outbox SET status='failed',provider_code='SEND_INTERRUPTED',last_error='发送中断，未收到微信确认',updated_at=? WHERE status='sending' AND attempts>=? AND updated_at<?",
      ).run(now(), WECHAT_SEND_ATTEMPTS, staleBefore);
      db.prepare(
        "UPDATE notification_outbox SET status='pending' WHERE status='sending' AND updated_at<?",
      ).run(staleBefore);
      for (let i = 0; i < 20 && !stopped; i++) {
        const row = db
          .prepare(
            "SELECT * FROM notification_outbox WHERE status='pending' AND next_attempt_at<=? ORDER BY created_at LIMIT 1",
          )
          .get(Date.now());
        if (!row) break;
        const claimed = db
          .prepare(
            "UPDATE notification_outbox SET status='sending',attempts=attempts+1,updated_at=? WHERE id=? AND status='pending'",
          )
          .run(now(), row.id);
        if (!claimed.changes) continue;
        const receiver = db
          .prepare(
            `SELECT u.phone,u.phone_verified,u.openid,n.target_phone,n.event_status,o.status AS order_status,o.recipient_user_id
             FROM users u JOIN notifications n ON n.id=? JOIN orders o ON o.id=n.order_id WHERE u.id=?`,
          )
          .get(row.notification_id, row.user_id);
        if (
          !receiver ||
          !receiver.phone_verified ||
          receiver.phone !== receiver.target_phone ||
          (receiver.recipient_user_id && receiver.recipient_user_id !== row.user_id) ||
          receiver.openid !== row.openid
        ) {
          finishWechatFailure(row, 'RECIPIENT_CHANGED', '收件身份已变更，已停止发送');
          continue;
        }
        if (receiver.event_status !== 'delivering' || receiver.order_status !== 'delivering') {
          finishWechatFailure(row, 'ARRIVAL_NO_LONGER_CURRENT', '运单当前无需到站取件提醒');
          continue;
        }
        try {
          const result = await wechat.send({
            openid: row.openid,
            templateId: row.template_id,
            orderId: row.order_id,
            data: JSON.parse(row.payload_json),
          });
          if (stopped) break;
          if (result?.errcode !== 0) {
            finishWechatFailure(
              row,
              result?.errcode === undefined ? 'UNKNOWN_RESPONSE' : String(result.errcode),
              result?.errcode === undefined
                ? '微信响应缺少确认码，未确认送达'
                : result.errcode === -1
                  ? '微信服务繁忙'
                  : '微信平台拒绝发送，请检查授权、模板与平台错误码',
              result?.errcode === -1,
            );
          } else
            db.prepare(
              "UPDATE notification_outbox SET status='sent',provider_code='0',last_error=NULL,updated_at=? WHERE id=?",
            ).run(now(), row.id);
        } catch (error) {
          if (stopped) break;
          finishWechatFailure(
            row,
            error instanceof AppError ? error.code : 'WECHAT_NETWORK',
            error instanceof AppError ? error.message : '微信网络连接异常，未确认送达',
            !(error instanceof AppError) || error.code === 'WECHAT_UNAVAILABLE',
          );
        }
      }
    } finally {
      draining = false;
    }
  }
  const outboxTimer = setInterval(() => {
    drainOutbox().catch(() => {});
  }, 5000);
  outboxTimer.unref();
  function pricing() {
    return JSON.parse(db.prepare("SELECT value FROM settings WHERE key='pricing'").get().value);
  }
  function availableCoupon(userId, code) {
    if (!code) return null;
    if (!userId) fail(401, '使用优惠券请先登录', 'UNAUTHORIZED');
    const row = db
      .prepare(
        'SELECT * FROM coupons WHERE user_id=? AND code=? AND used_order_id IS NULL AND expires_at>?',
      )
      .get(userId, code, now());
    return row ? { ...couponFromRow(row), rowId: row.id } : null;
  }

  app.get('/api/health', (_req, res) =>
    send(res, { status: 'ok', demoMode, database: 'sqlite', time: now() }),
  );
  app.get('/api/config', (_req, res) =>
    send(res, {
      brand: '菏泽乡运通',
      demoMode,
      operatorName: process.env.OPERATOR_NAME?.trim() || '',
      supportPhone: process.env.SUPPORT_PHONE || '',
      services: [
        {
          id: 'standard',
          name: '标准快递',
          description: '经济实惠，预计1–3天送达',
        },
        {
          id: 'express',
          name: '极速快递',
          description: '优先揽派，预计次日送达',
        },
      ],
      paymentEnabled: demoMode,
      wechatEnabled: Boolean(process.env.WECHAT_APP_ID && process.env.WECHAT_APP_SECRET),
      subscriptionEnabled: wechat.enabled,
      subscriptionTemplateId: wechat.templateId,
      stationsAreDemo: demoMode,
    }),
  );
  app.post('/api/auth/demo', authLimiter, (req, res) => {
    if (!demoMode) fail(404, '该接口未启用', 'NOT_FOUND');
    const data = parse(
      z.object({
        role: z.enum(['customer', 'courier', 'admin']).default('customer'),
        persona: z.enum(['sender', 'recipient']).optional(),
      }),
      req.body,
    );
    const user = db
      .prepare('SELECT * FROM users WHERE id=?')
      .get(
        data.role === 'customer' && data.persona === 'recipient'
          ? 'demo-recipient'
          : `demo-${data.role}`,
      );
    send(res, issueSession(user));
  });
  const customerCredentials = z.object({
    username: z.string().trim().regex(/^[a-zA-Z0-9_]{4,32}$/, '账号需为4至32位字母、数字或下划线'),
    password: z.string().min(10, '密码至少10位').max(128),
  });
  app.post('/api/auth/customer/register', authLimiter, (req, res) => {
    if (demoMode) fail(403, '请在正式服务中注册个人账号');
    const input = parse(customerCredentials, req.body);
    const username = 'customer/' + input.username.toLowerCase();
    const id = randomUUID();
    const inserted = db.prepare(
      'INSERT INTO users(id,username,password_hash,name,role,created_at) VALUES (?,?,?,?,?,?) ON CONFLICT(username) DO NOTHING',
    ).run(id, username, hashPassword(input.password), input.username, 'customer', now());
    if (!inserted.changes) fail(409, '该账号已被使用，请登录或换一个账号');
    send(res, issueSession(db.prepare('SELECT * FROM users WHERE id=?').get(id)), 201);
  });
  app.post('/api/auth/customer/login', authLimiter, (req, res) => {
    if (demoMode) fail(403, '请在正式服务中使用个人账号');
    const input = parse(customerCredentials, req.body);
    const user = db.prepare("SELECT * FROM users WHERE username=? AND role='customer'").get('customer/' + input.username.toLowerCase());
    if (!user || !verifyPassword(input.password, user.password_hash)) fail(401, '账号或密码错误', 'INVALID_CREDENTIALS');
    send(res, issueSession(user));
  });
  registerStaffApplications({ app, db, role, authLimiter, send, audit, stations, demoMode });
  app.post('/api/auth/login', authLimiter, (req, res) => {
    const { username, password } = parse(
      z.object({
        username: z.string().trim().min(1).max(80),
        password: z.string().min(1).max(200),
      }),
      req.body,
    );
    const user = db.prepare('SELECT * FROM users WHERE username=?').get(username) ||
      db.prepare("SELECT * FROM users WHERE username=? AND role IN ('courier','station')")
        .get(username.toLowerCase());
    if (!user || (user.role === 'station' && !user.station_enabled) || !verifyPassword(password, user.password_hash))
      fail(401, '账号或密码错误', 'INVALID_CREDENTIALS');
    audit(user.id, 'login');
    send(res, issueSession(user));
  });
  app.post('/api/auth/wechat', authLimiter, async (req, res) => {
    const { code } = parse(z.object({ code: z.string().min(1).max(256) }), req.body);
    const appid = process.env.WECHAT_APP_ID,
      secret = process.env.WECHAT_APP_SECRET;
    if (!appid || !secret) fail(503, '尚未配置微信登录，请联系运营人员', 'WECHAT_NOT_CONFIGURED');
    let result;
    try {
      const url = new URL('https://api.weixin.qq.com/sns/jscode2session');
      url.search = new URLSearchParams({
        appid,
        secret,
        js_code: code,
        grant_type: 'authorization_code',
      }).toString();
      const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error('wechat unavailable');
      result = await response.json();
    } catch {
      fail(502, '微信登录服务暂时不可用，请重试', 'WECHAT_UNAVAILABLE');
    }
    if (result.errcode || !result.openid)
      fail(401, '微信登录凭证已失效，请重新登录', 'WECHAT_CODE_INVALID');
    let user = db.prepare('SELECT * FROM users WHERE openid=?').get(result.openid);
    if (!user) {
      const id = randomUUID();
      db.prepare(
        'INSERT INTO users(id,openid,name,phone,role,created_at) VALUES (?,?,?,?,?,?)',
      ).run(id, result.openid, '微信用户', '', 'customer', now());
      user = db.prepare('SELECT * FROM users WHERE id=?').get(id);
    }
    send(res, issueSession(user));
  });
  app.post('/api/auth/logout', auth, (req, res) => {
    db.prepare('DELETE FROM sessions WHERE token_hash=?').run(
      sha256(req.headers.authorization.slice(7)),
    );
    send(res, { success: true });
  });
  app.get('/api/me', auth, (req, res) => send(res, publicUser(req.user)));
  app.patch('/api/me', auth, (req, res) => {
    const data = parse(
      z.object({
        name: z.string().trim().min(1).max(30).optional(),
        phone: z
          .string()
          .regex(/^1[3-9]\d{9}$/, '请输入正确的手机号')
          .optional(),
      }),
      req.body,
    );
    if (!demoMode && data.phone && data.phone !== req.user.phone)
      fail(403, '请通过微信手机号授权验证，不能手工绑定收件手机号', 'PHONE_VERIFICATION_REQUIRED');
    db.prepare('UPDATE users SET name=?,phone=?,phone_verified=? WHERE id=?').run(
      data.name || req.user.name,
      data.phone || req.user.phone,
      demoMode && data.phone ? 1 : req.user.phone_verified,
      req.user.id,
    );
    send(res, publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id)));
  });
  app.post('/api/auth/wechat-phone', authLimiter, role('customer'), async (req, res) => {
    if (!req.user.openid) fail(403, '请先使用微信账号登录', 'WECHAT_LOGIN_REQUIRED');
    const { code } = parse(z.object({ code: z.string().min(1).max(256) }), req.body);
    const phone = await wechat.verifiedPhone(code);
    transaction(db, () => {
      const user = db.prepare('SELECT phone FROM users WHERE id=?').get(req.user.id);
      if (user.phone !== phone)
        db.prepare('UPDATE subscription_consents SET consumed_at=? WHERE user_id=? AND consumed_at IS NULL').run(now(), req.user.id);
      db.prepare('UPDATE users SET phone=?,phone_verified=1 WHERE id=?').run(phone, req.user.id);
      audit(req.user.id, 'verify_wechat_phone');
    });
    send(res, publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id)));
  });
  app.post('/api/subscriptions', authLimiter, role('customer'), (req, res) => {
    if (!wechat.enabled)
      fail(503, '微信订阅消息尚未配置完整，站内提醒仍可正常使用', 'SUBSCRIPTION_NOT_CONFIGURED');
    if (!req.user.openid || !req.user.phone_verified)
      fail(403, '请使用微信登录并授权验证收件手机号', 'PHONE_VERIFICATION_REQUIRED');
    const input = parse(
      z.object({
        templateId: z.string().min(1).max(200),
        orderId: z.string().max(80).optional(),
      }),
      req.body,
    );
    if (input.templateId !== wechat.templateId) fail(400, '订阅模板不匹配', 'INVALID_TEMPLATE');
    if (input.orderId) {
      const row = orderRow(input.orderId);
      if (!isRecipient(req.user, row)) fail(403, '仅收件人可订阅此运单', 'FORBIDDEN');
      if (!ARRIVAL_SUBSCRIBABLE_STATUSES.has(row.status))
        fail(409, '此运单已到站或已结束，无需再订阅到站提醒', 'ARRIVAL_ALREADY_HANDLED');
    }
    const stamp = now();
    db.prepare(
      'INSERT INTO subscription_consents(id,user_id,template_id,order_id,created_at) VALUES (?,?,?,?,?)',
    ).run(randomUUID(), req.user.id, input.templateId, input.orderId || null, stamp);
    send(
      res,
      {
        success: true,
        scope: input.orderId ? 'order_arrival' : 'next_recipient_arrival',
        remainingSends: 1,
        deliveryVerifiedBy: 'wechat',
      },
      201,
    );
  });
  app.get('/api/notifications', role('customer'), (req, res) => {
    const rows = db
      .prepare(
        `SELECT n.*,o.waybill_no FROM notifications n JOIN orders o ON o.id=n.order_id
         WHERE ${RECIPIENT_ORDER_ACCESS} ORDER BY n.created_at DESC,n.rowid DESC LIMIT 300`,
      )
      .all(req.user.id, verifiedPhone(req.user));
    send(
      res,
      rows.map((row) => ({
        id: row.id,
        title: row.title,
        content: row.content,
        orderId: row.order_id,
        waybillNo: row.waybill_no,
        isRead: Boolean(row.is_read),
        createdAt: row.created_at,
      })),
    );
  });
  app.patch('/api/notifications/:id/read', role('customer'), (req, res) => {
    const result = db
      .prepare(
        `UPDATE notifications SET is_read=1 WHERE id=? AND EXISTS (
           SELECT 1 FROM orders o WHERE o.id=notifications.order_id AND ${RECIPIENT_ORDER_ACCESS}
         )`,
      )
      .run(req.params.id, req.user.id, verifiedPhone(req.user));
    if (!result.changes) fail(404, '提醒不存在', 'NOT_FOUND');
    send(res, { success: true });
  });

  app.get('/api/addresses', auth, (req, res) =>
    send(
      res,
      db
        .prepare('SELECT * FROM addresses WHERE user_id=? ORDER BY is_default DESC,rowid DESC')
        .all(req.user.id)
        .map(addressFromRow),
    ),
  );
  app.post('/api/addresses', role('customer'), (req, res) => {
    const data = parse(addressSchema, req.body),
      id = randomUUID();
    if (
      db.prepare('SELECT COUNT(*) AS count FROM addresses WHERE user_id=?').get(req.user.id)
        .count >= 50
    )
      fail(400, '最多保存50个地址', 'ADDRESS_LIMIT');
    transaction(db, () => {
      if (data.isDefault)
        db.prepare('UPDATE addresses SET is_default=0 WHERE user_id=?').run(req.user.id);
      db.prepare(
        'INSERT INTO addresses(id,user_id,name,phone,province,city,district,detail,is_default) VALUES (?,?,?,?,?,?,?,?,?)',
      ).run(
        id,
        req.user.id,
        data.name,
        data.phone,
        data.province,
        data.city,
        data.district,
        data.detail,
        data.isDefault ? 1 : 0,
      );
    });
    send(res, addressFromRow(db.prepare('SELECT * FROM addresses WHERE id=?').get(id)), 201);
  });
  app.patch('/api/addresses/:id', role('customer'), (req, res) => {
    const old = db
      .prepare('SELECT * FROM addresses WHERE id=? AND user_id=?')
      .get(req.params.id, req.user.id);
    if (!old) fail(404, '地址不存在', 'NOT_FOUND');
    const updates = parse(
      addressSchema
        .omit({ isDefault: true })
        .partial()
        .extend({ isDefault: z.boolean().optional() }),
      req.body,
    );
    const data = parse(addressSchema, { ...addressFromRow(old), ...updates });
    transaction(db, () => {
      if (data.isDefault)
        db.prepare('UPDATE addresses SET is_default=0 WHERE user_id=?').run(req.user.id);
      db.prepare(
        'UPDATE addresses SET name=?,phone=?,province=?,city=?,district=?,detail=?,is_default=? WHERE id=? AND user_id=?',
      ).run(
        data.name,
        data.phone,
        data.province,
        data.city,
        data.district,
        data.detail,
        data.isDefault ? 1 : 0,
        req.params.id,
        req.user.id,
      );
    });
    send(res, addressFromRow(db.prepare('SELECT * FROM addresses WHERE id=?').get(req.params.id)));
  });
  app.delete('/api/addresses/:id', role('customer'), (req, res) => {
    const result = db
      .prepare('DELETE FROM addresses WHERE id=? AND user_id=?')
      .run(req.params.id, req.user.id);
    if (!result.changes) fail(404, '地址不存在', 'NOT_FOUND');
    send(res, { success: true });
  });
  app.post('/api/quotes', (req, res) => {
    const input = parse(quoteSchema, req.body);
    send(res, calculateQuote(input, pricing(), availableCoupon(req.user?.id, input.couponCode)));
  });
  app.get('/api/coupons', auth, (req, res) =>
    send(
      res,
      db
        .prepare('SELECT * FROM coupons WHERE user_id=? ORDER BY expires_at')
        .all(req.user.id)
        .map(couponFromRow),
    ),
  );
  app.get('/api/orders', role('customer', 'courier', 'admin'), (req, res) => {
    const clauses = [],
      args = [];
    if (req.user.role === 'customer') {
      const direction = parse(
        z.enum(['sent', 'received', 'all']).default('sent'),
        req.query.direction,
      );
      if (direction === 'received') {
        clauses.push(RECIPIENT_ORDER_ACCESS);
        args.push(req.user.id, verifiedPhone(req.user));
      } else if (direction === 'all') {
        clauses.push(`(o.user_id=? OR ${RECIPIENT_ORDER_ACCESS})`);
        args.push(req.user.id, req.user.id, verifiedPhone(req.user));
      } else {
        clauses.push('o.user_id=?');
        args.push(req.user.id);
      }
    } else if (req.user.role === 'courier') {
      clauses.push('o.courier_id=?');
      args.push(req.user.id);
    }
    if (req.query.status && req.query.status !== 'all') {
      if (!STATUS_LABELS[req.query.status]) fail(400, '无效的订单状态', 'VALIDATION_ERROR');
      clauses.push('o.status=?');
      args.push(req.query.status);
    }
    if (req.query.q) {
      const q = parse(z.string().max(80), req.query.q);
      clauses.push('(o.waybill_no LIKE ? OR o.goods LIKE ? OR o.recipient_json LIKE ?)');
      args.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    const rows = db
      .prepare(
        `SELECT o.*,u.name AS courier_name,u.phone AS courier_phone FROM orders o LEFT JOIN users u ON u.id=o.courier_id ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''} ORDER BY o.created_at DESC LIMIT 300`,
      )
      .all(...args);
    send(
      res,
      rows.map((row) => orderFromRow(row, false)),
    );
  });
  app.get('/api/courier/tasks', role('courier'), (req, res) => {
    const input = parse(z.object({
      group: z.enum(Object.keys(courierTaskGroups)).default('pickup'),
      q: z.string().trim().max(80).default(''),
      page: z.coerce.number().int().min(1).max(1000000).default(1),
    }), req.query);
    const search = input.q ? ` AND (
      instr(lower(o.waybill_no),lower(?))>0 OR instr(lower(o.goods),lower(?))>0
      OR instr(lower(o.sender_json),lower(?))>0 OR instr(lower(o.recipient_json),lower(?))>0
    )` : '';
    const values = input.q ? Array(4).fill(input.q) : [];
    const base = ' FROM orders o WHERE o.courier_id=?' + search;
    const countsByStatus = db.prepare('SELECT o.status,COUNT(*) AS total' + base + ' GROUP BY o.status')
      .all(req.user.id, ...values);
    const counts = Object.fromEntries(Object.entries(courierTaskGroups).map(([group, statuses]) => [
      group,
      countsByStatus.reduce((sum, item) => sum + (statuses.includes(item.status) ? item.total : 0), 0),
    ]));
    const statuses = courierTaskGroups[input.group];
    const pageSize = 30;
    const rows = db.prepare('SELECT o.*' + base + ' AND o.status IN (' +
      statuses.map(() => '?').join(',') + ') ORDER BY o.created_at DESC,o.id DESC LIMIT ? OFFSET ?')
      .all(req.user.id, ...values, ...statuses, pageSize, (input.page - 1) * pageSize);
    send(res, {
      items: rows.map((row) => orderFromRow(row, false)),
      counts,
      total: counts[input.group],
      page: input.page,
      pageSize,
    });
  });
  function resolveOrderPlan(input, { allowByRequest = false } = {}) {
      const route = routes().find((item) => item.id === input.routeId && item.active);
      if (!route) fail(400, '所选线路不存在或已停运，请重新选择线路', 'ROUTE_UNAVAILABLE');
      if (route.bookingMode === 'by_request' && !allowByRequest)
        fail(400, '这条线路需要先提交寄件申请，待运营安排班次后确认', 'ROUTE_BY_REQUEST');
      const availability = bookingAvailability(route);
      if (!availability.available) fail(400, availability.reason, 'ROUTE_BOOKING_CLOSED');
      const bookingDate = input.bookingDate || availability.nextDate;
      if (!availability.dates.includes(bookingDate))
        fail(400, '所选日期已停班或停止登记，请重新选择交件日期', 'ROUTE_DATE_UNAVAILABLE');
      const pickupTime = availability.cutoffTime
        ? `${bookingDate} ${availability.cutoffTime} 前到站交件`
        : `${bookingDate} 到站交件`;
      const station = stations().find((item) => item.id === input.stationId);
      if (!station || !route.stops.some((stop) => stop.stationId === station.id))
        fail(400, '所选寄件站不属于此线路，请重新选择站点', 'STATION_ROUTE_MISMATCH');
      if (station.directoryOnly)
        fail(400, '所选寄件站仅供电话联系，暂不支持在线下单', 'STATION_DIRECTORY_ONLY');
      const originIndex = route.stops.findIndex((stop) => stop.stationId === station.id);
      const lastLinkedIndex = route.stops.findLastIndex((stop) => stop.stationId);
      if (originIndex >= lastLinkedIndex)
        fail(400, '目的地到货站不能作为本线路的寄件站', 'STATION_NOT_ORIGIN');
      const destinationStationId =
        input.destinationStationId || route.stops[lastLinkedIndex].stationId;
      const destinationIndex = route.stops.findIndex(
        (stop) => stop.stationId === destinationStationId,
      );
      const destinationStation = stations().find((item) => item.id === destinationStationId);
      if (!destinationStation || destinationIndex <= originIndex)
        fail(400, '收货站必须是本线路中位于寄件站之后的实际站点', 'DESTINATION_STATION_INVALID');
      if (destinationStation.directoryOnly)
        fail(400, '所选收货站仅供电话联系，尚未接入本系统收货', 'STATION_DIRECTORY_ONLY');
      return { route, station, destinationStation, bookingDate, pickupTime };
  }
  function quoteOrder(userId, input) {
      const coupon = availableCoupon(userId, input.couponCode);
      const pricingSnapshot = pricing();
      const quote = calculateQuote(input, pricingSnapshot, coupon);
      return { coupon, quote, pricingSnapshot };
  }
  function prepareShippingRequest(request, selection) {
    const plan = resolveOrderPlan(selection, { allowByRequest: true });
    const { stationAddress: pickupAddress, destinationStationAddress: dropoffAddress } = selection;
    if (pickupAddress) plan.station = { ...plan.station, address: pickupAddress };
    if (dropoffAddress) plan.destinationStation = { ...plan.destinationStation, address: dropoffAddress };
    const { route, station, destinationStation, bookingDate } = plan;
    const stationAddress = ({ province, city, district, address }, name, phone) => ({
      province, city, district, detail: address, name, phone,
    });
    const input = parse(orderSchema, {
      routeId: route.id,
      stationId: station.id,
      destinationStationId: destinationStation.id,
      bookingDate,
      sender: stationAddress(station, request.senderName, request.senderPhone),
      recipient: stationAddress(destinationStation, request.recipientName, request.recipientPhone),
      goods: request.goods,
      weight: request.weight,
      paymentMethod: 'cod',
      idempotencyKey: randomUUID(),
    });
    const quote = quoteOrder(request.userId, input);
    return {
      input,
      plan,
      quote,
      offer: {
        routeId: route.id,
        routeName: route.name,
        stationId: station.id,
        stationName: station.name,
        ...(pickupAddress ? { stationAddress: pickupAddress } : {}),
        destinationStationId: destinationStation.id,
        destinationStationName: destinationStation.name,
        ...(dropoffAddress ? { destinationStationAddress: dropoffAddress } : {}),
        bookingDate,
        amountCents: quote.quote.totalCents,
      },
    };
  }
  function createOrder(userId, input, prepared = null) {
      const requestHash = sha256(JSON.stringify(input));
      const existing = db
        .prepare('SELECT id,request_hash FROM orders WHERE user_id=? AND idempotency_key=?')
        .get(userId, input.idempotencyKey);
      if (existing) {
        if (existing.request_hash !== requestHash)
          fail(409, '此提交编号已用于其他订单，请刷新后重试', 'IDEMPOTENCY_CONFLICT');
        return { id: existing.id, created: false };
      }
      if (input.paymentMethod === 'online' && !demoMode)
        fail(503, '在线支付尚未接入，请选择运费到付', 'PAYMENT_NOT_CONFIGURED');
      const id = randomUUID();
      const { route, station, destinationStation, bookingDate, pickupTime } = prepared?.plan || resolveOrderPlan(input);
      const { coupon, quote, pricingSnapshot } = prepared?.quote || quoteOrder(userId, input);
      const status = input.paymentMethod === 'cod' ? 'pending_pickup' : 'pending_payment';
      const stamp = now();
      const waybillNo = `TA${shanghaiDate().replaceAll('-', '')}${randomBytes(5).toString('hex').toUpperCase()}`;
      db.prepare(
        'INSERT INTO orders(id,user_id,waybill_no,status,sender_json,recipient_json,goods,weight,service,remark,pickup_time,quote_json,amount_cents,insured_value,volume_json,payment_method,payment_status,idempotency_key,request_hash,coupon_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      ).run(
        id,
        userId,
        waybillNo,
        status,
        JSON.stringify(input.sender),
        JSON.stringify(input.recipient),
        input.goods,
        input.weight,
        input.service,
        input.remark,
        pickupTime,
        JSON.stringify(quote),
        quote.totalCents,
        input.insuredValue,
        input.volume ? JSON.stringify(input.volume) : null,
        input.paymentMethod,
        input.paymentMethod === 'cod' ? 'cod_due' : 'unpaid',
        input.idempotencyKey,
        requestHash,
        coupon?.rowId || null,
        stamp,
        stamp,
      );
      db.prepare(
        'UPDATE orders SET route_id=?,station_id=?,pickup_method=?,route_snapshot_json=?,station_snapshot_json=?,recipient_phone=? WHERE id=?',
      ).run(
        route.id,
        station.id,
        'station_dropoff',
        JSON.stringify({ ...routeForBooking(route), bookingDate, bookingSource: prepared ? 'shipping_request' : 'direct' }),
        JSON.stringify(station),
        input.recipient.phone,
        id,
      );
      db.prepare(
        'UPDATE orders SET destination_station_id=?,destination_station_snapshot_json=? WHERE id=?',
      ).run(destinationStation.id, JSON.stringify(destinationStation), id);
      registerFulfillment(db, id, quote.totalCents, pricingSnapshot, coupon);
      if (coupon)
        db.prepare('UPDATE coupons SET used_order_id=? WHERE id=? AND used_order_id IS NULL').run(
          id,
          coupon.rowId,
        );
      addEvent(
        id,
        status,
        input.paymentMethod === 'cod'
          ? `寄件预约成功，请到${station.name}交件，按线路班次发运，运费到付`
          : '寄件预约已创建，请完成体验付款后到寄件站交件',
        station.name,
      );
      audit(userId, 'create_order', id);
      return { id, created: true };
  }
  registerShippingRequests({ app, db, role, send, audit, stations, prepareShippingRequest, createOrder });
  app.post('/api/orders', role('customer'), (req, res) => {
    const input = parse(orderSchema, req.body);
    const { id, created } = transaction(db, () => createOrder(req.user.id, input));
    send(res, orderFromRow(orderRow(id)), created ? 201 : 200);
  });
  app.get('/api/orders/:id', auth, (req, res) =>
    send(res, orderFromRow(authorizedOrder(req, req.params.id), true, req.user)),
  );
  app.post('/api/orders/:id/recipient-account', role('customer'), (req, res) => {
    const { username } = parse(customerCredentials.pick({ username: true }), req.body);
    const order = transaction(db, () => {
      const row = authorizedOrder(req, req.params.id, true);
      const recipient = db.prepare("SELECT id FROM users WHERE username=? AND role='customer'")
        .get('customer/' + username.toLowerCase());
      if (!recipient) fail(404, '未找到这个收件账号，请向收件人核对账号名', 'RECIPIENT_ACCOUNT_NOT_FOUND');
      if (row.recipient_user_id === recipient.id) return row;
      db.prepare('UPDATE orders SET recipient_user_id=? WHERE id=?').run(recipient.id, row.id);
      db.prepare('UPDATE notifications SET is_read=0 WHERE order_id=?').run(row.id);
      audit(req.user.id, 'link_order_recipient', row.id, recipient.id);
      return orderRow(row.id);
    });
    send(res, orderFromRow(order, true, req.user));
  });
  app.post('/api/orders/:id/pay', role('customer'), (req, res) => {
    transaction(db, () => {
      const row = authorizedOrder(req, req.params.id, true);
      if (!demoMode) fail(503, '在线支付尚未接入，请联系运营人员', 'PAYMENT_NOT_CONFIGURED');
      if (row.status === 'pending_pickup' && row.payment_status === 'paid') return;
      if (row.status !== 'pending_payment') fail(409, '当前订单无法支付', 'INVALID_STATUS');
      db.prepare('UPDATE orders SET status=?,payment_status=?,updated_at=? WHERE id=?').run(
        'pending_pickup',
        'paid',
        now(),
        row.id,
      );
      addEvent(
        row.id,
        'pending_pickup',
        '体验支付成功（未发生真实扣款），请到寄件站交件',
        JSON.parse(row.sender_json).city,
      );
      audit(req.user.id, 'demo_payment', row.id);
    });
    send(res, orderFromRow(orderRow(req.params.id)));
  });
  app.post('/api/orders/:id/cancel', role('customer', 'admin'), (req, res) => {
    transaction(db, () => {
      const row = authorizedOrder(req, req.params.id, true);
      const { reason } = parse(
        z.object({ reason: z.string().trim().max(200).default('用户取消') }),
        req.body || {},
      );
      if (row.status === 'cancelled') return;
      if (!['pending_payment', 'pending_pickup'].includes(row.status))
        fail(409, '包裹已揽收，无法直接取消，请联系客服', 'INVALID_STATUS');
      if (row.payment_status === 'paid' && !demoMode)
        fail(503, '此订单需要人工退款，请联系运营人员处理', 'REFUND_NOT_CONFIGURED');
      const paymentStatus =
        row.payment_status === 'paid'
          ? 'refunded'
          : row.payment_status === 'cod_due'
            ? 'voided'
            : row.payment_status;
      db.prepare(
        'UPDATE orders SET status=?,payment_status=?,cancel_reason=?,updated_at=? WHERE id=?',
      ).run('cancelled', paymentStatus, reason, now(), row.id);
      if (row.coupon_id)
        db.prepare('UPDATE coupons SET used_order_id=NULL WHERE id=? AND used_order_id=?').run(
          row.coupon_id,
          row.id,
        );
      addEvent(
        row.id,
        'cancelled',
        `${reason || '用户取消'}${paymentStatus === 'refunded' ? '，体验付款已退回（未发生真实资金交易）' : ''}`,
      );
      audit(req.user.id, 'cancel_order', row.id, reason);
    });
    send(res, orderFromRow(orderRow(req.params.id)));
  });
  app.post('/api/orders/:id/events', role('admin', 'courier', 'station'), (req, res) => {
    const row = authorizedOrder(req, req.params.id, true);
    checkHandoverStation(req.user, row, req.body?.status);
    const input = parse(
      z.object({
        status: z.enum(['picked_up', 'in_transit', 'delivering', 'delivered']),
        description: z.string().trim().min(2).max(300),
        location: z.string().trim().max(80).default(''),
        codCollected: z.boolean().optional().default(false),
        ...eventFields,
      }),
      req.body,
    );
    const issue = transaction(db, () => {
      const current = authorizedOrder(req, row.id, true);
      checkHandoverStation(req.user, current, input.status);
      if (input.status === current.status) return null;
      if (NEXT_STATUS[current.status] !== input.status)
        fail(
          409,
          `当前为${STATUS_LABELS[current.status]}，不能直接变更为${STATUS_LABELS[input.status]}`,
          'INVALID_STATUS',
        );
      if (!current.courier_id && (input.status !== 'picked_up' || req.user.role === 'courier'))
        fail(409, '请先为订单分配运输员', 'COURIER_REQUIRED');
      const fulfillment = fulfillmentFor(db, current.id);
      const collecting = input.status === 'delivered' && current.payment_method === 'cod';
      if (collecting && !input.codCollected)
        fail(400, '请确认已收取到付运费后再签收', 'COD_NOT_COLLECTED');
      if (collecting && fulfillment && !input.paymentChannel)
        fail(400, '请填写到付运费的实收方式', 'COD_CHANNEL_REQUIRED');
      const station = current.station_snapshot_json ? JSON.parse(current.station_snapshot_json) : null;
      const destination = current.destination_station_snapshot_json
        ? JSON.parse(current.destination_station_snapshot_json)
        : null;
      const handoverStation = input.status === 'picked_up'
        ? station
        : ['delivering', 'delivered'].includes(input.status) ? destination : null;
      const location = handoverStation?.name || input.location;
      const stamp = now();
      let actualAmount;
      if (input.status === 'picked_up')
        actualAmount = weighOrder(db, fulfillment, current, input.actualWeight, stamp);
      if (input.status === 'delivered') {
        const invalidPickup = pickupError(db, fulfillment, current, input);
        if (invalidPickup) return invalidPickup;
        recordPickup(db, fulfillment, current, input, req.user, location, stamp);
      }
      db.prepare('UPDATE orders SET status=?,payment_status=?,updated_at=? WHERE id=?').run(
        input.status,
        collecting ? 'paid' : current.payment_status,
        stamp,
        current.id,
      );
      addEvent(
        current.id,
        input.status,
        input.description +
          (collecting ? '（到付运费已收取）' : '') +
          (actualAmount === undefined ? '' : `（已核重 ${input.actualWeight} 公斤，应收运费 ¥${(actualAmount / 100).toFixed(2)}${fulfillment.legacy_pricing ? '，按升级时运价' : ''}）`),
        location,
      );
      audit(req.user.id, 'update_logistics', current.id, JSON.stringify({
        status: input.status,
        stationId: handoverStation?.id || req.user.work_station_id || null,
        location,
        courierId: current.courier_id,
      }));
      return null;
    });
    if (issue) fail(...issue);
    send(res, orderFromRow(orderRow(row.id)));
  });

  app.get(
    '/api/tracking',
    rateLimit({
      windowMs: 10 * 60 * 1000,
      limit: 60,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: {
        error: { message: '查询过于频繁，请稍后再试', code: 'RATE_LIMITED' },
      },
    }),
    ...(demoMode ? [] : role('customer')),
    (req, res) => {
      const { waybillNo, phoneLast4 } = parse(
        z.object({
          waybillNo: z.string().trim().min(4).max(50).optional(),
          phoneLast4: z.string().regex(/^\d{4}$/, '请输入寄件人或收件人手机号后4位'),
        }),
        req.query,
      );
      const accessParams = demoMode
        ? []
        : [req.user.id, req.user.id, verifiedPhone(req.user)];
      const rows = db
        .prepare(
           `SELECT o.* FROM orders o
           WHERE (substr(json_extract(sender_json,'$.phone'),-4)=? OR substr(recipient_phone,-4)=?)
             ${demoMode ? '' : `AND (o.user_id=? OR ${RECIPIENT_ORDER_ACCESS})`}
             ${waybillNo ? 'AND waybill_no=?' : ''}
           ORDER BY created_at DESC,rowid DESC LIMIT 50`,
        )
        .all(phoneLast4, phoneLast4, ...accessParams, ...(waybillNo ? [waybillNo.toUpperCase()] : []));
      const redact = (address) => ({
        name: `${address.name.slice(0, 1)}**`,
        phone: `${address.phone.slice(0, 3)}****${address.phone.slice(-4)}`,
        province: address.province,
        city: address.city,
        district: address.district,
      });
      send(
        res,
        rows.map((row) => {
          const order = orderFromRow(row);
          return {
            ...(!demoMode ? {
              id: order.id,
              goods: order.goods,
              direction: row.user_id === req.user.id ? 'sent' : 'received',
            } : {}),
            waybillNo: order.waybillNo,
            status: order.status,
            statusLabel: order.statusLabel,
            sender: redact(order.sender),
            recipient: redact(order.recipient),
            service: order.service,
            stationSnapshot: order.stationSnapshot,
            destinationStationId: order.destinationStationId,
            destinationStationSnapshot: order.destinationStationSnapshot,
            events: order.events.map((event) => ({
              ...event,
              description:
                STATUS_LABELS[event.status] === event.title
                  ? {
                      pending_payment: '订单已创建',
                      pending_pickup: '请到寄件站交件',
                      picked_up: '站点已收件',
                      in_transit: '货物正在运输途中',
                      delivering: '货物已到目的站，等待领取',
                      delivered: '货物已签收',
                      exception: '运单异常，工作人员正在处理',
                      returning: '货物正在退回原寄件站',
                      returned: '货物已退回原寄件站',
                      lost: '遗失处理已结案，请查看运单或联系工作人员',
                      cancelled: '订单已取消',
                    }[event.status]
                  : '物流状态已更新',
            })),
            createdAt: order.createdAt,
          };
        }),
      );
    },
  );
  app.get('/api/stations', (req, res) => {
    const q = parse(z.string().max(50), req.query.q || '');
    send(
      res,
      stations().filter((station) => JSON.stringify(station).includes(q)),
    );
  });
  app.get('/api/routes', (req, res) => {
    const input = parse(
      z.object({
        origin: z.string().trim().max(80).default(''),
        destination: z.string().trim().max(80).default(''),
        q: z.string().trim().max(80).default(''),
      }),
      req.query,
    );
    const stationMap = new Map(stations().map((station) => [station.id, station]));
    const contains = (value, query) =>
      String(value || '')
        .toLowerCase()
        .includes(query.toLowerCase());
    send(
      res,
      routes().filter((route) => {
        if (!route.active || (input.q && !contains(JSON.stringify(routeForBooking(route)), input.q))) return false;
        const linkedStations = route.stops.filter((stop) => stop.stationId);
        if (
          linkedStations.length < 2 ||
          new Set(linkedStations.map((stop) => stop.stationId)).size !== linkedStations.length ||
          linkedStations.some((stop) => !stationMap.has(stop.stationId) || stationMap.get(stop.stationId).directoryOnly)
        ) return false;
        const origins = [],
          destinations = [];
        route.stops.forEach((stop, index) => {
          if (!stop.stationId) return;
          const station = stationMap.get(stop.stationId);
          const locationText = [
            stop.name,
            stop.address,
            station?.province,
            station?.city,
            station?.district,
          ]
            .filter(Boolean)
            .join(' ');
          if (
            !input.origin ||
            contains(locationText, input.origin) ||
            (index === 0 && contains(route.origin, input.origin))
          )
            origins.push(index);
          if (
            !input.destination ||
            contains(locationText, input.destination) ||
            (index === route.stops.length - 1 && contains(route.destination, input.destination))
          )
            destinations.push(index);
        });
        return origins.some((origin) => destinations.some((destination) => origin < destination));
      }).map((route) => ({ ...routeForBooking(route), bookingAvailability: bookingAvailability(route) })),
    );
  });
  registerVehicleTracking({ app, db, role, send, stations, clock: options.vehicleClock });
  app.get('/api/tickets', auth, (req, res) =>
    send(
      res,
      db
        .prepare('SELECT * FROM tickets WHERE user_id=? ORDER BY created_at DESC')
        .all(req.user.id)
        .map(ticketFromRow),
    ),
  );
  app.post('/api/tickets', auth, (req, res) => {
    const input = parse(
      z.object({
        orderId: z.string().max(80).optional().nullable(),
        type: z.string().trim().min(1).max(30),
        content: z.string().trim().min(5, '请至少填写5个字').max(1000),
        phone: z.string().regex(/^1[3-9]\d{9}$/, '请输入正确的手机号'),
      }),
      req.body,
    );
    if (input.orderId) authorizedOrder(req, input.orderId);
    const id = randomUUID(),
      stamp = now();
    db.prepare(
      'INSERT INTO tickets(id,user_id,order_id,type,content,phone,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)',
    ).run(
      id,
      req.user.id,
      input.orderId || null,
      input.type,
      input.content,
      input.phone,
      stamp,
      stamp,
    );
    send(res, ticketFromRow(db.prepare('SELECT * FROM tickets WHERE id=?').get(id)), 201);
  });

  registerOperations({app, db, role, authorizedOrder, addEvent, stations, audit, send, demoMode});
  app.get('/api/admin/dashboard', role('admin'), (_req, res) => {
    const dayStart = new Date(`${shanghaiDate()}T00:00:00+08:00`).toISOString();
    const dayEnd = new Date(Date.parse(dayStart) + 86400000).toISOString();
    const counts = db
      .prepare(
        `SELECT COUNT(*) AS totalOrders,
      SUM(CASE WHEN status='pending_pickup' THEN 1 ELSE 0 END) AS pendingPickup,
      SUM(CASE WHEN status IN ('picked_up','in_transit','delivering') THEN 1 ELSE 0 END) AS inTransit,
      SUM(CASE WHEN status='delivered' THEN 1 ELSE 0 END) AS delivered,
      SUM(CASE WHEN payment_status='paid' THEN amount_cents ELSE 0 END) AS totalRevenueCents,
      SUM(CASE WHEN created_at>=? AND created_at<? THEN 1 ELSE 0 END) AS ordersToday FROM orders`,
      )
      .get(dayStart, dayEnd);
    const recent = db
      .prepare(
        'SELECT o.*,u.name AS courier_name,u.phone AS courier_phone FROM orders o LEFT JOIN users u ON u.id=o.courier_id ORDER BY o.created_at DESC LIMIT 8',
      )
      .all();
    send(res, {
      ...Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, value || 0])),
      recentOrders: recent.map((row) => orderFromRow(row, false)),
    });
  });
  app.get('/api/admin/cod-collections', role('admin'), (req, res) => {
    const input = parse(z.object({
      date: z.iso.date().default(shanghaiDate()),
      page: z.coerce.number().int().min(1).max(1000000).default(1),
    }), req.query);
    send(res, collectionReport(db, input.date, input.page, 50));
  });
  app.get('/api/admin/couriers', role('admin'), (_req, res) =>
    send(
      res,
      db.prepare("SELECT * FROM users WHERE role='courier' ORDER BY name").all().map(publicUser),
    ),
  );
  app.post('/api/admin/couriers', role('admin'), (req, res) => {
    const input = parse(
      z.object({
        username: z
          .string()
          .trim()
          .regex(/^[a-zA-Z0-9_-]{3,40}$/),
        password: z.string().min(12).max(200),
        name: z.string().trim().min(1).max(30),
        phone: z.union([z.literal(''), z.string().regex(/^1[3-9]\d{9}$/)]).default(''),
      }),
      req.body,
    );
    const id = randomUUID();
    transaction(db, () => {
      assertStaffUsernameAvailable(db, input.username, 'USERNAME_EXISTS');
      db.prepare(
        'INSERT INTO users(id,username,password_hash,name,phone,role,created_at) VALUES (?,?,?,?,?,?,?)',
      ).run(id, input.username, hashPassword(input.password), input.name, input.phone, 'courier', now());
      audit(req.user.id, 'create_courier', id);
    });
    send(res, publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(id)), 201);
  });
  app.post('/api/admin/orders/:id/assign', role('admin'), (req, res) => {
    const { courierId } = parse(z.object({ courierId: z.string().min(1).max(80) }), req.body);
    const courier = db.prepare("SELECT * FROM users WHERE id=? AND role='courier'").get(courierId);
    if (!courier) fail(400, '快递员不存在', 'COURIER_NOT_FOUND');
    transaction(db, () => {
      const row = orderRow(req.params.id);
      if (!['pending_pickup', 'picked_up', 'in_transit', 'delivering', 'exception', 'returning'].includes(row.status))
        fail(409, '当前订单无法分配运输员', 'INVALID_STATUS');
      if (row.courier_id === courierId) return;
      db.prepare('UPDATE orders SET courier_id=?,updated_at=? WHERE id=?').run(
        courierId,
        now(),
        row.id,
      );
      addEvent(
        row.id,
        row.status,
        row.courier_id
          ? `运输任务已改派给${courier.name}，请工作人员线下交接包裹`
          : `已分配承运司机${courier.name}`,
        row.status === 'pending_pickup' ? JSON.parse(row.sender_json).city : '',
        false,
      );
      audit(req.user.id, 'assign_courier', row.id, JSON.stringify({
        courierId,
        previousCourierId: row.courier_id,
        status: row.status,
      }));
    });
    send(res, orderFromRow(orderRow(req.params.id)));
  });
  app.get('/api/admin/tickets', role('admin'), (_req, res) =>
    send(
      res,
      db
        .prepare('SELECT * FROM tickets ORDER BY created_at DESC LIMIT 300')
        .all()
        .map(ticketFromRow),
    ),
  );
  app.patch('/api/admin/tickets/:id', role('admin'), (req, res) => {
    const { status, reply } = parse(
      z.object({
        status: z.enum(['open', 'processing', 'resolved']),
        reply: z.string().trim().min(2).max(1000),
      }),
      req.body,
    );
    const old = db.prepare('SELECT id FROM tickets WHERE id=?').get(req.params.id);
    if (!old) fail(404, '工单不存在', 'NOT_FOUND');
    db.prepare('UPDATE tickets SET status=?,reply=?,updated_at=? WHERE id=?').run(
      status,
      reply,
      now(),
      req.params.id,
    );
    audit(req.user.id, 'reply_ticket', req.params.id, status);
    send(res, ticketFromRow(db.prepare('SELECT * FROM tickets WHERE id=?').get(req.params.id)));
  });
  app.get('/api/admin/pricing', role('admin'), (_req, res) => send(res, pricing()));
  app.put('/api/admin/pricing', role('admin'), (req, res) => {
    const data = parse(pricingSchema, req.body);
    transaction(db, () => {
      db.prepare("UPDATE settings SET value=? WHERE key='pricing'").run(JSON.stringify(data));
      audit(req.user.id, 'update_pricing', '', JSON.stringify(data));
    });
    send(res, data);
  });
  app.get('/api/banners', (_req, res) =>
    send(
      res,
      banners().filter((banner) => banner.active),
    ),
  );
  function cleanBannerImages() {
    try {
      transaction(db, () => pruneBannerImages(bannerImageDirectory, banners()));
    } catch (error) {
      if (environment !== 'test') console.error('[banner cleanup]', error.message);
    }
  }
  app.get('/api/admin/banners', role('admin'), (req, res) => sendCatalog(req, res, banners()));
  app.put('/api/admin/banners', role('admin'), (req, res) => {
    const { revision, items } = catalogUpdate(req, bannerListSchema);
    transaction(db, () => {
      verifyCatalogRevision(revision, banners());
      for (const banner of items) {
        if (
          LOCAL_BANNER_IMAGE.test(banner.imageUrl) &&
          !existsSync(join(bannerImageDirectory, basename(banner.imageUrl)))
        )
          fail(400, '本地图片不存在，请重新上传后再保存', 'BANNER_IMAGE_NOT_FOUND');
      }
      db.prepare(
        'INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
      ).run('banners', JSON.stringify(items));
      audit(req.user.id, 'update_banners', '', `${items.length}张广告`);
    });
    cleanBannerImages();
    send(res, catalogSnapshot(banners()));
  });
  app.post('/api/admin/banner-images', role('admin'), express.json({ limit: '3mb' }), (req, res) => {
    const result = saveBannerImage(req.body?.base64, bannerImageDirectory);
    audit(req.user.id, 'upload_banner_image', result.imageUrl);
    send(res, result, 201);
  });
  app.get('/api/admin/stations', role('admin'), (req, res) => {
    sendCatalog(req, res, stations());
  });
  app.put('/api/admin/stations', role('admin'), express.json({ limit: '16mb' }), (req, res) => {
    const { revision, items } = catalogUpdate(req, uniqueItems(stationSchema, 2000));
    transaction(db, () => {
      const current = stations();
      verifyCatalogRevision(revision, current);
      const nextOnlineStations = new Map(
        items.filter((station) => !station.directoryOnly).map((station) => [station.id, station]),
      );
      for (const route of routes()) {
        for (const stop of route.stops) {
          if (!stop.stationId) continue;
          const station = nextOnlineStations.get(stop.stationId);
          if (
            !station ||
            (!demoMode && route.active && route.bookingMode === 'fixed' && (!station.contactName || !station.phone))
          )
            fail(409, `网点“${stop.name}”仍关联线路“${route.name}”。请先调整线路及其网点关联。`, 'STATION_IN_USE');
        }
      }
      const activeAccounts = db.prepare(
        "SELECT work_station_id FROM users WHERE role='station' AND station_enabled=1",
      ).all();
      const assigned = activeAccounts.find(({ work_station_id: stationId }) => !nextOnlineStations.has(stationId));
      if (assigned)
        fail(409, '该网点仍有启用中的站点工作人员。请先停用或调岗对应账号。', 'STATION_ACCOUNT_IN_USE');
      db.prepare(
        'INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
      ).run('stations', JSON.stringify(items));
      audit(req.user.id, 'update_stations');
    });
    send(res, catalogSnapshot(items));
  });
  app.get('/api/admin/routes', role('admin'), (req, res) => sendCatalog(req, res, routes()));
  app.put('/api/admin/routes', role('admin'), express.json({ limit: '8mb' }), (req, res) => {
    const { revision, items } = catalogUpdate(req, uniqueItems(routeSchema));
    transaction(db, () => {
      verifyCatalogRevision(revision, routes());
      const knownStations = new Map(stations().map((station) => [station.id, station]));
      const knownCouriers = new Set(
        db.prepare("SELECT id FROM users WHERE role='courier'").all().map(({ id }) => id),
      );
      for (const route of items) {
        if (route.trackingCourierId && (!knownCouriers.has(route.trackingCourierId) || !route.vehicleNo))
          fail(400, '开启车辆定位需要填写车牌并绑定有效的运输员账号', 'VEHICLE_TRACKING_CONFIG_INVALID');
        const linkedIds = route.stops.map((stop) => stop.stationId).filter(Boolean);
        if (route.active && linkedIds.length < 2)
          fail(400, '启用线路至少要按顺序关联寄件站和收货站', 'ROUTE_STATION_REQUIRED');
        if (new Set(linkedIds).size !== linkedIds.length)
          fail(
            400,
            '同一个网点不能在线路里重复关联。往返运输可分别建立两条线路。',
            'ROUTE_STATION_REPEATED',
          );
        const linkedStations = linkedIds.map((id) => knownStations.get(id));
        if (linkedStations.some((station) => !station))
          fail(400, '线路引用的站点不存在，请先创建站点', 'STATION_NOT_FOUND');
        if (linkedStations.some((station) => station.directoryOnly))
          fail(
            400,
            '仅供电话联系的目录站点尚未接入本系统，不能关联运输线路',
            'STATION_DIRECTORY_ONLY',
          );
        if (
          !demoMode && route.active && route.bookingMode === 'fixed' &&
          (
            !route.driverName ||
            !route.driverPhone ||
            !route.vehicleNo ||
            [...route.stops, ...linkedStations].some((stop) => !stop.contactName || !stop.phone)
          )
        )
          fail(
            400,
            '正式运行线路必须配置真实司机、车牌及所有站点联系人和联系电话',
            'ROUTE_CONTACT_REQUIRED',
          );
        if (route.active && !validRouteTimes(route, demoMode))
          fail(
            400,
            `线路“${route.name}”的班次或时间不完整。请填写有效发车、到站时间，交件截止须早于或等于发车时间。`,
            'ROUTE_SCHEDULE_INVALID',
          );
      }
      db.prepare('DELETE FROM routes').run();
      for (const route of items)
        db.prepare('INSERT INTO routes(id,data_json,active) VALUES (?,?,?)').run(
          route.id,
          JSON.stringify(route),
          route.active ? 1 : 0,
        );
      db.exec(`
        DELETE FROM vehicle_locations WHERE NOT EXISTS (
          SELECT 1 FROM routes WHERE id=vehicle_locations.route_id AND active=1
          AND json_extract(data_json, '$.trackingCourierId')=vehicle_locations.courier_id
          AND json_extract(data_json, '$.vehicleNo')=vehicle_locations.vehicle_no
        )
      `);
      audit(req.user.id, 'update_routes', '', `${items.length}条线路`);
    });
    send(res, catalogSnapshot(routes()));
  });
  cleanBannerImages();
  const bannerCleanupTimer = setInterval(cleanBannerImages, 60 * 60 * 1000);
  bannerCleanupTimer.unref();
  const notificationOutboxSelect = `
    SELECT q.id,q.notification_id AS notificationId,q.order_id AS orderId,
           o.waybill_no AS waybillNo,q.status,q.attempts,q.provider_code AS providerCode,
           q.last_error AS lastError,q.created_at AS createdAt,q.updated_at AS updatedAt,
           q.template_id AS templateId,n.event_status AS eventStatus,o.status AS orderStatus
    FROM notification_outbox q
    JOIN notifications n ON n.id=q.notification_id
    JOIN orders o ON o.id=q.order_id`;
  const mayRetryWechat = (row) =>
    Boolean(wechat.enabled && row &&
      row.status === 'failed' && row.attempts === WECHAT_SEND_ATTEMPTS &&
      row.templateId === wechat.templateId && row.eventStatus === 'delivering' &&
      row.orderStatus === 'delivering' && WECHAT_RETRY_CODES.has(row.providerCode));
  app.get('/api/admin/notification-outbox', role('admin'), (_req, res) => {
    const rows = db.prepare(`${notificationOutboxSelect} ORDER BY q.created_at DESC,q.rowid DESC LIMIT 200`).all();
    send(res, rows.map(({ templateId, eventStatus, orderStatus, ...row }) => ({
      ...row,
      canRetry: mayRetryWechat({ ...row, templateId, eventStatus, orderStatus }),
    })));
  });
  app.post('/api/admin/notification-outbox/:id/retry', role('admin'), (req, res) => {
    transaction(db, () => {
      const row = db.prepare(`${notificationOutboxSelect} WHERE q.id=?`).get(req.params.id);
      if (!row) fail(404, '没有找到这条微信提醒', 'NOT_FOUND');
      if (!mayRetryWechat(row)) fail(409, '当前发送记录无法重试', 'WECHAT_RETRY_NOT_AVAILABLE');
      db.prepare(
        "UPDATE notification_outbox SET status='pending',next_attempt_at=0,updated_at=? WHERE id=?",
      ).run(now(), row.id);
      audit(req.user.id, 'retry_wechat_notification', row.id, row.orderId);
    });
    setImmediate(() => drainOutbox().catch(() => {}));
    send(res, { status: 'pending' });
  });
  app.get('/api/admin/audit', role('admin'), (_req, res) =>
    send(
      res,
      db
        .prepare(
          'SELECT id,actor_id AS actorId,action,target_id AS targetId,detail,created_at AS createdAt FROM audit ORDER BY id DESC LIMIT 200',
        )
        .all(),
    ),
  );

  app.use('/api', (_req, _res) => fail(404, '接口不存在', 'NOT_FOUND'));
  app.use(
    '/uploads/ads',
    express.static(bannerImageDirectory, {
      index: false,
      dotfiles: 'deny',
      maxAge: '30d',
      immutable: true,
      setHeaders(res) {
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      },
    }),
    (_req, _res) => fail(404, '图片不存在', 'NOT_FOUND'),
  );
  const webRoot = options.webRoot || resolve('dist/build/h5');
  if (existsSync(webRoot)) {
    app.use(express.static(webRoot, { index: 'index.html' }));
    app.use((req, res, next) =>
      req.method === 'GET' && !req.path.includes('.')
        ? res.sendFile(resolve(webRoot, 'index.html'))
        : next(),
    );
  }
  app.use((err, _req, res, _next) => {
    if (err instanceof AppError)
      return res.status(err.status).json({ error: { message: err.message, code: err.code } });
    if (err.type === 'entity.parse.failed')
      return res.status(400).json({
        error: { message: '请求数据不是有效的JSON', code: 'INVALID_JSON' },
      });
    if (err.type === 'entity.too.large')
      return res.status(413).json({
        error: { message: '请求数据过大', code: 'PAYLOAD_TOO_LARGE' },
      });
    if (environment !== 'test') console.error('[server]', err.message);
    res.status(500).json({
      error: {
        message: '服务暂时不可用，请稍后重试',
        code: 'INTERNAL_ERROR',
      },
    });
  });
  app.locals.db = db;
  app.locals.drainOutbox = drainOutbox;
  app.locals.close = () => {
    stopped = true;
    clearInterval(outboxTimer);
    clearInterval(bannerCleanupTimer);
    db.close();
  };
  return app;
}
