import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../app.js';

const password = 'StaffFixture2026!';
const anotherPassword = 'StaffFixtureNew2026!';
const phone = '13900139000';
const applyPath = '/auth/staff-applications';
const reviewPath = '/admin/staff-applications';
const stationId = 'fixture-active-station';
const station = {
  id: stationId, name: '测试运营站', province: '山东省', city: '菏泽市',
  district: '曹县', address: '测试运营站点', hours: '测试营业时间', phone, services: ['站点寄件'],
};
const directory = { ...station, id: 'fixture-directory-station', name: '测试通讯录', directoryOnly: true };

async function fixture(t) {
  const app = createApp({
    dbPath: ':memory:', environment: 'test', demoMode: false,
    authRateLimit: 100, adminUsername: 'fixture-admin', adminPassword: password,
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
  async function request(path, { method = 'GET', body, token } = {}) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { http: response.status, ...(await response.json()) };
  }
  const post = (path, body, token) => request(path, { method: 'POST', body, token });
  const login = (username, secret = password) => post('/auth/login', { username, password: secret });
  const adminResult = await login('fixture-admin');
  assert.equal(adminResult.http, 200);
  const admin = adminResult.data.token;
  async function saveStations(items) {
    const { data } = await request('/admin/stations?format=versioned', { token: admin });
    const result = await request('/admin/stations', {
      method: 'PUT', token: admin, body: { revision: data.revision, items },
    });
    assert.equal(result.http, 200, JSON.stringify(result));
  }
  return { request, post, login, admin, saveStations };
}

test('运输员申请只保留一个待审记录，审批一次后获得运输权限', async (t) => {
  const { request, post, login, admin } = await fixture(t);
  const application = { username: 'Courier_Account', password, role: 'courier', name: '测试运输员', phone };
  assert.equal((await post(applyPath, { ...application, username: 'fixture-admin' })).http, 409);
  const submit = () => post(applyPath, application);
  const submitted = await Promise.all([submit(), submit()]);
  assert.deepEqual(submitted.map((result) => result.http).sort(), [200, 201]);
  const record = submitted[0].data;
  assert.deepEqual(submitted[1].data, record);
  assert.equal(record.status, 'pending');
  assert.equal(record.username, 'courier_account');
  assert.equal(record.password, undefined);
  assert.equal(record.password_hash, undefined);
  assert.equal((await login(application.username)).http, 401);
  assert.equal((await request('/admin/couriers', { token: admin })).data.length, 0);
  assert.equal((await post('/admin/couriers', application, admin)).http, 409);
  assert.equal((await post(applyPath, { ...application, name: '待审改名' })).error.code, 'STAFF_APPLICATION_PENDING');

  const wrong = await post(applyPath + '/status', { username: application.username, password: anotherPassword });
  const unknown = await post(applyPath + '/status', { username: 'no-such-worker', password: anotherPassword });
  assert.equal(wrong.http, 401);
  assert.deepEqual(wrong, unknown);
  const applicantStatus = await post(applyPath + '/status', { username: application.username, password });
  assert.deepEqual(applicantStatus.data, record);

  const customer = await post('/auth/customer/register', { username: 'fixture_customer', password });
  assert.equal((await request(reviewPath, { token: customer.data.token })).http, 403);
  const listing = await request(reviewPath + '?status=pending&page=1', { token: admin });
  assert.deepEqual(listing.data, { items: [record], total: 1, page: 1, pageSize: 20 });
  const route = reviewPath + '/' + record.id + '/review';
  const approve = () => post(route, { decision: 'approved', revision: record.revision }, admin);
  const reviewed = await Promise.all([approve(), approve()]);
  assert(reviewed.every((result) => result.http === 200));
  assert.deepEqual(reviewed[0].data, reviewed[1].data);
  assert.equal(reviewed[0].data.status, 'approved');
  const state = await post(applyPath + '/status', { username: application.username, password });
  assert.deepEqual(state.data, reviewed[0].data);
  const account = await login(application.username);
  assert.equal(account.http, 200);
  assert.equal(account.data.user.role, 'courier');
  assert.equal((await request('/courier/tasks', { token: account.data.token })).http, 200);
  assert.equal((await request('/admin/couriers', { token: admin })).data.length, 1);
});

test('站点申请可查看退回说明、修正重提和更换密码，审批复核运营站点', async (t) => {
  const { request, post, login, admin, saveStations } = await fixture(t);
  await saveStations([station, directory]);
  const application = { username: 'station-account', password, role: 'station', name: '测试站点人员', phone };
  for (const invalidId of [null, directory.id]) {
    const invalid = await post(applyPath, { ...application, stationId: invalidId });
    assert.equal(invalid.error.code, 'STAFF_APPLICATION_STATION_INVALID');
  }
  const submitted = await post(applyPath, { ...application, stationId });
  assert.equal(submitted.http, 201);
  const record = submitted.data;
  assert.equal(record.stationName, station.name);
  assert.equal((await post('/admin/station-accounts', { ...application, stationId }, admin)).http, 409);
  const route = reviewPath + '/' + record.id + '/review';
  const rejected = await post(route, { decision: 'rejected', revision: 1, reason: '请核对员工姓名' }, admin);
  assert.equal(rejected.http, 200);
  assert.equal(rejected.data.reason, '请核对员工姓名');
  assert.equal((await post(applyPath + '/status', { username: application.username, password })).data.reason, rejected.data.reason);
  assert.equal((await login(application.username)).http, 401);

  const corrected = { ...application, name: '修正后的姓名', stationId, newPassword: anotherPassword };
  const changedRole = await post(applyPath, { ...corrected, role: 'courier' });
  assert.equal(changedRole.error.code, 'STAFF_APPLICATION_ROLE_MISMATCH');
  const resubmitted = await post(applyPath, corrected);
  assert.equal(resubmitted.http, 200);
  assert.equal(resubmitted.data.id, record.id);
  assert.equal(resubmitted.data.status, 'pending');
  assert.equal(resubmitted.data.reason, '');
  assert.equal(resubmitted.data.revision, 3);
  assert.deepEqual((await post(applyPath, corrected)).data, resubmitted.data);
  assert.equal((await post(applyPath + '/status', { username: application.username, password })).http, 401);
  assert.equal((await post(route, { decision: 'approved', revision: 1 }, admin)).error.code, 'STAFF_APPLICATION_CONFLICT');
  await saveStations([directory]);
  assert.equal((await post(route, { decision: 'approved', revision: 3 }, admin)).error.code, 'STAFF_APPLICATION_STATION_INVALID');
  assert.equal((await login(application.username, anotherPassword)).http, 401);
  await saveStations([{ ...station, name: '更新后的运营站' }, directory]);
  const approved = await post(route, { decision: 'approved', revision: 3 }, admin);
  assert.equal(approved.http, 200);
  assert.equal(approved.data.stationName, '更新后的运营站');
  const account = await login(application.username, anotherPassword);
  assert.equal(account.http, 200);
  assert.equal(account.data.user.role, 'station');
  assert.equal(account.data.user.stationId, stationId);
  assert.equal((await request('/admin/station-accounts', { token: admin })).data.length, 1);
  assert.equal((await request(reviewPath + '?status=pending&page=1', { token: admin })).data.total, 0);
});
