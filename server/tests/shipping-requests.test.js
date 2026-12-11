import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../app.js';
import { demoSender, demoRecipient } from '../db.js';
import { DEMO_ROUTES, DEMO_STATIONS } from '../network.js';

const password = 'FixtureLogistics1!';
const originId = 'station-xiaofeng';
const destinationId = 'station-hangzhou';
const directoryId = 'fixture-directory';
const day = '2026-11-20';
const customerApi = '/shipping-requests';
const adminApi = '/admin/shipping-requests';
const form = {
  destination: '牡丹区',
  senderName: demoSender.name,
  senderPhone: demoSender.phone,
  recipientName: demoRecipient.name,
  recipientPhone: demoRecipient.phone,
  goods: '测试包裹',
  weight: 1,
  idempotencyKey: 'shipping-test-request-1',
};
const selection = {
  routeId: 'route-anji-hangzhou',
  stationId: originId,
  destinationStationId: destinationId,
  bookingDate: day,
};

async function fixture(t, options) {
  const app = createApp({
    dbPath: ':memory:',
    demoMode: false,
    environment: 'test',
    adminUsername: 'fixture-admin',
    adminPassword: password,
    authRateLimit: 100,
    bookingClock: () => new Date(day + 'T00:00:00Z'),
    ...options,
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
  async function call(path, { method = 'GET', token, body } = {}) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { http: response.status, ...(await response.json()) };
  }
  const post = (path, token, body) => call(path, { method: 'POST', token, body });
  async function login(username) {
    const result = await post('/auth/login', null, { username, password });
    assert.equal(result.http, 200, JSON.stringify(result));
    return result.data.token;
  }
  async function register(username) {
    const result = await post('/auth/customer/register', null, { username, password });
    assert.equal(result.http, 201, JSON.stringify(result));
    return result.data.token;
  }
  async function saveCatalog(path, token, items) {
    const { data } = await call(path + '?format=versioned', { token });
    const result = await call(path, { method: 'PUT', token, body: { items, revision: data.revision } });
    assert.equal(result.http, 200, JSON.stringify(result));
  }
  return { call, post, login, register, saveCatalog };
}

async function setupNetwork(saveCatalog, admin, bookingMode = 'fixed') {
  const phone = demoSender.phone;
  const stationData = DEMO_STATIONS.map((station) => ({ ...station, contactName: '测试联系人', phone }));
  await saveCatalog('/admin/stations', admin, [
    ...stationData,
    { ...stationData[0], id: directoryId, name: '测试通讯录网点', directoryOnly: true },
  ]);
  await saveCatalog('/admin/routes', admin, DEMO_ROUTES.map((route) => ({
    ...route,
    bookingMode,
    driverName: '测试司机',
    driverPhone: phone,
    vehicleNo: '测试车辆',
    departureTime: bookingMode === 'fixed' ? '10:00' : '按预约排班',
    ...(bookingMode === 'fixed' ? { cutoffTime: '09:30' } : { schedule: '按预约排班' }),
    stops: route.stops.map((station, index) => ({
      ...station, contactName: '测试联系人', phone,
      arrivalTime: bookingMode === 'fixed' ? `${10 + index}:00` : '按预约排班',
    })),
  })));
}

test('正式个人账号提交通讯录寄件需求，运营出方案，确认一次后贯通核重运输到付签收', async (t) => {
  const { call, post, login, register, saveCatalog } = await fixture(t);
  const [admin, customer, other] = await Promise.all([
    login('fixture-admin'), register('fixture_sender'), register('fixture_other'),
  ]);
  assert.equal((await post('/auth/demo', null, { role: 'customer' })).http, 404);
  await setupNetwork(saveCatalog, admin, 'by_request');
  const publicRoutes = await call('/routes');
  assert.equal(publicRoutes.data.length, 2);
  assert(publicRoutes.data.every((route) => route.bookingAvailability.available));
  const directOrder = await post('/orders', customer, {
    ...selection, sender: demoSender, recipient: demoRecipient, goods: form.goods,
    paymentMethod: 'cod', weight: 1, idempotencyKey: 'direct-booking-by-request',
  });
  assert.equal(directOrder.error.code, 'ROUTE_BY_REQUEST');

  const payload = { ...form, stationId: directoryId };
  const created = await post(customerApi, customer, payload);
  assert.equal(created.http, 201, JSON.stringify(created));
  const id = created.data.id;
  assert.equal(created.data.origin, '测试通讯录网点');
  assert.equal(created.data.requestedStationName, '测试通讯录网点');
  assert.equal(created.data.revision, 1);
  assert.equal((await post(customerApi, customer, payload)).data.id, id);
  assert.equal((await post(customerApi, customer, { ...payload, weight: 2 })).http, 409);
  assert.equal((await call(customerApi, { token: other })).data.total, 0);
  assert.equal((await call(adminApi + '?status=pending', { token: admin })).data.total, 1);
  assert.equal((await post(`${customerApi}/${id}/confirm`, other, { revision: 1 })).http, 404);
  assert.equal((await post(`${adminApi}/${id}/offer`, customer, { ...selection, revision: 1 })).http, 403);
  assert.equal((await post(`${adminApi}/${id}/offer`, admin, { ...selection, stationId: directoryId, revision: 1 })).http, 400);
  assert.equal((await post(`${adminApi}/${id}/offer`, admin, { ...selection, destinationStationId: originId, revision: 1 })).http, 400);
  const original = await post(`${adminApi}/${id}/offer`, admin, { ...selection, revision: 1 });
  assert.equal(original.http, 200);
  assert.equal(original.data.offer.stationAddress, undefined);
  const stationAddress = '测试交件地点一号';
  const destinationStationAddress = '测试取货地点二号';
  const proposal = await post(`${adminApi}/${id}/offer`, admin, {
    ...selection,
    revision: original.data.revision,
    stationAddress,
    destinationStationAddress,
  });
  assert.equal(proposal.http, 200, JSON.stringify(proposal));
  assert.equal(proposal.data.offer.amountCents, 1200);
  assert.equal(proposal.data.offer.stationAddress, stationAddress);
  assert.equal(proposal.data.offer.destinationStationAddress, destinationStationAddress);
  assert.equal((await post(`${customerApi}/${id}/confirm`, customer, { revision: original.data.revision })).http, 409);
  assert.equal((await post(`${customerApi}/${id}/cancel`, customer, { revision: 1 })).http, 409);
  const confirm = () => post(`${customerApi}/${id}/confirm`, customer, { revision: proposal.data.revision });
  const [first, repeat] = await Promise.all([confirm(), confirm()]);
  assert.equal(first.http, 200, JSON.stringify(first));
  assert.equal(first.data.status, 'booked');
  assert.equal(first.data.orderId, repeat.data.orderId);
  assert.equal((await call('/orders', { token: customer })).data.length, 1);
  const orderPath = '/orders/' + first.data.orderId;
  const initial = (await call(orderPath, { token: customer })).data;
  assert.equal(initial.routeSnapshot.bookingDate, day);
  assert.equal(initial.routeSnapshot.bookingSource, 'shipping_request');
  assert.equal(initial.stationSnapshot.address, stationAddress);
  assert.equal(initial.destinationStationSnapshot.address, destinationStationAddress);
  assert.equal(initial.sender.detail, stationAddress);
  assert.equal(initial.recipient.detail, destinationStationAddress);
  assert.equal(initial.paymentMethod, 'cod');
  assert.equal(initial.weighingRequired, true);
  const linked = await post(orderPath + '/recipient-account', customer, { username: 'fixture_other' });
  assert.equal(linked.http, 200, JSON.stringify(linked));
  assert((await call('/orders?direction=received', { token: other })).data.some(({ id }) => id === initial.id));

  const courier = await post('/admin/couriers', admin, {
    name: '测试司机', username: 'fixture-courier', password, phone: demoSender.phone,
  });
  assert.equal(courier.http, 201, JSON.stringify(courier));
  async function stationAccount(username, stationId) {
    const response = await post('/admin/station-accounts', admin, {
      name: '测试站点人员', username, password, stationId,
    });
    assert.equal(response.http, 201, JSON.stringify(response));
    return login(username);
  }
  const [senderStation, receiverStation, driver] = await Promise.all([
    stationAccount('fixture-origin', originId),
    stationAccount('fixture-destination', destinationId),
    login('fixture-courier'),
  ]);
  async function record(token, status, extras = {}) {
    const result = await post(orderPath + '/events', token, {
      status, description: '正式模式测试物流进度', ...extras,
    });
    assert.equal(result.http, 200, JSON.stringify(result));
    return result.data;
  }
  const weighed = await record(senderStation, 'picked_up', { actualWeight: 2.5 });
  assert.equal(weighed.amountCents, 2000);
  const assigned = await post('/admin' + orderPath + '/assign', admin, { courierId: courier.data.id });
  assert.equal(assigned.http, 200, JSON.stringify(assigned));
  await record(senderStation, 'in_transit');
  assert((await call('/courier/tasks?group=transit', { token: driver })).data.items.some(({ id }) => id === first.data.orderId));
  await record(receiverStation, 'delivering');
  const inbox = await call('/notifications', { token: other });
  assert(inbox.data.some(({ orderId, title }) => orderId === initial.id && title === '货物到站待取'));
  const recipientOrder = await call(orderPath, { token: other });
  assert.match(recipientOrder.data.pickupCode, /^\d{6}$/);
  const delivered = await record(receiverStation, 'delivered', {
    codCollected: true, paymentChannel: 'cash',
    pickupCode: recipientOrder.data.pickupCode,
  });
  assert.equal(delivered.paymentStatus, 'paid');
  assert.equal(delivered.codPayment.amountCents, 2000);
  const tracking = await call(`/tracking?waybillNo=${initial.waybillNo}&phoneLast4=${form.senderPhone.slice(-4)}`, { token: customer });
  assert.equal(tracking.http, 200, JSON.stringify(tracking));
  assert.equal(tracking.data[0].status, 'delivered');
  assert(tracking.data[0].events.some(({ status }) => status === 'picked_up'));
});

test('报价变动和预约过期需重新发方案，支持取消、拒绝和分页', async (t) => {
  let current = new Date(day + 'T00:00:00Z');
  const { call, post, login, register, saveCatalog } = await fixture(t, { bookingClock: () => current });
  const [admin, customer] = await Promise.all([login('fixture-admin'), register('fixture_sender')]);
  await setupNetwork(saveCatalog, admin);
  const makeRequest = (key) => post(customerApi, customer, { ...form, origin: '曹县', idempotencyKey: key });
  const request = await makeRequest('reprice-case');
  const path = '/' + request.data.id;
  const issue = (revision, bookingDate) => post(adminApi + path + '/offer', admin, { ...selection, revision, bookingDate });
  const confirm = (revision) => post(customerApi + path + '/confirm', customer, { revision });
  const offer = await issue(request.data.revision, day);
  assert.equal(offer.http, 200, JSON.stringify(offer));
  const { data: rates } = await call('/admin/pricing', { token: admin });
  assert.equal((await call('/admin/pricing', { method: 'PUT', token: admin, body: { ...rates, sameProvinceBaseCents: 1500 } })).http, 200);
  assert.equal((await confirm(offer.data.revision)).error.code, 'SHIPPING_OFFER_CHANGED');
  const repriced = await issue(offer.data.revision, day);
  assert.equal(repriced.data.offer.amountCents, 1500);
  current = new Date(day + 'T02:01:00Z');
  assert.equal((await confirm(repriced.data.revision)).error.code, 'SHIPPING_OFFER_UNAVAILABLE');
  assert.equal((await call('/orders', { token: customer })).data.length, 0);
  const renewed = await issue(repriced.data.revision, '2026-11-21');
  assert.equal(renewed.http, 200, JSON.stringify(renewed));
  const cancelled = await post(customerApi + path + '/cancel', customer, { revision: renewed.data.revision });
  assert.equal(cancelled.data.status, 'cancelled');
  assert.equal((await post(customerApi + path + '/cancel', customer, { revision: renewed.data.revision })).data.status, 'cancelled');
  const decline = await makeRequest('decline-case');
  const denied = await post(adminApi + '/' + decline.data.id + '/decline', admin, {
    reason: '所需服务暂未覆盖该区域', revision: decline.data.revision,
  });
  assert.equal(denied.data.status, 'declined');
  assert.equal((await call(customerApi + '?status=declined&page=2', { token: customer })).data.total, 1);
  assert.equal((await call(customerApi + '?status=declined&page=2', { token: customer })).data.items.length, 0);
});
