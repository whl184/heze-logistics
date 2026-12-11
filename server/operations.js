import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { fail, parse } from './domain.js';
import { hashPassword, now, transaction } from './db.js';
import { assertStaffUsernameAvailable } from './staff-applications.js';

const issueTypes = {
  refused: '拒收',
  damage: '破损',
  missing: '疑似遗失',
  overdue: '超期未取',
  redirect: '变更提货站',
  return: '申请退回',
  other: '其他异常',
};
const note = z.string().trim().min(2, '请填写至少两个字的情况说明').max(200);
const pages = z.coerce.number().int().min(1).max(1000000).default(1);

export function initializeOperations(db) {
  const columns = db
    .prepare('PRAGMA table_info(users)')
    .all()
    .map((item) => item.name);
  if (!columns.includes('work_station_id'))
    db.exec('ALTER TABLE users ADD COLUMN work_station_id TEXT');
  if (!columns.includes('station_enabled'))
    db.exec('ALTER TABLE users ADD COLUMN station_enabled INTEGER NOT NULL DEFAULT 1');
  db.exec(`CREATE TABLE IF NOT EXISTS shipment_exceptions (
    id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), type TEXT NOT NULL,
    previous_status TEXT NOT NULL, note TEXT NOT NULL, opened_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL, resolution TEXT, resolution_note TEXT, closed_at TEXT, closed_by TEXT REFERENCES users(id)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_open_shipment_exception ON shipment_exceptions(order_id) WHERE closed_at IS NULL;
  CREATE INDEX IF NOT EXISTS idx_station_origin ON orders(station_id, status);
  CREATE INDEX IF NOT EXISTS idx_station_destination ON orders(destination_station_id, status);`);
}

export function servesOrder(user, row) {
  return (
    user.role === 'station' &&
    Boolean(user.work_station_id && user.station_enabled) &&
    [row.station_id, row.destination_station_id].includes(user.work_station_id)
  );
}

export function checkHandoverStation(user, row, nextStatus) {
  if (user.role !== 'station') return;
  const receiving = ['delivering', 'delivered'].includes(nextStatus);
  if (user.work_station_id !== (receiving ? row.destination_station_id : row.station_id)) {
    fail(
      403,
      receiving ? '由运单上的提货站确认到站或签收' : '由运单上的寄件站确认收件或交给运输员',
      'WRONG_WORK_STATION',
    );
  }
}

export function activeException(db, orderId) {
  return (
    db
      .prepare(
        'SELECT id,type,note,previous_status AS previousStatus FROM shipment_exceptions WHERE order_id=? AND closed_at IS NULL',
      )
      .get(orderId) || null
  );
}

export function registerOperations({
  app,
  db,
  role,
  authorizedOrder,
  addEvent,
  stations,
  audit,
  send,
  demoMode,
}) {
  const realStation = (id) => stations().find((item) => item.id === id && !item.directoryOnly);
  const accounts = () =>
    db
      .prepare(
        "SELECT id,name,username,work_station_id AS stationId,station_enabled AS enabled FROM users WHERE role='station' ORDER BY name,id",
      )
      .all();
  app.get('/api/admin/station-accounts', role('admin'), (_req, res) => send(res, accounts()));
  app.post('/api/admin/station-accounts', role('admin'), (req, res) => {
    const input = parse(
      z.object({
        name: z.string().trim().min(1).max(30),
        stationId: z.string().max(80),
        username: z
          .string()
          .trim()
          .regex(/^[a-zA-Z0-9_-]{3,40}$/, '账号需为3至40个字母、数字、短横线或下划线'),
        password: z.string().min(12, '密码至少12位').max(128),
      }),
      req.body,
    );
    const id = randomUUID();
    transaction(db, () => {
      if (!realStation(input.stationId)) fail(400, '请选择自营业务站点');
      assertStaffUsernameAvailable(db, input.username, 'BUSINESS_ERROR');
      db.prepare(
        "INSERT INTO users(id,name,username,password_hash,role,work_station_id,created_at) VALUES(?,?,?,?,'station',?,?)",
      ).run(id, input.name, input.username, hashPassword(input.password), input.stationId, now());
      audit(req.user.id, 'create_station_account', id, input.stationId);
    });
    send(res, { id }, 201);
  });
  app.patch('/api/admin/station-accounts/:id', role('admin'), (req, res) => {
    const input = parse(
      z.object({
        enabled: z.boolean(),
        stationId: z.string().max(80),
        password: z.string().min(12).max(128).optional(),
      }),
      req.body,
    );
    transaction(db, () => {
      const account = db
        .prepare("SELECT * FROM users WHERE id=? AND role='station'")
        .get(req.params.id);
      if (!account) fail(404, '站点账号不存在');
      if (input.enabled && !realStation(input.stationId)) fail(400, '请选择自营业务站点');
      db.prepare(
        'UPDATE users SET station_enabled=?,work_station_id=?,password_hash=? WHERE id=?',
      ).run(
        Number(input.enabled),
        input.stationId,
        input.password ? hashPassword(input.password) : account.password_hash,
        account.id,
      );
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(account.id);
      audit(
        req.user.id,
        'update_station_account',
        account.id,
        input.enabled ? input.stationId : '停用',
      );
    });
    send(res, { success: true });
  });
  app.get('/api/station/tasks', role('station'), (req, res) => {
    const { page, q, history } = parse(
      z.object({
        page: pages,
        q: z.string().trim().max(80).default(''),
        history: z.enum(['0', '1']).default('0'),
      }),
      req.query,
    );
    const closed = "('cancelled','delivered','returned','lost')";
    const where = `(station_id=? OR destination_station_id=?) AND status ${history === '1' ? 'IN' : 'NOT IN'} ${closed} AND instr(upper(waybill_no), upper(?))>0`;
    const args = [req.user.work_station_id, req.user.work_station_id, q];
    const items = db
      .prepare(
        `SELECT id,waybill_no AS waybillNo,goods,status FROM orders WHERE ${where} ORDER BY created_at DESC,id DESC LIMIT 21 OFFSET ?`,
      )
      .all(...args, (page - 1) * 20);
    send(res, {
      stationName: realStation(req.user.work_station_id)?.name || '站点',
      items: items.slice(0, 20),
      hasMore: items.length > 20,
    });
  });

  const participants = role('customer', 'courier', 'station', 'admin');
  app.post('/api/orders/:id/exceptions', participants, (req, res) => {
    const input = parse(z.object({ type: z.enum(Object.keys(issueTypes)), note }), req.body);
    const id = randomUUID();
    transaction(db, () => {
      const row = authorizedOrder(req, req.params.id);
      if (!['picked_up', 'in_transit', 'delivering'].includes(row.status))
        fail(409, '仅收件后、签收前的包裹可以登记异常');
      if (['refused', 'overdue'].includes(input.type) && row.status !== 'delivering')
        fail(409, '包裹到站后才能登记拒收或超期未取');
      db.prepare(
        'INSERT INTO shipment_exceptions(id,order_id,type,previous_status,note,opened_by,created_at) VALUES(?,?,?,?,?,?,?)',
      ).run(id, row.id, input.type, row.status, input.note, req.user.id, now());
      db.prepare("UPDATE orders SET status='exception',updated_at=? WHERE id=?").run(now(), row.id);
      addEvent(row.id, 'exception', issueTypes[input.type] + '：' + input.note);
      audit(req.user.id, 'report_exception', row.id, id);
    });
    send(res, { id }, 201);
  });
  app.post(
    '/api/orders/:id/exceptions/:caseId/resolve',
    role('admin', 'station', 'courier'),
    (req, res) => {
      const input = parse(
        z.object({
          action: z.enum(['resume', 'redirect', 'return', 'returned', 'lost']),
          note,
          stationId: z.string().max(80).optional(),
        }),
        req.body,
      );
      transaction(db, () => {
        const row = authorizedOrder(req, req.params.id, true);
        const issue = activeException(db, row.id);
        if (!issue || issue.id !== req.params.caseId) fail(409, '异常已处理，请刷新');
        const confirmingReturn = input.action === 'returned';
        if (row.status !== (confirmingReturn ? 'returning' : 'exception'))
          fail(409, '当前运单状态不允许该操作');
        if (!confirmingReturn && req.user.role !== 'admin') fail(403, '请由运营人员审核处理');
        if (
          confirmingReturn &&
          req.user.role === 'station' &&
          row.station_id !== req.user.work_station_id
        )
          fail(403, '请由原寄件站确认退回交接');
        let next = issue.previousStatus;
        let title = '恢复配送',
          location = '';
        if (input.action === 'redirect') {
          const route = JSON.parse(row.route_snapshot_json || 'null');
          const stops = route?.stops || [];
          const start = stops.findIndex((stop) => stop.stationId === row.station_id);
          const destIndex = stops.findIndex((stop) => stop.stationId === input.stationId);
          const oldIndex = stops.findIndex((stop) => stop.stationId === row.destination_station_id);
          const dest = realStation(input.stationId);
          if (
            !dest ||
            start < 0 ||
            destIndex <= start ||
            dest.id === row.destination_station_id ||
            (next === 'delivering' && destIndex <= oldIndex)
          )
            fail(400, '请选择仍可送达的其他沿途自营站');
          const contact = {
            ...JSON.parse(row.recipient_json),
            province: dest.province,
            city: dest.city,
            district: dest.district,
            detail: dest.address,
          };
          db.prepare(
            'UPDATE orders SET destination_station_id=?,destination_station_snapshot_json=?,recipient_json=? WHERE id=?',
          ).run(dest.id, JSON.stringify(dest), JSON.stringify(contact), row.id);
          if (next === 'delivering') next = 'in_transit';
          title = '提货站变更为' + dest.name;
        } else if (input.action === 'return') {
          next = 'returning';
          title = '已安排退回原寄件站';
        } else if (confirmingReturn || input.action === 'lost') {
          next = confirmingReturn ? 'returned' : 'lost';
          title = confirmingReturn ? '已交回原寄件站' : '遗失处理结案';
          if (confirmingReturn)
            location = JSON.parse(row.station_snapshot_json || 'null')?.name || '';
          if (row.payment_method === 'cod' && row.payment_status !== 'paid')
            db.prepare("UPDATE orders SET payment_status='voided' WHERE id=?").run(row.id);
          if (demoMode && row.payment_method === 'online' && row.payment_status === 'paid') {
            db.prepare("UPDATE orders SET payment_status='refunded' WHERE id=?").run(row.id);
            db.prepare('UPDATE coupons SET used_order_id=NULL WHERE used_order_id=?').run(row.id);
          }
        }
        if (next !== 'returning')
          db.prepare(
            'UPDATE shipment_exceptions SET resolution=?,resolution_note=?,closed_by=?,closed_at=? WHERE id=?',
          ).run(input.action, input.note, req.user.id, now(), issue.id);
        db.prepare('UPDATE orders SET status=?,updated_at=? WHERE id=?').run(next, now(), row.id);
        addEvent(row.id, next, title + '：' + input.note, location);
        audit(req.user.id, 'resolve_exception', row.id, input.action + ' ' + issue.id);
      });
      send(res, { success: true });
    },
  );
}
