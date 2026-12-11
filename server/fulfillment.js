import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { calculateQuote, fail, shipmentWeight } from './domain.js';

const paymentChannels = ['cash', 'wechat_offline', 'alipay_offline', 'other'];
export const courierTaskGroups = {
  pickup: ['pending_pickup'],
  transit: ['picked_up', 'in_transit'],
  delivery: ['delivering'],
  exceptions: ['exception', 'returning'],
  completed: ['delivered', 'cancelled', 'returned', 'lost'],
};
export const eventFields = {
  actualWeight: shipmentWeight.optional(),
  pickupCode: z.string().trim().regex(/^\d{6}$/, '请输入6位取件码').optional(),
  manualVerification: z.object({
    receiverName: z.string().trim().min(1, '请填写实际领件人姓名').max(30),
    phoneLast4: z.string().trim().regex(/^\d{4}$/, '请输入收件手机号后4位'),
    note: z.string().trim().min(5, '请说明人工核验依据（至少5个字）').max(160),
  }).optional(),
  paymentChannel: z.enum(paymentChannels).optional(),
  paymentReference: z.string().trim().max(80).optional().default(''),
};

export function registerFulfillment(db, orderId, estimate, pricing, coupon, legacyPricing = false) {
  db.prepare(`INSERT INTO order_fulfillment(
    order_id,estimated_amount_cents,pricing_json,coupon_json,pickup_code,legacy_pricing
  ) VALUES (?,?,?,?,?,?)`).run(
    orderId,
    estimate,
    JSON.stringify(pricing),
    coupon ? JSON.stringify({ discountCents: coupon.discountCents, minSpendCents: 0 }) : null,
    String(randomInt(100000, 1000000)),
    legacyPricing ? 1 : 0,
  );
}

export function migrateFulfillments(db) {
  const { value } = db.prepare("SELECT value FROM settings WHERE key='pricing'").get();
  const pricing = JSON.parse(value);
  const activeOrders = db.prepare(`SELECT o.id,o.amount_cents,o.quote_json,c.discount_cents FROM orders o
    LEFT JOIN order_fulfillment f ON f.order_id=o.id LEFT JOIN coupons c ON c.id=o.coupon_id
    WHERE f.order_id IS NULL AND o.status IN (
      'pending_payment','pending_pickup','picked_up','in_transit','delivering','exception','returning'
    )`).all();
  for (const order of activeOrders) {
    const discountCents = order.discount_cents || JSON.parse(order.quote_json).discountCents;
    registerFulfillment(db, order.id, order.amount_cents, pricing, discountCents ? { discountCents } : null, true);
  }
}

export function fulfillmentFor(db, orderId) {
  return db.prepare('SELECT * FROM order_fulfillment WHERE order_id=?').get(orderId);
}

export function fulfillmentDetails(fulfillment, order, { canViewPickupCode, canReviewEvidence }) {
  if (!fulfillment) return {};
  const receipt = fulfillment.receipt_json ? JSON.parse(fulfillment.receipt_json) : null;
  return {
    estimatedAmountCents: fulfillment.estimated_amount_cents,
    actualWeight: fulfillment.actual_weight,
    weighedAt: fulfillment.weighed_at,
    weighingRequired: order.payment_method === 'cod' && order.status === 'pending_pickup',
    legacyPricing: Boolean(fulfillment.legacy_pricing),
    pickupVerificationRequired: true,
    pickupCode: canViewPickupCode && order.status === 'delivering' ? fulfillment.pickup_code : undefined,
    deliveryReceipt: receipt && {
      method: receipt.method,
      receiverName: receipt.receiverName,
      stationName: receipt.stationName,
      signedAt: receipt.signedAt,
      operatorName: receipt.operatorName,
      verificationNote: canReviewEvidence ? receipt.verificationNote : undefined,
    },
    codPayment: receipt?.payment && {
      amountCents: receipt.payment.amountCents,
      channel: receipt.payment.channel,
      collectedAt: receipt.payment.collectedAt,
      reference: canReviewEvidence ? receipt.payment.reference : undefined,
    },
  };
}

export function weighOrder(db, fulfillment, order, actualWeight, stamp) {
  if (!fulfillment || order.payment_method !== 'cod') return;
  if (actualWeight === undefined) fail(400, '请先登记站点核实的实际重量', 'ACTUAL_WEIGHT_REQUIRED');
  const quote = calculateQuote(
    {
      sender: JSON.parse(order.sender_json),
      recipient: JSON.parse(order.recipient_json),
      service: order.service,
      insuredValue: order.insured_value,
      volume: order.volume_json ? JSON.parse(order.volume_json) : undefined,
      weight: actualWeight,
    },
    JSON.parse(fulfillment.pricing_json),
    fulfillment.coupon_json ? JSON.parse(fulfillment.coupon_json) : null,
  );
  db.prepare('UPDATE orders SET amount_cents=?,quote_json=? WHERE id=?')
    .run(quote.totalCents, JSON.stringify(quote), order.id);
  db.prepare('UPDATE order_fulfillment SET actual_weight=?,weighed_at=? WHERE order_id=?')
    .run(actualWeight, stamp, order.id);
  return quote.totalCents;
}

export function pickupError(db, fulfillment, order, input) {
  if (!fulfillment) return null;
  if (input.manualVerification && input.pickupCode)
    return [400, '请选择一种取件核验方式', 'PICKUP_METHOD_CONFLICT'];
  if (!input.manualVerification && !input.pickupCode)
    return [400, '请核对取件码或记录人工核验凭证', 'PICKUP_VERIFICATION_REQUIRED'];
  if (input.manualVerification) {
    if (input.manualVerification.phoneLast4 !== order.recipient_phone.slice(-4))
      return [400, '收件手机号尾号不一致', 'PICKUP_PHONE_MISMATCH'];
    return null;
  }
  const currentTime = Date.now();
  if (fulfillment.pickup_blocked_until > currentTime)
    return [429, '取件码尝试次数过多，请稍后重试或由工作人员人工核验', 'PICKUP_CODE_LOCKED'];
  if (input.pickupCode === fulfillment.pickup_code) return null;
  const failedChecks = fulfillment.pickup_blocked_until ? 1 : fulfillment.failed_pickup_checks + 1;
  db.prepare('UPDATE order_fulfillment SET failed_pickup_checks=?,pickup_blocked_until=? WHERE order_id=?')
    .run(failedChecks, failedChecks >= 5 ? currentTime + 15 * 60 * 1000 : 0, order.id);
  return [400, '取件码不正确，请与收件人核对', 'PICKUP_CODE_INCORRECT'];
}

export function recordPickup(db, fulfillment, order, input, operator, location, stamp) {
  if (!fulfillment) return;
  const payment = order.payment_method === 'cod' ? {
    amountCents: order.amount_cents,
    channel: input.paymentChannel,
    reference: input.paymentReference,
    collectedAt: stamp,
  } : null;
  const receipt = {
    method: input.manualVerification ? 'manual' : 'code',
    receiverName: input.manualVerification?.receiverName || JSON.parse(order.recipient_json).name,
    verificationNote: input.manualVerification?.note,
    stationName: location,
    signedAt: stamp,
    operatorId: operator.id,
    operatorName: operator.name,
    payment,
  };
  db.prepare('UPDATE order_fulfillment SET receipt_json=?,collected_at=? WHERE order_id=?')
    .run(JSON.stringify(receipt), payment?.collectedAt || null, order.id);
}

export function collectionReport(db, date, page, pageSize) {
  const from = new Date(`${date}T00:00:00+08:00`);
  const to = new Date(from.getTime() + 86400000);
  const bounds = [from.toISOString(), to.toISOString()];
  const filter = `FROM orders o LEFT JOIN order_fulfillment f ON f.order_id=o.id
    WHERE o.payment_method='cod' AND o.payment_status='paid'
      AND coalesce(f.collected_at,o.updated_at)>=? AND coalesce(f.collected_at,o.updated_at)<?`;
  const { total, amountCents } = db.prepare(`SELECT COUNT(*) AS total,
    coalesce(SUM(o.amount_cents),0) AS amountCents ${filter}`).get(...bounds);
  const rows = db.prepare(`SELECT o.waybill_no,o.amount_cents,
    coalesce(f.collected_at,o.updated_at) AS collected_at,f.receipt_json ${filter}
    ORDER BY collected_at DESC,o.id DESC LIMIT ? OFFSET ?`)
    .all(...bounds, pageSize, (page - 1) * pageSize);
  return {
    date, page, pageSize, total, amountCents,
    items: rows.map((row) => {
      const receipt = row.receipt_json ? JSON.parse(row.receipt_json) : null;
      return {
        waybillNo: row.waybill_no,
        amountCents: row.amount_cents,
        collectedAt: row.collected_at,
        stationName: receipt?.stationName || '',
        operatorName: receipt?.operatorName || '',
        channel: receipt?.payment?.channel || '',
        reference: receipt?.payment?.reference || '',
      };
    }),
  };
}
