import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createApp } from '../app.js';
import { hashPassword, demoSender, demoRecipient } from '../db.js';
import { calculateQuote } from '../domain.js';
import { DEMO_ROUTES, DEMO_STATIONS } from '../network.js';

async function fixture(t, options = {}) {
  const app = createApp({
    dbPath: ':memory:',
    demoMode: true,
    environment: 'test',
    authRateLimit: 1000,
    rateLimit: 1000,
    ...options,
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  let closed = false;
  const close = async () => {
    if (!closed) {
      closed = true;
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      });
      app.locals.close();
    }
  };
  t.after(close);
  const request = async (path, { method = 'GET', body, token, headers = {} } = {}) => {
    const catalog = method === 'PUT' && Array.isArray(body) &&
      /^\/admin\/(stations|routes|banners)$/.test(path);
    if (catalog && token) {
      const snapshot = await request(`${path}?format=versioned`, { token });
      if (snapshot.status === 200) body = { items: body, revision: snapshot.data.revision };
    }
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const json = await response.json();
    if (catalog && response.ok) json.data = json.data.items;
    return { status: response.status, ...json };
  };
  const login = async (role) => {
    const result = await request('/auth/demo', {
      method: 'POST',
      body: { role },
    });
    assert.equal(result.status, 200);
    return result.data.token;
  };
  return {
    app,
    request,
    login,
    close,
    origin: `http://127.0.0.1:${server.address().port}`,
  };
}
const orderInput = (patch = {}) => ({
  sender: demoSender,
  recipient: demoRecipient,
  goods: '生活用品',
  weight: 1,
  service: 'standard',
  paymentMethod: 'online',
  pickupTime: '按班次到站交件',
  routeId: 'route-anji-hangzhou',
  stationId: 'station-xiaofeng',
  pickupMethod: 'station_dropoff',
  idempotencyKey: 'test-key-12345678',
  ...patch,
});

test('车辆地图只显示绑定运输员最近共享的位置，换车和停运使共享失效', async (t) => {
  let time = Date.now();
  const { request, login } = await fixture(t, { vehicleClock: () => time });
  const [courier, customer, admin] = await Promise.all([
    login('courier'), login('customer'), login('admin'),
  ]);
  const [assigned, unassigned] = DEMO_ROUTES;
  const map = `/routes/${assigned.id}/vehicle-map`;
  const location = `/routes/${assigned.id}/vehicle-location`;
  const upload = '/courier/vehicle-location';
  const start = (routeId, token) => request(upload, {
    method: 'POST', token, body: { routeId, latitude: 35.1063, longitude: 115.5823 },
  });
  const update = (id, latitude) => request(`${upload}/${id}`, {
    method: 'PUT', token: courier, body: { latitude, longitude: 115.5823 },
  });
  const stop = (id) => request(`${upload}/${id}`, { method: 'DELETE', token: courier });
  const initialMap = (await request(map)).data;
  assert.equal(initialMap.location.status, 'offline');
  assert.ok(initialMap.stops.every((stop) => stop.point));
  assert.equal((await request('/routes')).data[0].trackingCourierId, undefined);
  assert.deepEqual((await request('/courier/vehicle-routes', { token: courier })).data.map(({ id }) => id), [assigned.id]);
  assert.equal((await start(assigned.id, customer)).status, 403);
  assert.equal((await start(unassigned.id, courier)).status, 403);

  const opened = await start(assigned.id, courier);
  assert.equal(opened.status, 201);
  const originalId = opened.data.sharingId;
  assert.equal((await update(originalId, 35.12)).status, 200);
  assert.equal((await request(location)).data.position.latitude, 35.12);
  time += 60_001;
  assert.deepEqual((await request(location)).data, {
    status: 'offline', position: null, vehicleNo: initialMap.vehicleNo,
  });

  const replacement = (await start(assigned.id, courier)).data.sharingId;
  assert.equal((await update(originalId, 35.13)).status, 409);
  await stop(originalId);
  assert.equal((await request(location)).data.status, 'live');
  await stop(replacement);
  assert.equal((await request(location)).data.position, null);

  const finalId = (await start(assigned.id, courier)).data.sharingId;
  const routes = (await request('/admin/routes', { token: admin })).data;
  const path = initialMap.stops.map((stop) => stop.point);
  routes[0] = { ...routes[0], vehicleNo: '新测试车辆', mapPath: path };
  assert.equal((await request('/admin/routes', { method: 'PUT', token: admin, body: routes })).status, 200);
  assert.deepEqual((await request(map)).data.path, path);
  assert.equal((await update(finalId, 35.14)).status, 409);
  assert.equal((await request(location)).data.position, null);
  routes[0].active = false;
  assert.equal((await request('/admin/routes', { method: 'PUT', token: admin, body: routes })).status, 200);
  assert.equal((await request(map)).status, 404);
  assert.equal((await request(location)).status, 404);
});

test('运费按首续重、省份、体积重和保价金额计算，非法边界被拒绝', () => {
  const input = {
    sender: demoSender,
    recipient: { ...demoRecipient, province: '河南省' },
    weight: 1,
    service: 'standard',
  };
  assert.equal(calculateQuote(input).totalCents, 1800);
  assert.equal(calculateQuote({ ...input, weight: 1.01 }).totalCents, 2600);
  assert.equal(calculateQuote({ ...input, recipient: demoSender, weight: 2 }).totalCents, 1600);
  assert.equal(calculateQuote({ ...input, service: 'express', weight: 3 }).totalCents, 4200);
  const volume = calculateQuote({
    ...input,
    volume: { length: 60, width: 40, height: 30 },
    insuredValue: 1000,
  });
  assert.equal(volume.chargeableWeight, 12);
  assert.equal(volume.insuranceCents, 300);
  assert.equal(volume.totalCents, 10900);
  for (const weight of [0, -1, NaN, 1001])
    assert.throws(() => calculateQuote({ ...input, weight }));
  assert.throws(() =>
    calculateQuote({
      ...input,
      volume: { length: 1000, width: 1000, height: 1000 },
    }),
  );
});

test('登录、角色权限、退出和CORS来源检查', async (t) => {
  const { request, login, origin } = await fixture(t);
  assert.equal((await request('/me')).status, 401);
  const token = await login('customer');
  assert.equal((await request('/me', { token })).data.name, '林晓');
  assert.equal((await request('/admin/dashboard', { token })).status, 403);
  assert.equal(
    (
      await request('/auth/login', {
        method: 'POST',
        body: { username: 'admin', password: 'wrong' },
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await request('/health', {
        headers: { Origin: 'https://untrusted.invalid' },
      })
    ).status,
    403,
  );
  assert.equal((await request('/health', { headers: { Origin: origin } })).status, 200);
  await request('/auth/logout', { method: 'POST', token });
  assert.equal((await request('/me', { token })).status, 401);
});

test('H5静态模块带同源Origin时正常返回，CORS仅保护API', async (t) => {
  const webRoot = mkdtempSync(join(tmpdir(), 'heze-web-'));
  writeFileSync(join(webRoot, 'app.js'), 'window.hezeLogisticsReady=true;');
  const { origin, close } = await fixture(t, {
    webRoot,
    allowedOrigins: ['http://localhost:5173'],
  });
  try {
    const asset = await fetch(`${origin}/app.js`, {
      headers: { Origin: origin },
    });
    assert.equal(asset.status, 200);
    assert.equal(await asset.text(), 'window.hezeLogisticsReady=true;');
  } finally {
    await close();
    rmSync(webRoot, { recursive: true, force: true });
  }
});

test('客户下单、优惠券锁定、服务端重算、幂等支付和运营配送闭环', async (t) => {
  const { request, login } = await fixture(t);
  const customer = await login('customer'),
    admin = await login('admin'),
    courier = await login('courier');
  const body = orderInput({ couponCode: 'WELCOME5', amountCents: 1 });
  const created = await request('/orders', {
    method: 'POST',
    token: customer,
    body,
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.amountCents, 700);
  assert.equal(created.data.status, 'pending_payment');
  const id = created.data.id;
  assert.equal((await request('/orders', { method: 'POST', token: customer, body })).data.id, id);
  assert.equal(
    (
      await request('/orders', {
        method: 'POST',
        token: customer,
        body: { ...body, goods: '其他物品' },
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request('/orders', {
        method: 'POST',
        token: customer,
        body: { ...body, idempotencyKey: 'test-second-key' },
      })
    ).status,
    400,
  );
  assert.equal(
    (await request(`/orders/${id}/pay`, { method: 'POST', token: customer })).data.status,
    'pending_pickup',
  );
  assert.equal(
    (await request(`/orders/${id}/pay`, { method: 'POST', token: customer })).data.paymentStatus,
    'paid',
  );
  assert.equal(
    (
      await request(`/admin/orders/${id}/assign`, {
        method: 'POST',
        token: admin,
        body: { courierId: 'demo-courier' },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request(`/orders/${id}/events`, {
        method: 'POST',
        token: courier,
        body: { status: 'delivered', description: '跳过运输状态' },
      })
    ).status,
    409,
  );
  for (const status of ['picked_up', 'in_transit', 'delivering', 'delivered']) {
    const result = await request(`/orders/${id}/events`, {
      method: 'POST',
      token: courier,
      body: {
        status, description: `物流更新：${status}`, location: '菏泽市',
        ...(status === 'delivered' ? {
          manualVerification: {
            receiverName: demoRecipient.name,
            phoneLast4: demoRecipient.phone.slice(-4),
            note: '查验领件人姓名与订单一致',
          },
        } : {}),
      },
    });
    assert.equal(result.status, 200);
    assert.equal(result.data.status, status);
  }
  assert.equal(
    (
      await request(`/orders/${id}/cancel`, {
        method: 'POST',
        token: customer,
        body: { reason: '不想寄了' },
      })
    ).status,
    409,
  );
  const dashboard = await request('/admin/dashboard', { token: admin });
  assert.equal(dashboard.data.totalOrders, 5);
  assert.equal(dashboard.data.delivered, 2);
  assert.equal((await request(`/orders/${id}`, { token: customer })).data.events.length, 7);
});

test('到付签收必须明确确认收款，取消付款单退款并释放优惠券', async (t) => {
  const { request, login } = await fixture(t);
  const customer = await login('customer'),
    admin = await login('admin');
  const cod = await request('/orders', {
    method: 'POST',
    token: customer,
    body: orderInput({ paymentMethod: 'cod' }),
  });
  assert.equal(cod.data.status, 'pending_pickup');
  assert.equal(cod.data.paymentStatus, 'cod_due');
  assert.equal(cod.data.estimatedAmountCents, 1200);
  const id = cod.data.id;
  await request(`/admin/orders/${id}/assign`, {
    method: 'POST',
    token: admin,
    body: { courierId: 'demo-courier' },
  });
  const noWeight = await request(`/orders/${id}/events`, {
    method: 'POST', token: admin, body: { status: 'picked_up', description: '站点确认收件' },
  });
  assert.equal(noWeight.error.code, 'ACTUAL_WEIGHT_REQUIRED');
  for (const status of ['picked_up', 'in_transit', 'delivering']) {
    const progress = await request(`/orders/${id}/events`, {
      method: 'POST',
      token: admin,
      body: { status, description: '配送状态更新', ...(status === 'picked_up' ? { actualWeight: 2.5 } : {}) },
    });
    assert.equal(progress.status, 200, JSON.stringify(progress));
    assert.equal(progress.data.amountCents, 2000);
    assert.equal(progress.data.actualWeight, 2.5);
  }
  assert.equal(
    (
      await request(`/orders/${id}/events`, {
        method: 'POST',
        token: admin,
        body: { status: 'delivered', description: '本人签收' },
      })
    ).status,
    400,
  );
  const recipient = (await request('/auth/demo', {
    method: 'POST', body: { role: 'customer', persona: 'recipient' },
  })).data.token;
  const recipientDetail = (await request(`/orders/${id}`, { token: recipient })).data;
  assert.match(recipientDetail.pickupCode, /^\d{6}$/);
  assert.equal((await request(`/orders/${id}`, { token: customer })).data.pickupCode, undefined);
  assert.equal((await request(`/orders/${id}`, { token: admin })).data.pickupCode, undefined);
  const delivery = {
    status: 'delivered', description: '本人签收', codCollected: true,
    paymentChannel: 'cash', location: '其他地点',
  };
  const withoutCode = await request(`/orders/${id}/events`, { method: 'POST', token: admin, body: delivery });
  assert.equal(withoutCode.error.code, 'PICKUP_VERIFICATION_REQUIRED');
  const delivered = await request(`/orders/${id}/events`, {
    method: 'POST', token: admin, body: { ...delivery, pickupCode: recipientDetail.pickupCode },
  });
  assert.equal(delivered.data.paymentStatus, 'paid');
  assert.equal(delivered.data.deliveryReceipt.method, 'code');
  assert.equal(delivered.data.deliveryReceipt.stationName, delivered.data.destinationStationSnapshot.name);
  assert.equal(delivered.data.codPayment.amountCents, 2000);
  const codReport = await request('/admin/cod-collections', { token: admin });
  assert.equal(codReport.data.items.find((row) => row.waybillNo === cod.data.waybillNo).amountCents, 2000);
  const paid = await request('/orders', {
    method: 'POST',
    token: customer,
    body: orderInput({
      idempotencyKey: 'refund-order-key',
      couponCode: 'WELCOME5',
    }),
  });
  await request(`/orders/${paid.data.id}/pay`, {
    method: 'POST',
    token: customer,
  });
  const cancelled = await request(`/orders/${paid.data.id}/cancel`, {
    method: 'POST',
    token: customer,
    body: { reason: '地址有误' },
  });
  assert.equal(cancelled.data.paymentStatus, 'refunded');
  assert.equal(cancelled.data.status, 'cancelled');
  assert.equal(
    (await request('/coupons', { token: customer })).data.find(
      (coupon) => coupon.code === 'WELCOME5',
    ).used,
    false,
  );
});

test('运输员筛选在分页前执行，历史记录不挤掉已收件任务；已收件后允许改派', async (t) => {
  const { app, request, login } = await fixture(t);
  const [customer, admin, courier] = await Promise.all([login('customer'), login('admin'), login('courier')]);
  const created = await request('/orders', {
    method: 'POST', token: customer, body: orderInput({ paymentMethod: 'cod' }),
  });
  const id = created.data.id;
  const assign = (courierId) => request(`/admin/orders/${id}/assign`, {
    method: 'POST', token: admin, body: { courierId },
  });
  assert.equal((await assign('demo-courier')).status, 200);
  assert.equal((await assign('demo-courier')).data.events.length, 2);
  const accepted = await request(`/orders/${id}/events`, {
    method: 'POST', token: courier, body: { status: 'picked_up', actualWeight: 1, description: '目的站发运前已收件' },
  });
  assert.equal(accepted.status, 200);

  const db = app.locals.db;
  db.prepare('UPDATE orders SET created_at=? WHERE id=?').run('2025-01-01T00:00:00.000Z', id);
  const archive = db.prepare(`INSERT INTO orders (
    id,user_id,waybill_no,status,sender_json,recipient_json,goods,weight,service,remark,pickup_time,
    quote_json,amount_cents,payment_method,payment_status,courier_id,idempotency_key,created_at,updated_at
  ) SELECT ?,user_id,?,'cancelled',sender_json,recipient_json,goods,weight,service,remark,pickup_time,
    quote_json,amount_cents,payment_method,'voided',courier_id,?,updated_at,updated_at FROM orders WHERE id=?`);
  for (let i = 0; i < 300; i++) archive.run(`archive-${i}`, `ARCHIVE${i}`, `archive-${i}`, id);
  const transit = await request('/courier/tasks?group=transit', { token: courier });
  assert(transit.data.items.some((row) => row.id === id));
  const complete = await request('/courier/tasks?group=completed&page=2&q=ARCHIVE', { token: courier });
  assert.equal(complete.data.items.length, 30);
  assert.equal(complete.data.total, 300);
  const staff = await request('/admin/couriers', { token: admin });
  const replacement = staff.data.find((person) => person.id !== 'demo-courier');
  assert.equal((await assign(replacement.id)).status, 200);
  const previousTasks = await request(`/courier/tasks?group=transit&q=${created.data.waybillNo}`, { token: courier });
  assert.equal(previousTasks.data.total, 0);
});

test('跨客户订单、地址、工单越权与未指派快递员操作被拒绝', async (t) => {
  const { app, request, login } = await fixture(t);
  app.locals.db
    .prepare(
      'INSERT INTO users(id,username,password_hash,name,phone,role,created_at) VALUES (?,?,?,?,?,?,?)',
    )
    .run(
      'other-customer',
      'other',
      hashPassword('OtherCustomer123!'),
      '其他用户',
      '13800138001',
      'customer',
      new Date().toISOString(),
    );
  const other = (
    await request('/auth/login', {
      method: 'POST',
      body: { username: 'other', password: 'OtherCustomer123!' },
    })
  ).data.token;
  assert.equal((await request('/orders/demo-order-1', { token: other })).status, 404);
  assert.equal((await request('/orders', { token: other })).data.length, 0);
  assert.equal(
    (
      await request('/addresses/demo-address-1', {
        method: 'PATCH',
        token: other,
        body: { detail: '非法修改' },
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await request('/addresses/demo-address-1', {
        method: 'DELETE',
        token: other,
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await request('/tickets', {
        method: 'POST',
        token: other,
        body: {
          orderId: 'demo-order-1',
          type: '催件',
          content: '这不是我的订单',
          phone: '13800138001',
        },
      })
    ).status,
    404,
  );
  const otherCourier = (
    await request('/auth/login', {
      method: 'POST',
      body: { username: 'courier2', password: 'DemoCourier234!' },
    })
  ).data.token;
  assert.equal(
    (
      await request('/orders/demo-order-2/events', {
        method: 'POST',
        token: otherCourier,
        body: { status: 'picked_up', description: '尝试未指派订单' },
      })
    ).status,
    404,
  );
  const courier = await login('courier');
  assert.equal(
    (
      await request('/orders', {
        method: 'POST',
        token: courier,
        body: orderInput(),
      })
    ).status,
    403,
  );
});

test('地址CRUD、唯一默认地址与部分修改', async (t) => {
  const { request, login } = await fixture(t);
  const token = await login('customer');
  const address = await request('/addresses', {
    method: 'POST',
    token,
    body: { ...demoRecipient, isDefault: true },
  });
  assert.equal(address.status, 201);
  const list = await request('/addresses', { token });
  assert.equal(list.data.filter((row) => row.isDefault).length, 1);
  const patch = await request(`/addresses/${address.data.id}`, {
    method: 'PATCH',
    token,
    body: { name: '新名字' },
  });
  assert.equal(patch.data.name, '新名字');
  assert.equal(patch.data.isDefault, true);
  assert.equal(
    (
      await request('/addresses', {
        method: 'POST',
        token,
        body: { ...demoSender, phone: '123' },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(`/addresses/${address.data.id}`, {
        method: 'DELETE',
        token,
      })
    ).status,
    200,
  );
});

test('免登录查件只需手机后4位，支持收寄双方和多个包裹并保留脱敏', async (t) => {
  const { app, request, login } = await fixture(t);
  assert.equal((await request('/tracking?waybillNo=TA202610260001')).status, 400);
  for (const suffix of ['800', '80000', 'abcd', '%27OR%201%3D1', '8000&phoneLast4=9000'])
    assert.equal((await request(`/tracking?phoneLast4=${suffix}`)).status, 400);
  const noMatch = await request('/tracking?phoneLast4=0000');
  assert.equal(noMatch.status, 200);
  assert.deepEqual(noMatch.data, []);
  const result = await request('/tracking?phoneLast4=8000');
  assert.equal(result.status, 200);
  assert.equal(result.data.length, 4);
  for (const order of result.data) {
    assert.equal(order.sender.phone, '138****8000');
    assert.equal(order.sender.detail, undefined);
    assert.equal(order.recipient.detail, undefined);
    assert.equal(order.remark, undefined);
    assert.equal(order.userId, undefined);
    assert.equal(order.id, undefined);
    assert.equal(order.goods, undefined);
    assert.equal(order.direction, undefined);
  }
  assert.equal(JSON.stringify(result).includes('13800138000'), false);
  assert.equal(JSON.stringify(result).includes('科技大厦'), false);
  assert.equal(JSON.stringify(result).includes('张师傅'), false);
  const received = await request('/tracking?phoneLast4=9000');
  assert.deepEqual(
    received.data.map((order) => order.waybillNo),
    result.data.map((order) => order.waybillNo),
  );
  assert.deepEqual(
    result.data.map((order) => order.createdAt),
    result.data
      .map((order) => order.createdAt)
      .sort()
      .reverse(),
  );
  const filtered = await request('/tracking?waybillNo=ta202610260001&phoneLast4=8000');
  assert.equal(filtered.data.length, 1);
  assert.equal(filtered.data[0].waybillNo, 'TA202610260001');
  assert.deepEqual((await request('/tracking?waybillNo=TA202610260001&phoneLast4=0000')).data, []);

  const customer = await login('customer');
  const created = await request('/orders', {
    method: 'POST',
    token: customer,
    body: orderInput({
      sender: { ...demoSender, phone: '13800130001' },
      recipient: { ...demoRecipient, phone: '13900130001' },
      remark: '不能公开的地址与备注13800130001',
    }),
  });
  assert.equal(created.status, 201);
  const leadingZero = await request('/tracking?phoneLast4=0001');
  assert.equal(leadingZero.data.length, 1);
  assert.equal(leadingZero.data[0].waybillNo, created.data.waybillNo);
  assert.equal(leadingZero.data[0].sender.phone, '138****0001');
  assert.equal(JSON.stringify(leadingZero).includes('不能公开'), false);
  assert.equal(JSON.stringify(leadingZero).includes('13800130001'), false);

  // Repeating an existing row creates a larger set without unrelated order processing.
  const db = app.locals.db;
  const columns = db
    .prepare('PRAGMA table_info(orders)')
    .all()
    .map((column) => column.name);
  const seeded = db.prepare('SELECT * FROM orders WHERE id=?').get('demo-order-1');
  const insert = db.prepare(
    `INSERT INTO orders(${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`,
  );
  for (let i = 0; i < 55; i++) {
    const row = {
      ...seeded,
      id: `bounded-${i}`,
      waybill_no: `BOUND-${i}`,
      idempotency_key: `bounded-key-${i}`,
      created_at: '2030-01-01T00:00:00.000Z',
    };
    insert.run(...columns.map((column) => row[column]));
  }
  const bounded = await request('/tracking?phoneLast4=8000');
  assert.equal(bounded.data.length, 50);
  assert.equal(bounded.data[0].waybillNo, 'BOUND-54');
  assert.equal(bounded.data.at(-1).waybillNo, 'BOUND-5');
});

test('工单回复、计价规则修改、快递员开户与网点配置可持久使用', async (t) => {
  const { request, login } = await fixture(t);
  const customer = await login('customer'),
    admin = await login('admin');
  const ticket = await request('/tickets', {
    method: 'POST',
    token: customer,
    body: {
      type: '催件',
      content: '请帮忙查询一下包裹到哪里了',
      phone: '13800138000',
      orderId: 'demo-order-1',
    },
  });
  assert.equal(ticket.status, 201);
  assert.equal(
    (
      await request(`/admin/tickets/${ticket.data.id}`, {
        method: 'PATCH',
        token: admin,
        body: { status: 'resolved', reply: '已联系运输站点为您跟进' },
      })
    ).status,
    200,
  );
  assert.equal((await request('/tickets', { token: customer })).data[0].status, 'resolved');
  const prices = (await request('/admin/pricing', { token: admin })).data;
  await request('/admin/pricing', {
    method: 'PUT',
    token: admin,
    body: { ...prices, sameProvinceBaseCents: 1300 },
  });
  assert.equal(
    (
      await request('/quotes', {
        method: 'POST',
        body: {
          sender: demoSender,
          recipient: demoRecipient,
          weight: 1,
          service: 'standard',
        },
      })
    ).data.totalCents,
    1300,
  );
  const staff = await request('/admin/couriers', {
    method: 'POST',
    token: admin,
    body: {
      username: 'new-courier',
      password: 'StrongCourier123!',
      name: '新快递员',
      phone: '13800138006',
    },
  });
  assert.equal(staff.status, 201);
  assert.equal(
    (
      await request('/auth/login', {
        method: 'POST',
        body: { username: 'new-courier', password: 'StrongCourier123!' },
      })
    ).data.user.role,
    'courier',
  );
  assert.equal(
    (
      await request('/admin/couriers', {
        method: 'POST',
        token: admin,
        body: {
          username: 'new-courier',
          password: 'StrongCourier123!',
          name: '重名账号',
          phone: '13800138006',
        },
      })
    ).status,
    409,
  );
  const station = {
    id: 'real-station',
    name: '运营网点',
    province: '山东省',
    city: '菏泽市',
    district: '牡丹区',
    address: '测试地址',
    phone: '053088880003',
    hours: '09:00–18:00',
    services: ['寄件'],
  };
  assert.equal(
    (
      await request('/admin/stations', {
        method: 'PUT',
        token: admin,
        body: [station, ...DEMO_STATIONS],
      })
    ).status,
    200,
  );
  assert.equal((await request('/stations?q=运营')).data.length, 1);
  assert.equal(
    (await request('/admin/audit', { token: admin })).data.some(
      (row) => row.action === 'update_pricing',
    ),
    true,
  );
});

test('通讯录保留来源发布日期与现行查询日，官网未给发布日期时不自动补造', async (t) => {
  const { request, login } = await fixture(t);
  const token = await login('admin');
  const historical = {
    ...DEMO_STATIONS[0],
    id: 'historical-directory',
    directoryOnly: true,
    sourceUrl: 'https://mp.weixin.qq.com/s/example',
    sourceDate: '2024-05-10',
  };
  const current = {
    ...DEMO_STATIONS[1],
    id: 'current-official-directory',
    directoryOnly: true,
    sourceName: '企业官网',
    sourceUrl: 'https://example.com/network',
    checkedAt: '2026-10-31',
  };
  const saved = await request('/admin/stations', {
    method: 'PUT',
    token,
    body: [historical, current, ...DEMO_STATIONS],
  });
  assert.equal(saved.status, 200);
  const rows = (await request('/stations')).data;
  assert.equal(rows[0].sourceDate, '2024-05-10');
  assert.equal(rows[0].checkedAt, undefined);
  assert.equal(rows[1].sourceName, '企业官网');
  assert.equal(rows[1].checkedAt, '2026-10-31');
  assert.equal(rows[1].sourceDate, undefined);
  for (const checkedAt of ['2026-02-30', '2026-13-01', '2026']) {
    assert.equal(
      (
        await request('/admin/stations', {
          method: 'PUT',
          token,
          body: [{ ...current, checkedAt }],
        })
      ).status,
      400,
    );
  }
  assert.equal((await request('/stations')).data.length, 2 + DEMO_STATIONS.length);
});

test('运营目录保存要求最新版本，大批量资料可保存，线路引用网点受保护', async (t) => {
  const { request, login } = await fixture(t);
  const token = await login('admin');
  const endpoint = '/admin/stations';
  const snapshot = (await request(`${endpoint}?format=versioned`, { token })).data;
  const save = (items, revision = snapshot.revision) =>
    request(endpoint, { method: 'PUT', token, body: { items, revision } });
  assert.equal((await request(endpoint, { method: 'PUT', token, body: { items: snapshot.items } })).status, 428);
  const withoutLinked = await save(snapshot.items.slice(1));
  assert.equal(withoutLinked.status, 409);
  assert.equal(withoutLinked.error.code, 'STATION_IN_USE');
  const input = Array.from({ length: 1000 }, (_, index) => ({
    ...DEMO_STATIONS[0],
    id: `qa-directory-${index}`,
    name: `测试网点${index}`,
    directoryOnly: true,
    sourceNote: '运营网点公开来源资料和核查记录。'.repeat(24),
  }));
  assert.ok(Buffer.byteLength(JSON.stringify(input)) > 1024 * 1024);
  assert.equal((await save([...snapshot.items, ...input])).status, 200);
  const stale = await save(snapshot.items);
  assert.equal(stale.status, 409);
  assert.equal(stale.error.code, 'CATALOG_CONFLICT');
  assert.equal((await request(endpoint, { token })).data.length, 1000 + DEMO_STATIONS.length);
});

test('启用线路需要两个不同网点并按北京时间执行停班和截单', async (t) => {
  let bookingClock = new Date('2026-11-19T23:29:00Z');
  const { request, login } = await fixture(t, { bookingClock: () => bookingClock });
  const [admin, customer] = await Promise.all([login('admin'), login('customer')]);
  const route = {
    ...DEMO_ROUTES[0],
    departureTime: '08:00',
    schedule: '每天一班',
    cutoffTime: '07:30',
    closedDates: ['2026-11-23'],
    serviceWeekdays: [1, 3, 5],
    stops: DEMO_ROUTES[0].stops.map((stop) => ({ ...stop, arrivalTime: '09:00' })),
  };
  const save = (routes) => request('/admin/routes', { method: 'PUT', token: admin, body: routes });
  const invalidDestination = { ...route.stops[1], stationId: undefined };
  assert.equal((await save([{ ...route, stops: [route.stops[0], invalidDestination] }])).error.code, 'ROUTE_STATION_REQUIRED');
  assert.equal((await save([{ ...route, stops: [route.stops[0], route.stops[0]] }])).error.code, 'ROUTE_STATION_REPEATED');
  assert.equal((await save([{ ...route, departureTime: '25:90' }])).error.code, 'ROUTE_SCHEDULE_INVALID');
  assert.equal((await save([{ ...route, cutoffTime: '08:10' }])).error.code, 'ROUTE_SCHEDULE_INVALID');
  assert.equal((await save([route])).status, 200);
  const publicRoute = async () => (await request('/routes')).data[0];
  assert.equal((await publicRoute()).bookingAvailability.nextDate, '2026-11-20');
  bookingClock = new Date('2026-11-19T23:30:00Z');
  const cutoff = (await publicRoute()).bookingAvailability;
  assert.match(cutoff.todayReason, /已过交件截止/);
  assert.equal(cutoff.nextDate, '2026-11-25');
  assert.ok(!cutoff.dates.includes('2026-11-23'));
  const closed = await request('/orders', {
    method: 'POST',
    token: customer,
    body: orderInput({ paymentMethod: 'cod', bookingDate: '2026-11-20' }),
  });
  assert.equal(closed.error.code, 'ROUTE_DATE_UNAVAILABLE');
  bookingClock = new Date('2026-11-20T16:01:00Z');
  assert.match((await publicRoute()).bookingAvailability.todayReason, /今日停班/);
  const order = (input) => request('/orders', { method: 'POST', token: customer, body: input });
  const legacy = await order(orderInput({ paymentMethod: 'cod' }));
  assert.equal(legacy.status, 201);
  assert.equal(legacy.data.routeSnapshot.bookingDate, '2026-11-25');
  assert.match(legacy.data.pickupTime, /2026-11-25 07:30/);
  const explicit = orderInput({
    paymentMethod: 'cod',
    bookingDate: '2026-11-27',
    idempotencyKey: 'choose-future-date-1',
  });
  const scheduled = await order(explicit);
  assert.equal(scheduled.status, 201);
  assert.equal(scheduled.data.routeSnapshot.bookingDate, '2026-11-27');
  assert.equal((await order(explicit)).data.id, scheduled.data.id);
  assert.equal((await order({ ...explicit, bookingDate: '2026-11-25' })).error.code, 'IDEMPOTENCY_CONFLICT');
});

test('首页广告仅管理员管理，图片严格验证，启用排序和上传内容重启后保留', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'heze-banner-test-'));
  const dbPath = join(dir, 'banner.sqlite');
  const first = await fixture(t, { dbPath });
  let second, isolated;
  t.after(async () => {
    await first.close();
    await second?.close();
    await isolated?.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const { request, login, origin } = first;
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6GxkAAAAASUVORK5CYII=',
    'base64',
  );
  const uploadBody = { base64: `data:image/png;base64,${png.toString('base64')}` };
  assert.deepEqual((await request('/banners')).data, []);
  assert.equal((await request('/admin/banners')).status, 401);
  assert.equal((await request('/admin/banners', { method: 'PUT', body: [] })).status, 401);
  assert.equal(
    (await request('/admin/banner-images', { method: 'POST', body: uploadBody })).status,
    401,
  );
  const customer = await login('customer');
  assert.equal((await request('/admin/banners', { token: customer })).status, 403);
  assert.equal(
    (await request('/admin/banners', { method: 'PUT', body: [], token: customer })).status,
    403,
  );
  assert.equal(
    (await request('/admin/banner-images', { method: 'POST', body: uploadBody, token: customer }))
      .status,
    403,
  );
  const admin = await login('admin');
  const upload = await request('/admin/banner-images', {
    method: 'POST',
    body: uploadBody,
    token: admin,
  });
  assert.equal(upload.status, 201);
  assert.match(upload.data.imageUrl, /^\/uploads\/ads\/[a-f0-9-]+\.png$/);
  assert.equal(upload.data.size, png.length);
  assert.deepEqual(
    readFileSync(join(dir, 'uploads', 'ads', upload.data.imageUrl.split('/').pop())),
    png,
  );
  const image = await fetch(`${origin}${upload.data.imageUrl}`);
  assert.equal(image.status, 200);
  assert.match(image.headers.get('content-type'), /^image\/png/);
  assert.equal(image.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  const unused = await request('/admin/banner-images', {
    method: 'POST', token: admin, body: uploadBody,
  });
  const localImagePath = (asset) => join(dir, 'uploads', 'ads', asset.imageUrl.split('/').pop());
  const olderThanDraftLifetime = new Date(Date.now() - 25 * 60 * 60 * 1000);
  utimesSync(localImagePath(upload.data), olderThanDraftLifetime, olderThanDraftLifetime);
  utimesSync(localImagePath(unused.data), olderThanDraftLifetime, olderThanDraftLifetime);
  for (const invalid of [
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>').toString('base64'),
    Buffer.from('<html>fake image</html>').toString('base64'),
    '!!!!',
    'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
  ]) {
    assert.equal(
      (
        await request('/admin/banner-images', {
          method: 'POST',
          token: admin,
          body: { base64: invalid },
        })
      ).status,
      400,
    );
  }
  const tooLarge = Buffer.alloc(2 * 1024 * 1024 + 1);
  png.copy(tooLarge);
  assert.equal(
    (
      await request('/admin/banner-images', {
        method: 'POST',
        token: admin,
        body: { base64: tooLarge.toString('base64') },
      })
    ).status,
    413,
  );
  const entries = [
    { id: 'second', title: '后展示', imageUrl: upload.data.imageUrl, sortOrder: 20, active: true },
    {
      id: 'disabled',
      title: '已停用',
      imageUrl: 'https://example.com/disabled.jpg',
      sortOrder: 0,
      active: false,
    },
    { id: 'first', title: '先展示', imageUrl: upload.data.imageUrl, sortOrder: 1, active: true },
  ];
  const saved = await request('/admin/banners', { method: 'PUT', token: admin, body: entries });
  assert.equal(saved.status, 200);
  assert.equal((await fetch(`${origin}${upload.data.imageUrl}`)).status, 200);
  assert.equal((await fetch(`${origin}${unused.data.imageUrl}`)).status, 404);
  assert.deepEqual(
    saved.data.map((banner) => banner.id),
    ['disabled', 'first', 'second'],
  );
  assert.deepEqual(
    (await request('/banners')).data.map((banner) => banner.id),
    ['first', 'second'],
  );
  for (const invalid of [
    [...entries, entries[0]],
    Array.from({ length: 11 }, (_, index) => ({ ...entries[0], id: `extra-${index}` })),
    [{ ...entries[0], imageUrl: 'http://example.com/banner.jpg' }],
    [{ ...entries[0], imageUrl: 'javascript:alert(1)' }],
    [{ ...entries[0], imageUrl: '/uploads/ads/../secrets.png' }],
    [{ ...entries[0], imageUrl: '/uploads/ads/00000000-0000-0000-0000-000000000000.png' }],
  ])
    assert.equal(
      (await request('/admin/banners', { method: 'PUT', token: admin, body: invalid })).status,
      400,
    );
  await first.close();
  second = await fixture(t, { dbPath });
  assert.deepEqual(
    (await second.request('/banners')).data.map((banner) => banner.id),
    ['first', 'second'],
  );
  assert.equal((await second.request('/admin/banners', { token: admin })).data.length, 3);
  assert.equal((await fetch(`${second.origin}${upload.data.imageUrl}`)).status, 200);
  isolated = await fixture(t, { dbPath: join(dir, 'separate', 'separate.sqlite') });
  assert.deepEqual((await isolated.request('/banners')).data, []);
  assert.equal((await fetch(`${isolated.origin}${upload.data.imageUrl}`)).status, 404);
});

test('SQLite重启后保留订单、会话和自定义规则，不重复填充示例', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'tuan-logistics-'));
  const dbPath = join(dir, 'persist.sqlite');
  const first = await fixture(t, { dbPath });
  const token = await first.login('customer');
  const created = await first.request('/orders', {
    method: 'POST',
    token,
    body: orderInput({ paymentMethod: 'cod' }),
  });
  first.app.locals.db.prepare('DELETE FROM order_fulfillment WHERE order_id=?').run(created.data.id);
  await first.close();
  const second = await fixture(t, { dbPath });
  assert.equal((await second.request('/me', { token })).status, 200);
  const restored = (await second.request(`/orders/${created.data.id}`, { token })).data;
  assert.equal(restored.status, 'pending_pickup');
  assert.equal(restored.legacyPricing, true);
  assert.equal(restored.weighingRequired, true);
  assert.equal(restored.pickupVerificationRequired, true);
  const finished = (await second.request('/orders/demo-order-3', { token })).data;
  assert.equal(finished.status, 'delivered');
  assert.equal(finished.deliveryReceipt, undefined);
  assert.equal((await second.request('/orders', { token })).data.length, 5);
  await second.close();
  assert.throws(
    () =>
      createApp({
        dbPath,
        demoMode: false,
        environment: 'test',
        adminUsername: 'prod',
        adminPassword: 'ProductionSecure123!',
      }),
    /体验数据库/,
  );
  rmSync(dir, { recursive: true, force: true });
});

test('正式环境禁止体验入口、假支付、默认演示数据与弱初始化密码', async (t) => {
  assert.throws(
    () =>
      createApp({
        dbPath: ':memory:',
        demoMode: true,
        environment: 'production',
      }),
    /禁止/,
  );
  assert.throws(
    () => createApp({ dbPath: ':memory:', demoMode: false, environment: 'test' }),
    /ADMIN_USERNAME/,
  );
  const { app, request } = await fixture(t, {
    demoMode: false,
    environment: 'production',
    adminUsername: 'production-admin',
    adminPassword: 'SecureAdmin123!456',
  });
  assert.equal(
    (await request('/auth/demo', { method: 'POST', body: { role: 'admin' } })).status,
    404,
  );
  const admin = (
    await request('/auth/login', {
      method: 'POST',
      body: { username: 'production-admin', password: 'SecureAdmin123!456' },
    })
  ).data.token;
  assert.equal((await request('/admin/dashboard', { token: admin })).data.totalOrders, 0);
  assert.equal((await request('/stations')).data.length, 0);
  assert.equal(
    (
      await request('/admin/stations', {
        method: 'PUT',
        token: admin,
        body: DEMO_STATIONS,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request('/admin/routes', {
        method: 'PUT',
        token: admin,
        body: DEMO_ROUTES,
      })
    ).error.code,
    'ROUTE_CONTACT_REQUIRED',
  );
  const configuredStations = DEMO_STATIONS.map((station) => ({
    ...station,
    contactName: '测试联系人',
    phone: '13800138101',
  }));
  assert.equal(
    (
      await request('/admin/stations', {
        method: 'PUT',
        token: admin,
        body: configuredStations,
      })
    ).status,
    200,
  );
  const configuredRoutes = DEMO_ROUTES.map((route) => ({
    ...route,
    departureTime: '08:00',
    schedule: '每天一班',
    driverName: '测试司机',
    driverPhone: '13800138102',
    vehicleNo: '鲁R·TEST1',
    stops: route.stops.map((stop) => ({
      ...stop,
      arrivalTime: '09:00',
      contactName: '测试联系人',
      phone: '13800138101',
    })),
  }));
  assert.equal(
    (
      await request('/admin/routes', {
        method: 'PUT',
        token: admin,
        body: configuredRoutes,
      })
    ).status,
    200,
  );
  app.locals.db
    .prepare(
      'INSERT INTO users(id,username,password_hash,name,phone,role,created_at) VALUES (?,?,?,?,?,?,?)',
    )
    .run(
      'real-user',
      'real-customer',
      hashPassword('CustomerPass123!'),
      '正式用户',
      '13800138000',
      'customer',
      new Date().toISOString(),
    );
  const token = (
    await request('/auth/login', {
      method: 'POST',
      body: { username: 'real-customer', password: 'CustomerPass123!' },
    })
  ).data.token;
  assert.equal(
    (await request('/orders', { method: 'POST', token, body: orderInput() })).status,
    503,
  );
  const order = await request('/orders', {
    method: 'POST',
    token,
    body: orderInput({ paymentMethod: 'cod' }),
  });
  assert.equal(order.status, 201);
  assert.equal((await request('/config')).data.paymentEnabled, false);
  assert.equal((await request('/config')).data.subscriptionEnabled, false);

  await t.test('正式查件须登录，尾号相同也只返回本人的收寄包裹', async () => {
    const db = app.locals.db;
    const insertCustomer = db.prepare(
      'INSERT INTO users(id,username,password_hash,name,phone,role,created_at) VALUES (?,?,?,?,?,?,?)',
    );
    const password = 'TrackingTestCustomer123!';
    async function loginCustomer(username, phone) {
      insertCustomer.run(
        username,
        username,
        hashPassword(password),
        username,
        phone,
        'customer',
        new Date().toISOString(),
      );
      const result = await request('/auth/login', { method: 'POST', body: { username, password } });
      assert.equal(result.status, 200);
      return result.data.token;
    }
    const otherSender = await loginCustomer('other-tracking-sender', '13700138000');
    const recipient = await loginCustomer('tracking-recipient', demoRecipient.phone);
    const otherOrder = await request('/orders', {
      method: 'POST',
      token: otherSender,
      body: orderInput({
        paymentMethod: 'cod',
        sender: { ...demoSender, phone: '13700138000' },
        recipient: { ...demoRecipient, phone: '13700139000' },
      }),
    });
    assert.equal(otherOrder.status, 201);

    const senderTail = '/tracking?phoneLast4=8000';
    const receiverTail = '/tracking?phoneLast4=9000';
    assert.equal((await request(senderTail)).status, 401);
    assert.equal((await request(senderTail, { token: admin })).status, 403);
    for (const [customerToken, waybill] of [
      [token, order.data.waybillNo],
      [otherSender, otherOrder.data.waybillNo],
    ]) {
      const result = await request(senderTail, { token: customerToken });
      assert.equal(result.status, 200);
      assert.deepEqual(result.data.map((item) => item.waybillNo), [waybill]);
      assert.equal(result.data[0].direction, 'sent');
    }
    assert.deepEqual((await request(receiverTail, { token: recipient })).data, []);

    db.prepare('UPDATE users SET phone_verified=1 WHERE id=?').run('tracking-recipient');
    const received = await request(receiverTail, { token: recipient });
    assert.deepEqual(received.data.map((item) => item.waybillNo), [order.data.waybillNo]);
    assert.equal(received.data[0].id, order.data.id);
    assert.equal(received.data[0].direction, 'received');
    assert.equal(received.data[0].goods, order.data.goods);
    assert.equal(received.data[0].recipient.phone, '139****9000');
    assert.equal(received.data[0].recipient.detail, undefined);
    const anotherWaybill = await request(`${receiverTail}&waybillNo=${otherOrder.data.waybillNo}`, {
      token: recipient,
    });
    assert.deepEqual(anotherWaybill.data, []);
    assert.deepEqual((await request('/tracking?phoneLast4=0000', { token: recipient })).data, []);
  });
});

test('乡村线路可按经过地和目的地查询，寄件站必须属于运行线路，快照随单保留', async (t) => {
  const { request, login } = await fixture(t);
  const token = await login('customer'),
    admin = await login('admin');
  assert.equal((await request('/routes?origin=定陶&destination=牡丹')).data.length, 1);
  assert.equal((await request('/routes?origin=郓城')).data.length, 1);
  assert.equal((await request('/routes?destination=定陶')).data.length, 1);
  assert.equal((await request('/routes?origin=曹县&destination=定陶')).data.length, 1);
  assert.equal((await request('/routes?origin=定陶&destination=曹县')).data.length, 0);
  assert.equal((await request('/routes?origin=牡丹&destination=定陶')).data.length, 0);
  assert.equal((await request('/routes?origin=鄄城&destination=牡丹')).data.length, 1);
  assert.equal((await request('/routes?destination=郓城')).data.length, 0);
  assert.equal((await request('/routes?origin=山东省&destination=定陶区')).data.length, 1);
  assert.equal(
    (
      await request('/orders', {
        method: 'POST',
        token,
        body: orderInput({ stationId: 'station-huzhou' }),
      })
    ).error.code,
    'STATION_ROUTE_MISMATCH',
  );
  assert.equal(
    (
      await request('/orders', {
        method: 'POST',
        token,
        body: orderInput({ stationId: 'station-hangzhou' }),
      })
    ).error.code,
    'STATION_NOT_ORIGIN',
  );
  assert.equal(
    (
      await request('/orders', {
        method: 'POST',
        token,
        body: orderInput({ routeId: 'missing-route' }),
      })
    ).error.code,
    'ROUTE_UNAVAILABLE',
  );
  const created = await request('/orders', {
    method: 'POST',
    token,
    body: orderInput({ paymentMethod: 'cod' }),
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.stationSnapshot.contactName, '');
  assert.equal(created.data.routeSnapshot.driverName, '');
  assert.equal(created.data.pickupMethod, 'station_dropoff');
  assert.equal(created.data.destinationStationId, 'station-hangzhou');
  assert.equal(created.data.destinationStationSnapshot.name, '牡丹城区到货站（示例）');
  const routes = (await request('/admin/routes', { token: admin })).data;
  routes[0].active = false;
  assert.equal(
    (
      await request('/admin/routes', {
        method: 'PUT',
        token: admin,
        body: routes,
      })
    ).status,
    200,
  );
  assert.equal((await request('/routes?origin=曹县')).data.length, 0);
  assert.equal(
    (await request(`/orders/${created.data.id}`, { token })).data.routeSnapshot.active,
    true,
  );
  assert.equal(
    (
      await request('/orders', {
        method: 'POST',
        token,
        body: orderInput({
          idempotencyKey: 'new-route-closed',
          paymentMethod: 'cod',
        }),
      })
    ).error.code,
    'ROUTE_UNAVAILABLE',
  );
  const invalid = [
    {
      ...routes[0],
      stops: routes[0].stops.map((stop, i) =>
        i === 0 ? { ...stop, stationId: 'missing-station' } : stop,
      ),
    },
  ];
  assert.equal(
    (
      await request('/admin/routes', {
        method: 'PUT',
        token: admin,
        body: invalid,
      })
    ).status,
    400,
  );
  assert.equal((await request('/admin/routes', { token: admin })).data.length, 2);
});

test('目录站不能关联任何线路停靠点，已有错误线路也不能在目录站收寄货物', async (t) => {
  const { app, request, login } = await fixture(t);
  const customer = await login('customer'),
    admin = await login('admin');
  const originalRoutes = (await request('/admin/routes', { token: admin })).data;
  const originalOrders = (await request('/orders', { token: customer })).data.length;
  const route = originalRoutes.find((item) => item.id === 'route-anji-hangzhou');
  const cases = [
    { stationId: 'station-xiaofeng', attempts: [{ stationId: 'station-xiaofeng' }] },
    {
      stationId: 'station-hengshan',
      attempts: [{ stationId: 'station-hengshan' }, { destinationStationId: 'station-hengshan' }],
    },
    { stationId: 'station-hangzhou', attempts: [{}, { destinationStationId: 'station-hangzhou' }] },
  ];
  for (const { stationId, attempts } of cases) {
    const directoryStations = DEMO_STATIONS.map((station) => ({
      ...station,
      directoryOnly: station.id === stationId,
    }));
    const saved = await request('/admin/stations', {
      method: 'PUT',
      token: admin,
      body: directoryStations,
    });
    assert.equal(saved.status, 409);
    assert.equal(saved.error.code, 'STATION_IN_USE');
    app.locals.db.prepare("UPDATE settings SET value=? WHERE key='stations'")
      .run(JSON.stringify(directoryStations));
    for (const active of [true, false]) {
      const result = await request('/admin/routes', {
        method: 'PUT',
        token: admin,
        body: [{ ...route, active }],
      });
      assert.equal(result.status, 400);
      assert.equal(result.error.code, 'STATION_DIRECTORY_ONLY');
      assert.deepEqual((await request('/admin/routes', { token: admin })).data, originalRoutes);
    }
    for (const [index, patch] of attempts.entries()) {
      const result = await request('/orders', {
        method: 'POST',
        token: customer,
        body: orderInput({
          ...patch,
          paymentMethod: 'cod',
          idempotencyKey: `directory-blocked-${stationId}-${index}`,
        }),
      });
      assert.equal(result.status, 400);
      assert.equal(result.error.code, 'STATION_DIRECTORY_ONLY');
    }
  }
  assert.equal((await request('/orders', { token: customer })).data.length, originalOrders);
  assert.equal(
    (
      await request('/admin/stations', {
        method: 'PUT',
        token: admin,
        body: DEMO_STATIONS,
      })
    ).status,
    200,
  );
  assert.equal(
    (await request('/admin/routes', { method: 'PUT', token: admin, body: originalRoutes })).status,
    200,
  );
  assert.equal(
    (
      await request('/orders', {
        method: 'POST',
        token: customer,
        body: orderInput({ paymentMethod: 'cod' }),
      })
    ).status,
    201,
  );
});

test('收货站必须沿途顺序晚于寄件站，中途站卸货和到站提醒完整保留', async (t) => {
  const { request, login } = await fixture(t);
  const sender = await login('customer'),
    admin = await login('admin');
  for (const [stationId, destinationStationId] of [
    ['station-xiaofeng', 'station-xiaofeng'],
    ['station-hengshan', 'station-xiaofeng'],
    ['station-xiaofeng', 'station-huzhou'],
  ]) {
    const result = await request('/orders', {
      method: 'POST',
      token: sender,
      body: orderInput({
        stationId,
        destinationStationId,
        paymentMethod: 'cod',
      }),
    });
    assert.equal(result.status, 400);
    assert.equal(result.error.code, 'DESTINATION_STATION_INVALID');
  }
  const destination = {
    ...DEMO_STATIONS.find((station) => station.id === 'station-hengshan'),
    contactName: '测试提货联系人',
    phone: '13800138103',
  };
  await request('/admin/stations', {
    method: 'PUT',
    token: admin,
    body: DEMO_STATIONS.map((station) => (station.id === destination.id ? destination : station)),
  });
  const created = await request('/orders', {
    method: 'POST',
    token: sender,
    body: orderInput({
      destinationStationId: 'station-hengshan',
      paymentMethod: 'cod',
    }),
  });
  assert.equal(created.status, 201);
  const id = created.data.id;
  assert.equal(created.data.destinationStationId, 'station-hengshan');
  assert.equal(created.data.destinationStationSnapshot.contactName, '测试提货联系人');
  await request(`/admin/orders/${id}/assign`, {
    method: 'POST',
    token: admin,
    body: { courierId: 'demo-courier' },
  });
  for (const status of ['picked_up', 'in_transit', 'delivering'])
    await request(`/orders/${id}/events`, {
      method: 'POST',
      token: admin,
      body: { status, description: '物流站点状态已更新', ...(status === 'picked_up' ? { actualWeight: 1 } : {}) },
    });
  const detail = await request(`/orders/${id}`, { token: sender });
  assert.equal(detail.data.events[0].location, '定陶区中转站（示例）');
  const recipient = (
    await request('/auth/demo', {
      method: 'POST',
      body: { role: 'customer', persona: 'recipient' },
    })
  ).data.token;
  const notes = (await request('/notifications', { token: recipient })).data;
  const arrived = notes.find((note) => note.orderId === id && note.title === '货物到站待取');
  assert.match(arrived.content, /定陶区中转站/);
  assert.match(arrived.content, /测试提货联系人/);
  assert.match(arrived.content, /13800138103/);
  const publicTracking = await request(
    `/tracking?waybillNo=${created.data.waybillNo}&phoneLast4=8000`,
  );
  assert.equal(publicTracking.data[0].destinationStationSnapshot.id, 'station-hengshan');
  assert.equal(publicTracking.data[0].recipient.detail, undefined);
  const seedDetail = await request('/orders/demo-order-1', {
    token: recipient,
  });
  assert.equal(seedDetail.data.destinationStationSnapshot.id, 'station-hangzhou');
});

test('验证过手机号的收件人可查看收件运单与提醒，不能付款取消，未验证号码不授予权限', async (t) => {
  const { app, request, login } = await fixture(t);
  const sender = await login('customer');
  const recipientLogin = await request('/auth/demo', {
    method: 'POST',
    body: { role: 'customer', persona: 'recipient' },
  });
  const token = recipientLogin.data.token;
  assert.equal(recipientLogin.data.user.phoneVerified, true);
  assert.equal((await request('/orders?direction=received', { token })).data.length, 4);
  assert.equal((await request('/orders?direction=sent', { token })).data.length, 0);
  assert.equal((await request('/orders/demo-order-1', { token })).status, 200);
  assert.equal((await request('/orders/demo-order-4/pay', { method: 'POST', token })).status, 404);
  assert.equal(
    (
      await request('/orders/demo-order-2/cancel', {
        method: 'POST',
        token,
        body: {},
      })
    ).status,
    404,
  );
  assert.equal((await request('/notifications', { token: sender })).data.length, 0);
  const notes = (await request('/notifications', { token })).data;
  assert.equal(notes.length, 4);
  assert.equal(
    (
      await request(`/notifications/${notes[0].id}/read`, {
        method: 'PATCH',
        token: sender,
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await request(`/notifications/${notes[0].id}/read`, {
        method: 'PATCH',
        token,
      })
    ).status,
    200,
  );
  assert.equal(
    (await request('/notifications', { token })).data.find((note) => note.id === notes[0].id)
      .isRead,
    true,
  );
  await request('/orders', {
    method: 'POST',
    token: sender,
    body: orderInput({ paymentMethod: 'cod' }),
  });
  assert.equal((await request('/notifications', { token })).data.length, 5);
  app.locals.db.prepare('UPDATE users SET phone_verified=0 WHERE id=?').run('demo-recipient');
  assert.deepEqual((await request('/orders?direction=received', { token })).data, []);
  assert.equal((await request('/orders/demo-order-1', { token })).status, 404);
  assert.deepEqual((await request('/notifications', { token })).data, []);
});

test('正式个人账号收件按运单关联，通知与查件随授权调整', async (t) => {
  const password = 'FixtureRecipient123!';
  const { app, request } = await fixture(t, {
    demoMode: false,
    adminUsername: 'recipient-fixture-admin',
    adminPassword: password,
    bookingClock: () => new Date('2026-11-20T00:00:00Z'),
  });
  const post = (path, token, body) => request(path, { method: 'POST', token, body });
  async function register(username) {
    const result = await post('/auth/customer/register', undefined, { username, password });
    assert.equal(result.status, 201);
    assert.equal(result.data.user.username, username);
    assert.equal(result.data.user.phoneVerified, false);
    return result.data.token;
  }
  const sender = await register('linked_sender');
  const first = await register('linked_receiver');
  const second = await register('other_receiver');
  const verified = await register('verified_receiver');
  app.locals.db.prepare('UPDATE users SET phone=?,phone_verified=1 WHERE username=?')
    .run(demoRecipient.phone, 'customer/verified_receiver');
  const admin = (await post('/auth/login', undefined, { username: 'recipient-fixture-admin', password })).data.token;
  const stations = DEMO_STATIONS.map((station) => ({
    ...station,
    contactName: '测试站点人员',
    phone: demoSender.phone,
  }));
  assert.equal((await request('/admin/stations', { method: 'PUT', token: admin, body: stations })).status, 200);
  const routes = DEMO_ROUTES.map((route) => ({
    ...route,
    driverName: '测试运输员',
    driverPhone: demoSender.phone,
    vehicleNo: '测试车辆',
    departureTime: '10:00',
    cutoffTime: '09:30',
    stops: route.stops.map((stop, index) => ({
      ...stop,
      contactName: '测试站点人员',
      phone: demoSender.phone,
      arrivalTime: `${10 + index}:00`,
    })),
  }));
  assert.equal((await request('/admin/routes', { method: 'PUT', token: admin, body: routes })).status, 200);
  const input = orderInput({ paymentMethod: 'cod', bookingDate: '2026-11-20' });
  const created = await post('/orders', sender, input);
  assert.equal(created.status, 201, JSON.stringify(created));
  const other = await post('/orders', sender, { ...input, idempotencyKey: 'second-same-number' });
  assert.equal(other.status, 201, JSON.stringify(other));
  const orderPath = `/orders/${created.data.id}`;
  const linkPath = orderPath + '/recipient-account';
  const received = (token) => request('/orders?direction=received', { token });
  const tracking = (token) => request(`/tracking?phoneLast4=${demoRecipient.phone.slice(-4)}`, { token });
  const inbox = (token) => request('/notifications', { token });

  assert.deepEqual((await received(first)).data, []);
  assert.equal((await received(verified)).data.length, 2);
  assert.equal((await post(linkPath, first, { username: 'linked_receiver' })).status, 404);
  const assigned = await post(linkPath, sender, { username: 'LINKED_RECEIVER' });
  assert.equal(assigned.status, 200, JSON.stringify(assigned));
  assert.equal(assigned.data.recipientAccount.username, 'linked_receiver');
  const detail = await request(orderPath, { token: first });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.recipientAccount, undefined);
  assert.deepEqual((await received(first)).data.map((order) => order.id), [created.data.id]);
  assert.deepEqual((await tracking(first)).data.map((order) => order.waybillNo), [created.data.waybillNo]);
  assert.deepEqual((await received(verified)).data.map((order) => order.id), [other.data.id]);
  assert.equal((await request(orderPath, { token: verified })).status, 404);
  assert.equal((await post(orderPath + '/cancel', first, { reason: '无权取消' })).status, 404);
  assert.equal((await post(orderPath + '/pay', first, {})).status, 404);

  const note = (await inbox(first)).data[0];
  assert.equal(note.orderId, created.data.id);
  assert.equal((await request(`/notifications/${note.id}/read`, { method: 'PATCH', token: verified })).status, 404);
  assert.equal((await request(`/notifications/${note.id}/read`, { method: 'PATCH', token: first })).status, 200);
  assert.deepEqual((await inbox(verified)).data.map((item) => item.orderId), [other.data.id]);
  assert.equal((await post(linkPath, sender, { username: 'other_receiver' })).status, 200);
  assert.equal((await request(orderPath, { token: first })).status, 404);
  assert.deepEqual((await inbox(first)).data, []);
  assert.equal((await inbox(second)).data[0].isRead, false);
  assert.equal((await request(orderPath, { token: second })).status, 200);
});

test('正式手机号只能经微信服务器验证，模板配置缺失不假成功', async (t) => {
  const { app, request } = await fixture(t, {
    demoMode: false,
    adminUsername: 'real-admin',
    adminPassword: 'RealAdministrator123!',
  });
  app.locals.db
    .prepare(
      'INSERT INTO users(id,username,password_hash,openid,name,phone,role,created_at) VALUES (?,?,?,?,?,?,?,?)',
    )
    .run(
      'real-receiver',
      'real-receiver',
      hashPassword('ReceiverPass123!'),
      'openid-real-user',
      '收件人',
      '13900139000',
      'customer',
      new Date().toISOString(),
    );
  const token = (
    await request('/auth/login', {
      method: 'POST',
      body: { username: 'real-receiver', password: 'ReceiverPass123!' },
    })
  ).data.token;
  assert.equal(
    (
      await request('/me', {
        method: 'PATCH',
        token,
        body: { name: '姓名可更新' },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request('/me', {
        method: 'PATCH',
        token,
        body: { phone: '13800138000' },
      })
    ).status,
    403,
  );
  assert.equal((await request('/me', { token })).data.phoneVerified, false);
  assert.equal(
    (
      await request('/auth/wechat-phone', {
        method: 'POST',
        token,
        body: { code: 'fake-phone-code' },
      })
    ).status,
    503,
  );
  assert.equal(
    (
      await request('/subscriptions', {
        method: 'POST',
        token,
        body: { templateId: 'fake-template' },
      })
    ).error.code,
    'SUBSCRIPTION_NOT_CONFIGURED',
  );
});

test('微信订阅只在到站消费，短暂繁忙重试，平台拒绝和未知响应记录失败', async (t) => {
  const sent = [],
    counters = { token: 0, phone: 0 };
  const responses = [
    { errcode: -1 },
    { errcode: 0 },
    { errcode: 43101 },
    {},
    { errcode: -1 },
    { errcode: -1 },
    { errcode: -1 },
    { errcode: -1 },
  ];
  const fetchImpl = async (url, options = {}) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/cgi-bin/token') {
      counters.token++;
      return {
        ok: true,
        json: async () => ({
          access_token: 'server-token-never-to-client',
          expires_in: 7200,
        }),
      };
    }
    if (parsed.pathname === '/wxa/business/getuserphonenumber') {
      counters.phone++;
      return {
        ok: true,
        json: async () => ({
          errcode: 0,
          phone_info: { purePhoneNumber: '13900139000', countryCode: '86' },
        }),
      };
    }
    sent.push(JSON.parse(options.body));
    return { ok: true, json: async () => responses[sent.length - 1] };
  };
  const { app, request, login } = await fixture(t, {
    wechat: {
      appid: 'test-app',
      secret: 'server-secret',
      templateId: 'template-real',
      fields: {
        character_string1: 'waybillNo',
        thing2: 'statusLabel',
        thing3: 'stationName',
        time4: 'updatedAt',
      },
      fetchImpl,
    },
  });
  app.locals.db
    .prepare('UPDATE users SET openid=?,phone_verified=0 WHERE id=?')
    .run('receiver-openid', 'demo-recipient');
  const recipient = (
    await request('/auth/demo', {
      method: 'POST',
      body: { role: 'customer', persona: 'recipient' },
    })
  ).data.token;
  const sender = await login('customer');
  assert.equal(
    (
      await request('/auth/wechat-phone', {
        method: 'POST',
        token: recipient,
        body: { code: 'real-phone-code' },
      })
    ).data.phoneVerified,
    true,
  );
  assert.equal(counters.phone, 1);
  assert.equal((await request('/config')).data.subscriptionEnabled, true);
  assert.equal(
    (
      await request('/subscriptions', {
        method: 'POST',
        token: recipient,
        body: { templateId: 'template-real' },
      })
    ).status,
    201,
  );
  const admin = await login('admin');
  const subscribe = (orderId) => request('/subscriptions', {
    method: 'POST',
    token: recipient,
    body: { templateId: 'template-real', orderId },
  });
  const event = async (order, status) => {
    const result = await request(`/orders/${order.id}/events`, {
      method: 'POST',
      token: admin,
      body: { status, description: '据现场情况登记物流进度', actualWeight: 1 },
    });
    assert.equal(result.status, 200, JSON.stringify(result));
  };
  const outbox = async (orderId) => (
    await request('/admin/notification-outbox', { token: admin })
  ).data.find((item) => item.orderId === orderId);
  const createAndDispatch = async (number, orderSubscription = true) => {
    const result = await request('/orders', {
      method: 'POST',
      token: sender,
      body: orderInput({ paymentMethod: 'cod', idempotencyKey: `test-arrival-${number}` }),
    });
    assert.equal(result.status, 201, JSON.stringify(result));
    const order = result.data;
    if (orderSubscription) assert.equal((await subscribe(order.id)).status, 201);
    const assigned = await request(`/admin/orders/${order.id}/assign`, {
      method: 'POST',
      token: admin,
      body: { courierId: 'demo-courier' },
    });
    assert.equal(assigned.status, 200);
    await event(order, 'picked_up');
    await event(order, 'in_transit');
    assert.equal(await outbox(order.id), undefined);
    const inbox = (await request('/notifications', { token: recipient })).data;
    assert.equal(inbox.filter((item) => item.orderId === order.id && item.title === '货物待交件').length, 1);
    return order;
  };
  const first = await createAndDispatch(1, false);
  assert.equal(sent.length, 0);
  await event(first, 'delivering');
  const waitingRetry = await outbox(first.id);
  assert.equal(waitingRetry.status, 'pending');
  assert.equal(waitingRetry.providerCode, '-1');
  assert.equal(waitingRetry.attempts, 1);
  app.locals.db.prepare('UPDATE notification_outbox SET next_attempt_at=0 WHERE id=?').run(waitingRetry.id);
  await app.locals.drainOutbox();
  const delivered = await outbox(first.id);
  assert.deepEqual([delivered.status, delivered.providerCode, delivered.attempts], ['sent', '0', 2]);
  assert.equal(sent[0].touser, 'receiver-openid');
  assert.equal(sent[0].data.character_string1.value, first.waybillNo);
  assert.equal(sent[0].data.thing2.value, '到站待取');
  assert.equal(sent[0].data.thing3.value, first.destinationStationSnapshot.name);
  assert.equal(sent[0].page, `pages/order-detail/index?id=${first.id}&notice=arrival`);
  assert.equal(counters.token, 1);
  assert.equal((await subscribe(first.id)).error.code, 'ARRIVAL_ALREADY_HANDLED');

  const second = await createAndDispatch(2);
  await event(second, 'delivering');
  const rejected = await outbox(second.id);
  assert.deepEqual([rejected.status, rejected.providerCode, rejected.attempts], ['failed', '43101', 1]);
  assert.equal(rejected.canRetry, false);

  const third = await createAndDispatch(3);
  await event(third, 'delivering');
  const unknown = await outbox(third.id);
  assert.deepEqual([unknown.status, unknown.providerCode, unknown.attempts], ['failed', 'UNKNOWN_RESPONSE', 1]);
  await app.locals.drainOutbox();
  assert.equal(sent.length, 4);

  const fourth = await createAndDispatch(4);
  await event(fourth, 'delivering');
  for (let i = 0; i < 2; i++) {
    app.locals.db.prepare('UPDATE notification_outbox SET next_attempt_at=0 WHERE order_id=?').run(fourth.id);
    await app.locals.drainOutbox();
  }
  const exhausted = await outbox(fourth.id);
  assert.deepEqual([exhausted.status, exhausted.attempts, exhausted.canRetry], ['failed', 3, true]);
  const retryPath = `/admin/notification-outbox/${exhausted.id}/retry`;
  assert.equal((await request(retryPath, { method: 'POST', token: admin })).status, 200);
  const manualFailure = await outbox(fourth.id);
  assert.deepEqual([manualFailure.status, manualFailure.attempts, manualFailure.canRetry], ['failed', 4, false]);
  assert.equal((await request(retryPath, { method: 'POST', token: admin })).status, 409);
  assert.equal(sent.length, 8);
  assert.equal(JSON.stringify(await request('/config')).includes('server-secret'), false);
});
