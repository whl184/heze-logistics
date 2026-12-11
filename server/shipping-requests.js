import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError, fail, parse, shipmentWeight } from './domain.js';
import { now, transaction } from './db.js';

const requestStatuses = ['pending', 'offered', 'declined', 'cancelled', 'booked'];
const reviewableStatuses = ['pending', 'offered'];
const text = (max) => z.string().trim().min(1, '请填写完整信息').max(max);
const phone = z.string().trim().regex(/^1[3-9]\d{9}$/, '请输入正确的中国大陆手机号');
const createSchema = z.object({
  stationId: z.string().trim().max(80).nullish().transform((value) => value || null),
  origin: z.string().trim().max(80).optional().default(''),
  destination: text(80),
  senderName: text(30),
  senderPhone: phone,
  recipientName: text(30),
  recipientPhone: phone,
  goods: text(60),
  weight: shipmentWeight,
  idempotencyKey: z.string().trim().min(8).max(100),
}).refine(({ origin, stationId }) => Boolean(origin || stationId), {
  path: ['origin'],
  message: '请填写出发地或选择寄件网点',
});
const listSchema = z.object({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  status: z.enum(['all', ...requestStatuses]).default('all'),
});
const revisionSchema = z.object({ revision: z.number().int().positive() });
const offerSchema = revisionSchema.extend({
  routeId: text(80),
  stationId: text(80),
  destinationStationId: text(80),
  bookingDate: z.iso.date(),
  stationAddress: z.string().trim().max(160).optional(),
  destinationStationAddress: z.string().trim().max(160).optional(),
});
const declineSchema = revisionSchema.extend({ reason: text(300) });

function requestFromRow(row) {
  const form = JSON.parse(row.form_json);
  return {
    id: row.id,
    ...form,
    origin: form.origin || row.requested_station_name,
    requestedStationName: row.requested_station_name,
    status: row.status,
    revision: row.revision,
    offer: row.offer_json ? JSON.parse(row.offer_json) : null,
    reason: row.reason,
    orderId: row.order_id,
    createdAt: row.created_at,
  };
}

function checkRevision(row, revision, allowedStatuses) {
  if (row.revision !== revision)
    fail(409, '寄件需求已有更新，请刷新后重试', 'SHIPPING_REQUEST_CONFLICT');
  if (!allowedStatuses.includes(row.status))
    fail(409, '寄件需求当前状态不能执行此操作', 'SHIPPING_REQUEST_INVALID_STATUS');
}

export function registerShippingRequests({
  app, db, role, send, audit, stations, prepareShippingRequest, createOrder,
}) {
  const customerList = '/api/shipping-requests';
  const adminList = '/api/admin/shipping-requests';

  function getRequest(id, userId = null) {
    const row = db.prepare('SELECT * FROM shipping_requests WHERE id=?').get(id);
    if (!row || (userId !== null && row.user_id !== userId))
      fail(404, '寄件需求不存在', 'SHIPPING_REQUEST_NOT_FOUND');
    return row;
  }

  function listRequests(req, res) {
    const { page, status } = parse(listSchema, req.query);
    const clauses = [];
    const values = [];
    if (req.user.role === 'customer') {
      clauses.push('user_id=?');
      values.push(req.user.id);
    }
    if (status !== 'all') {
      clauses.push('status=?');
      values.push(status);
    }
    const where = clauses.length ? ' WHERE ' + clauses.join(' AND ') : '';
    const pageSize = 20;
    const { total } = db.prepare('SELECT COUNT(*) AS total FROM shipping_requests' + where)
      .get(...values);
    const rows = db.prepare('SELECT * FROM shipping_requests' + where +
      ' ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?')
      .all(...values, pageSize, (page - 1) * pageSize);
    send(res, { items: rows.map(requestFromRow), total, page, pageSize });
  }

  app.get(customerList, role('customer'), listRequests);
  app.get(adminList, role('admin'), listRequests);

  app.post(customerList, role('customer'), (req, res) => {
    const { idempotencyKey, ...form } = parse(createSchema, req.body);
    const body = JSON.stringify(form);
    const result = transaction(db, () => {
      const existing = db.prepare('SELECT * FROM shipping_requests WHERE user_id=? AND idempotency_key=?')
        .get(req.user.id, idempotencyKey);
      if (existing) {
        if (existing.form_json !== body)
          fail(409, '此提交编号已用于其他寄件需求，请刷新后重试', 'IDEMPOTENCY_CONFLICT');
        return { row: existing, created: false };
      }
      const station = form.stationId ? stations().find((item) => item.id === form.stationId) : null;
      if (form.stationId && !station) fail(400, '所选网点已更新，请重新选择', 'STATION_NOT_FOUND');
      const id = randomUUID();
      db.prepare(`INSERT INTO shipping_requests (
        id,user_id,idempotency_key,form_json,requested_station_name,created_at
      ) VALUES (?,?,?,?,?,?)`).run(id, req.user.id, idempotencyKey, body, station?.name || '', now());
      audit(req.user.id, 'create_shipping_request', id);
      return { row: getRequest(id), created: true };
    });
    send(res, requestFromRow(result.row), result.created ? 201 : 200);
  });

  app.post(adminList + '/:id/offer', role('admin'), (req, res) => {
    const { revision, ...selection } = parse(offerSchema, req.body);
    const result = transaction(db, () => {
      const row = getRequest(req.params.id);
      checkRevision(row, revision, reviewableStatuses);
      const { offer } = prepareShippingRequest({ ...requestFromRow(row), userId: row.user_id }, selection);
      db.prepare(`UPDATE shipping_requests SET status='offered',offer_json=?,revision=revision+1
        WHERE id=?`).run(JSON.stringify(offer), row.id);
      audit(req.user.id, 'offer_shipping_request', row.id);
      return getRequest(row.id);
    });
    send(res, requestFromRow(result));
  });

  app.post(adminList + '/:id/decline', role('admin'), (req, res) => {
    const { revision, reason } = parse(declineSchema, req.body);
    const result = transaction(db, () => {
      const row = getRequest(req.params.id);
      checkRevision(row, revision, reviewableStatuses);
      db.prepare(`UPDATE shipping_requests SET status='declined',reason=?,offer_json=NULL,
        revision=revision+1 WHERE id=?`).run(reason, row.id);
      audit(req.user.id, 'decline_shipping_request', row.id);
      return getRequest(row.id);
    });
    send(res, requestFromRow(result));
  });

  app.post(customerList + '/:id/cancel', role('customer'), (req, res) => {
    const { revision } = parse(revisionSchema, req.body);
    const result = transaction(db, () => {
      const row = getRequest(req.params.id, req.user.id);
      if (row.status === 'cancelled') return row;
      checkRevision(row, revision, reviewableStatuses);
      db.prepare(`UPDATE shipping_requests SET status='cancelled',revision=revision+1 WHERE id=?`)
        .run(row.id);
      audit(req.user.id, 'cancel_shipping_request', row.id);
      return getRequest(row.id);
    });
    send(res, requestFromRow(result));
  });

  app.post(customerList + '/:id/confirm', role('customer'), (req, res) => {
    const { revision } = parse(revisionSchema, req.body);
    const result = transaction(db, () => {
      const row = getRequest(req.params.id, req.user.id);
      if (row.status === 'booked') return row;
      checkRevision(row, revision, ['offered']);
      const request = requestFromRow(row);
      let prepared;
      try {
        prepared = prepareShippingRequest({ ...request, userId: row.user_id }, request.offer);
      } catch (error) {
        if (error instanceof AppError && error.status === 400)
          fail(409, '原预约方案已无法使用，请联系运营更新后再确认', 'SHIPPING_OFFER_UNAVAILABLE');
        throw error;
      }
      if (JSON.stringify(prepared.offer) !== row.offer_json)
        fail(409, '线路或预估运费已更新，请等待运营重新报价', 'SHIPPING_OFFER_CHANGED');
      const { id: orderId } = createOrder(row.user_id, prepared.input, prepared);
      db.prepare(`UPDATE shipping_requests SET status='booked',order_id=?,revision=revision+1
        WHERE id=?`).run(orderId, row.id);
      audit(req.user.id, 'confirm_shipping_request', row.id, orderId);
      return getRequest(row.id);
    });
    send(res, requestFromRow(result));
  });
}
