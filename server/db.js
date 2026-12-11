import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DEFAULT_PRICING, STATUS_LABELS } from './domain.js';
import { DEMO_ROUTES, DEMO_STATIONS } from './network.js';
import { migrateFulfillments } from './fulfillment.js';

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}
export function verifyPassword(password, encoded) {
  if (!encoded || typeof password !== 'string') return false;
  const [salt, digest] = encoded.split(':');
  const expected = Buffer.from(digest, 'hex');
  const actual = scryptSync(password, salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
export function openDatabase(dbPath, { demoMode = false, adminUsername, adminPassword } = {}) {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT UNIQUE, password_hash TEXT, openid TEXT UNIQUE, name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', role TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS staff_applications (
      id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT,
      role TEXT NOT NULL CHECK(role IN ('courier','station')), name TEXT NOT NULL, phone TEXT NOT NULL,
      station_id TEXT, station_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')) DEFAULT 'pending',
      reason TEXT NOT NULL DEFAULT '', revision INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, reviewed_at TEXT,
      reviewed_by TEXT REFERENCES users(id), user_id TEXT UNIQUE REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS addresses (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL, phone TEXT NOT NULL, province TEXT NOT NULL, city TEXT NOT NULL, district TEXT NOT NULL, detail TEXT NOT NULL, is_default INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), waybill_no TEXT UNIQUE NOT NULL, status TEXT NOT NULL, sender_json TEXT NOT NULL, recipient_json TEXT NOT NULL, goods TEXT NOT NULL, weight REAL NOT NULL, service TEXT NOT NULL, remark TEXT NOT NULL, pickup_time TEXT NOT NULL, quote_json TEXT NOT NULL, amount_cents INTEGER NOT NULL, insured_value REAL NOT NULL DEFAULT 0, volume_json TEXT, payment_method TEXT NOT NULL, payment_status TEXT NOT NULL, courier_id TEXT REFERENCES users(id), idempotency_key TEXT NOT NULL, request_hash TEXT NOT NULL DEFAULT '', coupon_id TEXT, cancel_reason TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(user_id,idempotency_key));
    CREATE TABLE IF NOT EXISTS shipping_requests (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), idempotency_key TEXT NOT NULL,
      form_json TEXT NOT NULL, requested_station_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','offered','declined','cancelled','booked')),
      revision INTEGER NOT NULL DEFAULT 1, offer_json TEXT, reason TEXT NOT NULL DEFAULT '',
      order_id TEXT UNIQUE REFERENCES orders(id), created_at TEXT NOT NULL,
      UNIQUE(user_id,idempotency_key)
    );
    CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), status TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, location TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS order_fulfillment (order_id TEXT PRIMARY KEY REFERENCES orders(id), estimated_amount_cents INTEGER NOT NULL, pricing_json TEXT NOT NULL, coupon_json TEXT, pickup_code TEXT NOT NULL, legacy_pricing INTEGER NOT NULL DEFAULT 0, failed_pickup_checks INTEGER NOT NULL DEFAULT 0, pickup_blocked_until INTEGER NOT NULL DEFAULT 0, actual_weight REAL, weighed_at TEXT, receipt_json TEXT, collected_at TEXT);
    CREATE TABLE IF NOT EXISTS coupons (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), code TEXT NOT NULL, title TEXT NOT NULL, discount_cents INTEGER NOT NULL, min_spend_cents INTEGER NOT NULL, expires_at TEXT NOT NULL, used_order_id TEXT, UNIQUE(user_id,code));
    CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), order_id TEXT REFERENCES orders(id), type TEXT NOT NULL, content TEXT NOT NULL, phone TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', reply TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id TEXT, action TEXT NOT NULL, target_id TEXT, detail TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS routes (id TEXT PRIMARY KEY, data_json TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, target_phone TEXT NOT NULL, order_id TEXT NOT NULL REFERENCES orders(id), title TEXT NOT NULL, content TEXT NOT NULL, event_status TEXT NOT NULL DEFAULT '', is_read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS subscription_consents (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), template_id TEXT NOT NULL, order_id TEXT REFERENCES orders(id), consumed_at TEXT, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS notification_outbox (id TEXT PRIMARY KEY, notification_id TEXT NOT NULL REFERENCES notifications(id), user_id TEXT NOT NULL REFERENCES users(id), order_id TEXT NOT NULL REFERENCES orders(id), openid TEXT NOT NULL, template_id TEXT NOT NULL, payload_json TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, provider_code TEXT, last_error TEXT, next_attempt_at INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(notification_id,user_id));
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id,created_at);
    CREATE INDEX IF NOT EXISTS idx_users_username_nocase ON users(username COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_staff_applications_status ON staff_applications(status,updated_at DESC,id DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_courier ON orders(courier_id,status);
    CREATE INDEX IF NOT EXISTS idx_shipping_requests_user ON shipping_requests(user_id,created_at DESC,id DESC);
    CREATE INDEX IF NOT EXISTS idx_shipping_requests_status ON shipping_requests(status,created_at DESC,id DESC);
    CREATE INDEX IF NOT EXISTS idx_events_order ON events(order_id,created_at);
    CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_notifications_phone ON notifications(target_phone,created_at);
    CREATE INDEX IF NOT EXISTS idx_consents_user ON subscription_consents(user_id,template_id,consumed_at);
    CREATE INDEX IF NOT EXISTS idx_outbox_status ON notification_outbox(status,next_attempt_at);
  `);
  const columns = new Set(
    db
      .prepare('PRAGMA table_info(orders)')
      .all()
      .map((column) => column.name),
  );
  if (!columns.has('insured_value'))
    db.exec('ALTER TABLE orders ADD COLUMN insured_value REAL NOT NULL DEFAULT 0');
  if (!columns.has('volume_json')) db.exec('ALTER TABLE orders ADD COLUMN volume_json TEXT');
  const orderColumns = {
    route_id: 'TEXT',
    station_id: 'TEXT',
    pickup_method: "TEXT NOT NULL DEFAULT 'station_dropoff'",
    route_snapshot_json: 'TEXT',
    station_snapshot_json: 'TEXT',
    destination_station_id: 'TEXT',
    destination_station_snapshot_json: 'TEXT',
    recipient_phone: "TEXT NOT NULL DEFAULT ''",
    recipient_user_id: 'TEXT REFERENCES users(id)',
  };
  for (const [name, type] of Object.entries(orderColumns))
    if (!columns.has(name)) db.exec(`ALTER TABLE orders ADD COLUMN ${name} ${type}`);
  if (
    !db
      .prepare('PRAGMA table_info(users)')
      .all()
      .some((column) => column.name === 'phone_verified')
  )
    db.exec('ALTER TABLE users ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0');
  if (!db.prepare('PRAGMA table_info(notifications)').all().some((column) => column.name === 'event_status')) {
    transaction(db, () => {
      db.exec("ALTER TABLE notifications ADD COLUMN event_status TEXT NOT NULL DEFAULT ''");
      db.exec("UPDATE notifications SET event_status='delivering' WHERE title='货物到站待取'");
    });
  }
  db.exec(
    "UPDATE orders SET recipient_phone=json_extract(recipient_json,'$.phone') WHERE recipient_phone=''; CREATE INDEX IF NOT EXISTS idx_orders_recipient ON orders(recipient_phone,created_at)",
  );
  db.exec('CREATE INDEX IF NOT EXISTS idx_orders_recipient_user ON orders(recipient_user_id,created_at)');
  const hasDemoData = Boolean(
    db.prepare("SELECT value FROM settings WHERE key='demo_seeded'").get(),
  );
  if (!demoMode && hasDemoData) {
    db.close();
    throw new Error('正式模式不能使用体验数据库，请为 DB_PATH 指定新的独立数据库文件');
  }
  if (
    demoMode &&
    !hasDemoData &&
    db.prepare('SELECT COUNT(*) AS count FROM users').get().count > 0
  ) {
    db.close();
    throw new Error('不能向正式数据库注入体验数据，请为 DB_PATH 指定独立体验数据库文件');
  }
  db.prepare('INSERT OR IGNORE INTO settings(key,value) VALUES (?,?)').run(
    'pricing',
    JSON.stringify(DEFAULT_PRICING),
  );
  if (demoMode) {
    seedDemo(db);
    seedRuralDemo(db);
  } else if (!db.prepare("SELECT id FROM users WHERE role='admin' LIMIT 1").get()) {
    if (!adminUsername || !adminPassword || adminPassword.length < 12)
      throw new Error('首次正式启动需配置 ADMIN_USERNAME 与至少12位的 ADMIN_PASSWORD');
    db.prepare(
      'INSERT INTO users(id,username,password_hash,name,phone,role,created_at) VALUES (?,?,?,?,?,?,?)',
    ).run(
      'admin',
      adminUsername,
      hashPassword(adminPassword),
      '运营管理员',
      '',
      'admin',
      new Date().toISOString(),
    );
  }
  migrateDestinationSnapshots(db);
  transaction(db, () => migrateFulfillments(db));
  return db;
}

function migrateDestinationSnapshots(db) {
  const configured = db.prepare("SELECT value FROM settings WHERE key='stations'").get();
  const stationMap = new Map(
    (configured ? JSON.parse(configured.value) : []).map((station) => [station.id, station]),
  );
  const pending = db
    .prepare(
      'SELECT id,station_id,route_snapshot_json FROM orders WHERE destination_station_id IS NULL AND route_snapshot_json IS NOT NULL',
    )
    .all();
  if (!pending.length) return;
  transaction(db, () => {
    for (const row of pending) {
      const route = JSON.parse(row.route_snapshot_json);
      const originIndex = route.stops.findIndex((stop) => stop.stationId === row.station_id);
      const stop = route.stops
        .slice(originIndex + 1)
        .findLast((item) => item.stationId && stationMap.has(item.stationId));
      if (!stop) continue;
      const station = stationMap.get(stop.stationId);
      db.prepare(
        'UPDATE orders SET destination_station_id=?,destination_station_snapshot_json=? WHERE id=?',
      ).run(station.id, JSON.stringify(station), row.id);
    }
  });
}

export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
export const now = () => new Date().toISOString();
export const demoSender = {
  name: '林晓',
  phone: '13800138000',
  province: '山东省',
  city: '菏泽市',
  district: '曹县',
  detail: '体验账号示例地址，非真实营业地址',
  isDefault: true,
};
export const demoRecipient = {
  name: '陈先生',
  phone: '13900139000',
  province: '山东省',
  city: '菏泽市',
  district: '牡丹区',
  detail: '体验账号示例地址，非真实营业地址',
  isDefault: false,
};
function seedRuralDemo(db) {
  if (db.prepare("SELECT value FROM settings WHERE key='rural_seeded'").get()) {
    db.prepare("UPDATE events SET title=? WHERE status='delivering' AND title='派送中'").run(
      STATUS_LABELS.delivering,
    );
    db.prepare(
      "UPDATE events SET description='货物已到目的站，等待收件人到站领取' WHERE id LIKE 'demo-order-%' AND status='delivering'",
    ).run();
    return;
  }
  transaction(db, () => {
    db.prepare(
      'INSERT OR IGNORE INTO users(id,username,password_hash,name,phone,role,created_at,phone_verified) VALUES (?,?,?,?,?,?,?,1)',
    ).run(
      'demo-recipient',
      'recipient',
      hashPassword('DemoRecipient123!'),
      '陈先生',
      '13900139000',
      'customer',
      now(),
    );
    db.prepare("UPDATE users SET phone_verified=1 WHERE id LIKE 'demo-%'").run();
    db.prepare(
      'INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
    ).run('stations', JSON.stringify(DEMO_STATIONS));
    for (const [index, route] of DEMO_ROUTES.entries())
      db.prepare('INSERT OR IGNORE INTO routes(id,data_json,active) VALUES (?,?,?)').run(
        route.id,
        JSON.stringify({
          ...route,
          vehicleNo: `示例车辆 ${index + 1}`,
          trackingCourierId: index === 0 ? 'demo-courier' : 'demo-courier-2',
        }),
        route.active ? 1 : 0,
      );
    const ruralSender = { ...demoSender };
    const ruralRecipient = { ...demoRecipient };
    db.prepare('UPDATE addresses SET city=?,district=?,detail=? WHERE id=?').run(
      ruralSender.city,
      ruralSender.district,
      ruralSender.detail,
      'demo-address-1',
    );
    db.prepare('UPDATE addresses SET province=?,city=?,district=?,detail=? WHERE id=?').run(
      ruralRecipient.province,
      ruralRecipient.city,
      ruralRecipient.district,
      ruralRecipient.detail,
      'demo-address-2',
    );
    db.prepare(
      "UPDATE orders SET route_id=?,station_id=?,route_snapshot_json=?,station_snapshot_json=?,sender_json=?,recipient_json=?,recipient_phone=?,pickup_time=? WHERE id LIKE 'demo-order-%'",
    ).run(
      DEMO_ROUTES[0].id,
      DEMO_STATIONS[0].id,
      JSON.stringify(DEMO_ROUTES[0]),
      JSON.stringify(DEMO_STATIONS[0]),
      JSON.stringify(ruralSender),
      JSON.stringify(ruralRecipient),
      ruralRecipient.phone,
      '请按运营确认的班次到曹县寄件点交件',
    );
    db.prepare("UPDATE events SET title=? WHERE status='pending_pickup'").run(
      STATUS_LABELS.pending_pickup,
    );
    db.prepare("UPDATE events SET title=? WHERE status='picked_up'").run(STATUS_LABELS.picked_up);
    db.prepare(
      "UPDATE events SET title=?,description='货物已到目的站，等待收件人到站领取' WHERE status='delivering'",
    ).run(STATUS_LABELS.delivering);
    db.prepare(
      "UPDATE events SET description='寄件预约成功，请按班次到寄件站交件',location='曹县' WHERE status='pending_pickup'",
    ).run();
    for (const order of db
      .prepare("SELECT id,waybill_no,status,created_at FROM orders WHERE id LIKE 'demo-order-%'")
      .all()) {
      db.prepare(
        'INSERT OR IGNORE INTO notifications(id,target_phone,order_id,title,content,created_at) VALUES (?,?,?,?,?,?)',
      ).run(
        `seed-notification-${order.id}`,
        ruralRecipient.phone,
        order.id,
        `您有一件${STATUS_LABELS[order.status]}的货物`,
        `运单${order.waybill_no}，曹县至牡丹城区示例线路，请查看物流进度。`,
        order.created_at,
      );
    }
    db.prepare('INSERT INTO settings(key,value) VALUES (?,?)').run('rural_seeded', 'true');
  });
}
function seedDemo(db) {
  if (db.prepare("SELECT value FROM settings WHERE key='demo_seeded'").get()) return;
  transaction(db, () => {
    const stamp = now();
    const insertUser = db.prepare(
      'INSERT OR IGNORE INTO users(id,username,password_hash,name,phone,role,created_at) VALUES (?,?,?,?,?,?,?)',
    );
    insertUser.run(
      'demo-customer',
      'customer',
      hashPassword('DemoCustomer123!'),
      '林晓',
      '13800138000',
      'customer',
      stamp,
    );
    insertUser.run(
      'demo-courier',
      'courier',
      hashPassword('DemoCourier123!'),
      '示例承运司机',
      '',
      'courier',
      stamp,
    );
    insertUser.run(
      'demo-admin',
      'admin',
      hashPassword('DemoAdmin123!'),
      '运营管理员',
      '13600136000',
      'admin',
      stamp,
    );
    insertUser.run(
      'demo-courier-2',
      'courier2',
      hashPassword('DemoCourier234!'),
      '示例承运司机二',
      '',
      'courier',
      stamp,
    );
    const insertAddress = db.prepare(
      'INSERT INTO addresses(id,user_id,name,phone,province,city,district,detail,is_default) VALUES (?,?,?,?,?,?,?,?,?)',
    );
    [demoSender, demoRecipient].forEach((a, i) =>
      insertAddress.run(
        `demo-address-${i + 1}`,
        'demo-customer',
        a.name,
        a.phone,
        a.province,
        a.city,
        a.district,
        a.detail,
        a.isDefault ? 1 : 0,
      ),
    );
    const cases = [
      { status: 'in_transit', day: 0, recipient: demoRecipient, paid: true },
      {
        status: 'pending_pickup',
        day: 0,
        recipient: { ...demoRecipient, name: '王女士' },
        paid: true,
      },
      {
        status: 'delivered',
        day: 2,
        recipient: { ...demoRecipient, name: '周女士' },
        paid: true,
      },
      {
        status: 'pending_payment',
        day: 0,
        recipient: { ...demoRecipient, name: '赵先生' },
        paid: false,
      },
    ];
    const orderInsert = db.prepare(
      'INSERT INTO orders(id,user_id,waybill_no,status,sender_json,recipient_json,goods,weight,service,remark,pickup_time,quote_json,amount_cents,payment_method,payment_status,courier_id,idempotency_key,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    );
    cases.forEach((item, i) => {
      const id = `demo-order-${i + 1}`;
      const createdAt = new Date(Date.now() - item.day * 86400000 - 3600000 * 4).toISOString();
      const quote = {
        baseCents: item.recipient.province === demoSender.province ? 1200 : 1800,
        extraCents: 0,
        insuranceCents: 0,
        discountCents: 0,
        totalCents: item.recipient.province === demoSender.province ? 1200 : 1800,
        chargeableWeight: 1,
        volumeWeight: 0,
        eta: '预计2–3天送达',
        service: 'standard',
      };
      orderInsert.run(
        id,
        'demo-customer',
        `TA20261026000${i + 1}`,
        item.status,
        JSON.stringify(demoSender),
        JSON.stringify(item.recipient),
        ['生活用品', '文件资料', '数码配件', '服饰鞋包'][i],
        1,
        'standard',
        '',
        '今天 14:00–16:00',
        JSON.stringify(quote),
        quote.totalCents,
        'online',
        item.paid ? 'paid' : 'unpaid',
        item.status === 'pending_payment' ? null : 'demo-courier',
        `seed-${i}`,
        createdAt,
        stamp,
      );
      const sequence = [
        'pending_payment',
        ...(item.paid ? ['pending_pickup'] : []),
        ...(['in_transit', 'delivered'].includes(item.status) ? ['picked_up', 'in_transit'] : []),
        ...(item.status === 'delivered' ? ['delivering', 'delivered'] : []),
      ];
      sequence.forEach((status, j) => {
        const descriptions = {
          pending_payment: '寄件订单已创建，请完成体验付款',
          pending_pickup: '寄件登记成功，请到寄件站交件',
          picked_up: '站点已收件，货物等待装车发运',
          in_transit: '车辆已从曹县发车，货物正在运往目的站',
          delivering: '货物已到目的站，等待收件人领取',
          delivered: '收件人已签收，感谢您的信任',
        };
        db.prepare(
          'INSERT INTO events(id,order_id,status,title,description,location,created_at) VALUES (?,?,?,?,?,?,?)',
        ).run(
          `${id}-event-${j}`,
          id,
          status,
          STATUS_LABELS[status],
          descriptions[status],
          j > 3 ? '牡丹区' : '曹县',
          new Date(Date.parse(createdAt) + j * 1800000).toISOString(),
        );
      });
    });
    db.prepare(
      'INSERT INTO coupons(id,user_id,code,title,discount_cents,min_spend_cents,expires_at) VALUES (?,?,?,?,?,?,?)',
    ).run(
      'coupon-demo-new',
      'demo-customer',
      'WELCOME5',
      '新客寄件礼',
      500,
      1200,
      new Date(Date.now() + 30 * 86400000).toISOString(),
    );
    db.prepare(
      'INSERT INTO coupons(id,user_id,code,title,discount_cents,min_spend_cents,expires_at) VALUES (?,?,?,?,?,?,?)',
    ).run(
      'coupon-demo-heavy',
      'demo-customer',
      'SHIP10',
      '大件寄送优惠',
      1000,
      5000,
      new Date(Date.now() + 60 * 86400000).toISOString(),
    );
    db.prepare('INSERT INTO settings(key,value) VALUES (?,?)').run('demo_seeded', 'true');
  });
}
