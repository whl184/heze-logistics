import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../app.js';
import { demoSender, demoRecipient } from '../db.js';
import { DEMO_ROUTES } from '../network.js';

async function setup(t) {
  const app = createApp({
    dbPath: ':memory:',
    demoMode: true,
    environment: 'test',
    authRateLimit: 500,
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((done) => {
      server.close(done);
      server.closeAllConnections();
    });
    app.locals.close();
  });
  async function request(endpoint, token, body, method = body ? 'POST' : 'GET', expected = 200) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api' + endpoint, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(
      response.status,
      expected,
      method + ' ' + endpoint + ' ' + (result.error?.message || ''),
    );
    return result.data;
  }
  const sign = async (role) => (await request('/auth/demo', null, { role })).token;
  const admin = await sign('admin'),
    courier = await sign('courier'),
    sender = await sign('customer');
  const route = DEMO_ROUTES[0],
    origin = route.stops[0].stationId,
    destination = route.stops.at(-1).stationId;
  async function staff(stationId, key) {
    const username = 'fixture-' + key,
      password = 'Fixture-Staff-2026!';
    const { id } = await request(
      '/admin/station-accounts',
      admin,
      { name: key, username, password, stationId },
      'POST',
      201,
    );
    const { token } = await request('/auth/login', null, { username, password });
    return { id, token, username, password };
  }
  async function order(key, dest = destination) {
    return request(
      '/orders',
      sender,
      {
        sender: demoSender,
        recipient: demoRecipient,
        goods: '工作交接测试',
        weight: 0.9,
        routeId: route.id,
        stationId: origin,
        destinationStationId: dest,
        paymentMethod: 'cod',
        idempotencyKey: 'ops-order-' + key,
      },
      'POST',
      201,
    );
  }
  const event = (id, user, status, fields = {}, expected = 200) =>
    request(
      '/orders/' + id + '/events',
      user,
      { status, description: '测试交接操作', ...fields },
      'POST',
      expected,
    );
  const assign = (id) =>
    request('/admin/orders/' + id + '/assign', admin, { courierId: 'demo-courier' });
  return {
    request,
    admin,
    courier,
    sender,
    staff,
    order,
    event,
    assign,
    route,
    origin,
    destination,
  };
}

test('站点分工贯通核重、发运交接、提货站实收签收和停用账号', async (t) => {
  const { request, admin, staff, order, event, assign, origin, destination } = await setup(t);
  const from = await staff(origin, 'origin'),
    to = await staff(destination, 'destination');
  const { id } = await order('signature');
  assert.ok(
    (await request('/station/tasks?q=&history=0', from.token)).items.some((o) => o.id === id),
  );
  await event(id, from.token, 'picked_up', { actualWeight: 2.5 });
  assert.equal((await request('/orders/' + id, from.token)).amountCents, 2000);
  await assign(id);
  await event(id, from.token, 'in_transit');
  await event(id, to.token, 'delivering');
  await event(id, to.token, 'delivered', {
    manualVerification: {
      receiverName: '陈先生',
      phoneLast4: demoRecipient.phone.slice(-4),
      note: '当面核实姓名及收件人委托',
    },
    codCollected: true,
    paymentChannel: 'cash',
  });
  const result = await request('/orders/' + id, to.token);
  assert.equal(result.paymentStatus, 'paid');
  assert.equal(result.codPayment.amountCents, 2000);
  assert.equal(result.deliveryReceipt.receiverName, '陈先生');
  assert.ok((await request('/station/tasks?history=1', to.token)).items.some((o) => o.id === id));
  await request(
    '/admin/station-accounts/' + from.id,
    admin,
    { enabled: false, stationId: origin },
    'PATCH',
  );
  await request('/station/tasks', from.token, undefined, 'GET', 401);
});

test('异常单暂停普通履约，可恢复、改站或退回并登记退回交接', async (t) => {
  const { request, admin, courier, sender, staff, order, event, assign, route, origin } =
    await setup(t);
  const from = await staff(origin, 'returns');
  const { id } = await order('returns');
  await event(id, from.token, 'picked_up', { actualWeight: 1 });
  await assign(id);
  const path = '/orders/' + id + '/exceptions';
  const open = (type) => request(path, sender, { type, note: '已联系当事人登记处理' }, 'POST', 201);
  const close = (issue, action, user = admin, extra = {}) =>
    request(path + '/' + issue.id + '/resolve', user, {
      action,
      note: '核实后登记本次处理结果',
      ...extra,
    });
  const damaged = await open('damage');
  await event(id, courier, 'in_transit', {}, 409);
  await close(damaged, 'resume');
  assert.equal((await request('/orders/' + id, sender)).status, 'picked_up');
  const redirected = await open('redirect');
  await close(redirected, 'redirect', admin, { stationId: route.stops[1].stationId });
  assert.equal(
    (await request('/orders/' + id, sender)).destinationStationId,
    route.stops[1].stationId,
  );
  await event(id, courier, 'in_transit');
  await event(id, courier, 'delivering');
  const refused = await open('refused');
  await close(refused, 'return');
  assert.equal((await request('/orders/' + id, sender)).status, 'returning');
  await close(refused, 'returned', from.token);
  const returned = await request('/orders/' + id, sender);
  assert.equal(returned.status, 'returned');
  assert.equal(returned.paymentStatus, 'voided');
  assert.equal(returned.activeException, null);
});

test('遗失结案可追溯，后续普通签收无法覆盖结案', async (t) => {
  const { request, admin, sender, event, order } = await setup(t);
  const { id } = await order('lost');
  await event(id, admin, 'picked_up', { actualWeight: 1 });
  const path = '/orders/' + id + '/exceptions';
  const issue = await request(
    path,
    admin,
    { type: 'missing', note: '盘点后二次查找未找到' },
    'POST',
    201,
  );
  await request(path + '/' + issue.id + '/resolve', admin, {
    action: 'lost',
    note: '同寄件人确认遗失，赔付已另行登记',
  });
  const result = await request('/orders/' + id, sender);
  assert.equal(result.status, 'lost');
  assert.equal(result.events[0].title, '已报失结案');
  await event(id, admin, 'delivered', {}, 409);
});
