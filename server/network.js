import { z } from 'zod';
import { directoryPhonePattern, isStationSourceUrl } from '../shared/station-catalog.js';

const text = (max = 100) => z.string().trim().min(1).max(max);
const clockTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const arrivalClockTime = /^(?:约\s*)?(?:[01]\d|2[0-3]):[0-5]\d$/;
const shanghaiClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function validRouteTimes(route, demoMode) {
  if (route.bookingMode === 'by_request') {
    const flexibleTime = (value) => !value || value === '待配置' || value === '按预约排班';
    const timedDeparture = clockTime.test(route.departureTime);
    return (
      (flexibleTime(route.departureTime) || timedDeparture) &&
      route.stops.every((stop) => flexibleTime(stop.arrivalTime) || arrivalClockTime.test(stop.arrivalTime)) &&
      (!route.cutoffTime || !timedDeparture || route.cutoffTime <= route.departureTime)
    );
  }
  const exampleTime = demoMode && route.departureTime === '待配置';
  return (
    (exampleTime || clockTime.test(route.departureTime)) &&
    route.stops.every((stop) =>
      arrivalClockTime.test(stop.arrivalTime) || (exampleTime && stop.arrivalTime === '待配置'),
    ) &&
    Boolean(route.schedule) &&
    (exampleTime || !['待配置', '按预约排班'].includes(route.schedule)) &&
    (!route.cutoffTime || (!exampleTime && route.cutoffTime <= route.departureTime))
  );
}

export function routeBookingAvailability(route, instant = new Date()) {
  const parts = Object.fromEntries(
    shanghaiClock.formatToParts(instant).map(({ type, value }) => [type, value]),
  );
  const today = [parts.year, parts.month, parts.day].join('-');
  const weekdays = new Set(route.serviceWeekdays || [1, 2, 3, 4, 5, 6, 7]);
  const closures = new Set(route.closedDates || []);
  const cutoffTime = route.cutoffTime || (clockTime.test(route.departureTime) ? route.departureTime : '');
  const cutoffPassed = cutoffTime && [parts.hour, parts.minute].join(':') >= cutoffTime;
  const day = new Date(`${today}T00:00:00Z`);
  const dates = [];
  let todayReason = '';
  for (let index = 0; index < 30; index++) {
    const date = day.toISOString().slice(0, 10);
    const weekday = day.getUTCDay() || 7;
    if (closures.has(date) || !weekdays.has(weekday)) {
      if (!index) todayReason = '今日停班';
    } else if (!index && cutoffPassed) {
      todayReason = '今日已过交件截止时间';
    } else {
      dates.push(date);
    }
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return {
    available: dates.length > 0,
    dates,
    nextDate: dates[0] || '',
    todayReason,
    cutoffTime,
    reason: dates.length ? '' : '未来30天暂无可登记班次，请联系站点确认',
  };
}
export const mapPointSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export const stationSchema = z.object({
  id: text(80),
  name: text(80),
  province: text(30),
  city: text(30),
  district: text(30),
  address: text(160),
  contactName: z.string().trim().max(30).default(''),
  phone: z
    .string()
    .refine((value) => value === '' || /^[\d-]{5,20}$/.test(value), '联系电话格式不正确'),
  phones: z
    .array(
      z
        .string()
        .trim()
        .regex(directoryPhonePattern, '请填写中国大陆手机号或带0530区号的座机'),
    )
    .max(20)
    .default([]),
  destinations: z.array(text(160)).max(100).default([]),
  sourceUrl: z
    .string()
    .trim()
    .max(2048)
    .refine(isStationSourceUrl, '来源链接需为有效网页地址')
    .optional(),
  sourceDate: z.string().trim().max(40).optional(),
  sourceName: z.string().trim().max(80).optional(),
  checkedAt: z
    .string()
    .trim()
    .pipe(z.union([z.literal(''), z.iso.date()]))
    .optional(),
  sourceNote: z.string().trim().max(1000).optional(),
  directoryOnly: z.boolean().default(false),
  hours: text(60),
  services: z.array(z.string().max(30)).max(10),
  latitude: mapPointSchema.shape.latitude.optional(),
  longitude: mapPointSchema.shape.longitude.optional(),
});
export const routeSchema = z.object({
  id: text(80),
  name: text(100),
  origin: text(80),
  destination: text(80),
  bookingMode: z.enum(['fixed', 'by_request']).default('fixed'),
  stops: z
    .array(
      z.object({
        name: text(80),
        address: text(160),
        contactName: z.string().trim().max(30).default(''),
        phone: z
          .string()
          .refine((value) => value === '' || /^[\d-]{5,20}$/.test(value), '联系电话格式不正确'),
        arrivalTime: z.string().trim().max(30).default(''),
        stationId: text(80).optional(),
      }),
    )
    .min(2)
    .max(40),
  departureTime: z.string().trim().max(30).default(''),
  schedule: z.string().trim().max(100).default(''),
  cutoffTime: z.string().trim().regex(clockTime, '交件截止时间请填写 24 小时制 HH:mm').optional(),
  closedDates: z.array(z.iso.date()).max(366, '最多配置366个停班日期').optional(),
  serviceWeekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7).optional(),
  driverName: z.string().trim().max(30).default(''),
  driverPhone: z
    .string()
    .refine((value) => value === '' || /^1[3-9]\d{9}$/.test(value), '司机手机号格式不正确'),
  vehicleNo: z.string().trim().max(30).default(''),
  trackingCourierId: text(80).optional(),
  mapPath: z.array(mapPointSchema).min(2).max(1000).optional(),
  priceNote: text(200),
  active: z.boolean().default(true),
});
export const uniqueItems = (schema, max = 200) =>
  z
    .array(schema)
    .max(max)
    .refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length, '编号不能重复');
export const DEMO_STATIONS = [
  {
    id: 'station-xiaofeng',
    name: '曹县寄件点（示例）',
    province: '山东省',
    city: '菏泽市',
    district: '曹县',
    latitude: 34.8268,
    longitude: 115.5482,
    address: '示例点位，非真实营业地址',
    contactName: '',
    phone: '',
    hours: '营业时间待配置',
    services: ['站点寄件', '货物暂存', '到站自提'],
  },
  {
    id: 'station-hengshan',
    name: '定陶区中转站（示例）',
    province: '山东省',
    city: '菏泽市',
    district: '定陶区',
    latitude: 35.1063,
    longitude: 115.5823,
    address: '示例点位，非真实营业地址',
    contactName: '',
    phone: '',
    hours: '营业时间待配置',
    services: ['站点寄件', '到站自提'],
  },
  {
    id: 'station-dipu',
    name: '郓城县寄件点（示例）',
    province: '山东省',
    city: '菏泽市',
    district: '郓城县',
    latitude: 35.5992,
    longitude: 115.9441,
    address: '示例点位，非真实营业地址',
    contactName: '',
    phone: '',
    hours: '营业时间待配置',
    services: ['站点寄件', '货物中转', '到站自提'],
  },
  {
    id: 'station-hangzhou',
    name: '牡丹城区到货站（示例）',
    province: '山东省',
    city: '菏泽市',
    district: '牡丹区',
    latitude: 35.2473,
    longitude: 115.4402,
    address: '示例点位，非真实营业地址',
    contactName: '',
    phone: '',
    hours: '营业时间待配置',
    services: ['到站自提', '货物中转'],
  },
  {
    id: 'station-huzhou',
    name: '鄄城县中转站（示例）',
    province: '山东省',
    city: '菏泽市',
    district: '鄄城县',
    latitude: 35.5634,
    longitude: 115.5166,
    address: '示例点位，非真实营业地址',
    contactName: '',
    phone: '',
    hours: '营业时间待配置',
    services: ['站点寄件', '到站自提'],
  },
];
const stop = (id, arrivalTime) => {
  const station = DEMO_STATIONS.find((item) => item.id === id);
  return {
    stationId: station.id,
    name: station.name,
    address: station.address,
    contactName: station.contactName,
    phone: station.phone,
    arrivalTime,
  };
};
export const DEMO_ROUTES = [
  {
    id: 'route-anji-hangzhou',
    name: '曹县 → 定陶 → 牡丹城区',
    origin: '菏泽市曹县',
    destination: '菏泽市牡丹区',
    stops: [
      stop('station-xiaofeng', '待配置'),
      stop('station-hengshan', '待配置'),
      stop('station-hangzhou', '待配置'),
    ],
    departureTime: '待配置',
    schedule: '示例线路，实际发车班次待运营确认',
    driverName: '',
    driverPhone: '',
    vehicleNo: '',
    priceNote: '体验估价，实际承运及运费待运营配置',
    active: true,
  },
  {
    id: 'route-anji-huzhou',
    name: '郓城 → 鄄城 → 牡丹城区',
    origin: '菏泽市郓城县',
    destination: '菏泽市牡丹区',
    stops: [
      stop('station-dipu', '待配置'),
      stop('station-huzhou', '待配置'),
      stop('station-hangzhou', '待配置'),
    ],
    departureTime: '待配置',
    schedule: '示例线路，实际发车班次待运营确认',
    driverName: '',
    driverPhone: '',
    vehicleNo: '',
    priceNote: '体验估价，实际承运及运费待运营配置',
    active: true,
  },
];
