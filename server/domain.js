import { z } from 'zod';

export const STATUS_LABELS = {
  pending_payment: '待付款',
  pending_pickup: '待交件',
  picked_up: '站点已收件',
  in_transit: '运输中',
  delivering: '到站待取',
  delivered: '已签收',
  exception: '异常待处理',
  returning: '退回途中',
  returned: '已退回',
  lost: '已报失结案',
  cancelled: '已取消',
};
export const NEXT_STATUS = {
  pending_pickup: 'picked_up',
  picked_up: 'in_transit',
  in_transit: 'delivering',
  delivering: 'delivered',
};
export const DEFAULT_PRICING = {
  sameProvinceBaseCents: 1200,
  sameProvinceExtraCents: 400,
  crossProvinceBaseCents: 1800,
  crossProvinceExtraCents: 800,
  expressBaseCents: 2200,
  expressExtraCents: 1000,
};
export class AppError extends Error {
  constructor(status, message, code = 'BUSINESS_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export const fail = (status, message, code) => {
  throw new AppError(status, message, code);
};
const requiredText = (max = 80) => z.string().trim().min(1, '请填写完整信息').max(max);
export const shipmentWeight = z.coerce.number().positive('重量必须大于0').max(1000, '单件重量不能超过1000kg');
export const addressSchema = z.object({
  name: requiredText(30),
  phone: z.string().regex(/^1[3-9]\d{9}$/, '请输入正确的中国大陆手机号'),
  province: requiredText(30),
  city: requiredText(30),
  district: requiredText(30),
  detail: requiredText(160),
  isDefault: z.boolean().optional().default(false),
});
export const quoteSchema = z.object({
  sender: z.object({ province: requiredText(30), city: requiredText(30).optional() }).passthrough(),
  recipient: z
    .object({ province: requiredText(30), city: requiredText(30).optional() })
    .passthrough(),
  weight: shipmentWeight,
  service: z.enum(['standard', 'express']).default('standard'),
  insuredValue: z.coerce.number().min(0).max(100000).optional().default(0),
  couponCode: z.string().trim().max(40).optional().default(''),
  volume: z
    .object({
      length: z.coerce.number().positive().max(1000),
      width: z.coerce.number().positive().max(1000),
      height: z.coerce.number().positive().max(1000),
    })
    .optional(),
});
export const orderSchema = quoteSchema.extend({
  sender: addressSchema,
  recipient: addressSchema,
  goods: requiredText(60),
  remark: z.string().trim().max(300).optional().default(''),
  pickupTime: z.string().trim().max(80).optional().default('按线路班次到站交件'),
  bookingDate: z.iso.date().optional(),
  routeId: requiredText(80),
  stationId: requiredText(80),
  destinationStationId: requiredText(80).optional(),
  pickupMethod: z.literal('station_dropoff').default('station_dropoff'),
  paymentMethod: z.enum(['online', 'cod']).default('online'),
  idempotencyKey: z.string().trim().min(8).max(100),
});
export const pricingSchema = z.object(
  Object.fromEntries(
    Object.keys(DEFAULT_PRICING).map((key) => [key, z.number().int().min(100).max(100000)]),
  ),
);
export function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success)
    fail(400, result.error.issues[0]?.message || '参数格式错误', 'VALIDATION_ERROR');
  return result.data;
}
export function calculateQuote(input, pricing = DEFAULT_PRICING, coupon = null) {
  const data = parse(quoteSchema, input);
  const volumeWeight = data.volume
    ? (data.volume.length * data.volume.width * data.volume.height) / 6000
    : 0;
  const chargeableWeight = Math.ceil(Math.max(data.weight, volumeWeight));
  if (chargeableWeight > 1000) fail(400, '计费重量不能超过1000kg', 'VALIDATION_ERROR');
  const sameProvince = data.sender.province === data.recipient.province;
  const baseCents =
    data.service === 'express'
      ? pricing.expressBaseCents
      : sameProvince
        ? pricing.sameProvinceBaseCents
        : pricing.crossProvinceBaseCents;
  const extraRate =
    data.service === 'express'
      ? pricing.expressExtraCents
      : sameProvince
        ? pricing.sameProvinceExtraCents
        : pricing.crossProvinceExtraCents;
  const extraCents = Math.max(0, chargeableWeight - 1) * extraRate;
  const insuranceCents = data.insuredValue
    ? Math.max(100, Math.ceil(data.insuredValue * 0.003 * 100))
    : 0;
  const subtotalCents = baseCents + extraCents + insuranceCents;
  if (data.couponCode && !coupon) fail(400, '优惠券不存在或已使用', 'COUPON_UNAVAILABLE');
  if (coupon && subtotalCents < coupon.minSpendCents)
    fail(400, `该优惠券需满${coupon.minSpendCents / 100}元可用`, 'COUPON_MINIMUM');
  const discountCents = coupon ? Math.min(coupon.discountCents, subtotalCents - 1) : 0;
  return {
    baseCents,
    extraCents,
    insuranceCents,
    discountCents,
    totalCents: subtotalCents - discountCents,
    chargeableWeight,
    volumeWeight: Math.round(volumeWeight * 100) / 100,
    eta:
      data.service === 'express' ? '预计次日达' : sameProvince ? '预计1–2天送达' : '预计2–3天送达',
    service: data.service,
  };
}
