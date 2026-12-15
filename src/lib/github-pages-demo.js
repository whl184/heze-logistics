const stations = [
  {
    id: 'station-caoxian',
    name: '曹县寄件点',
    province: '山东省',
    city: '菏泽市',
    district: '曹县',
    address: '交件前请确认具体地点',
    contactName: '乡运通服务站',
    phone: '',
    hours: '08:00–18:00',
    services: ['站点寄件', '到站自提'],
    directoryOnly: false,
    latitude: 34.8268,
    longitude: 115.5482,
  },
  {
    id: 'station-dingtao',
    name: '定陶区中转站',
    province: '山东省',
    city: '菏泽市',
    district: '定陶区',
    address: '交件前请确认具体地点',
    contactName: '乡运通服务站',
    phone: '',
    hours: '08:00–18:00',
    services: ['货物中转', '到站自提'],
    directoryOnly: false,
    latitude: 35.1063,
    longitude: 115.5823,
  },
  {
    id: 'station-mudan',
    name: '牡丹城区到货站',
    province: '山东省',
    city: '菏泽市',
    district: '牡丹区',
    address: '交件前请确认具体地点',
    contactName: '乡运通服务站',
    phone: '',
    hours: '08:00–18:00',
    services: ['到站自提', '货物中转'],
    directoryOnly: false,
    latitude: 35.2473,
    longitude: 115.4402,
  },
  {
    id: 'station-yuncheng',
    name: '郓城县寄件点',
    province: '山东省',
    city: '菏泽市',
    district: '郓城县',
    address: '交件前请确认具体地点',
    contactName: '乡运通服务站',
    phone: '',
    hours: '08:00–18:00',
    services: ['站点寄件', '到站自提'],
    directoryOnly: false,
    latitude: 35.5992,
    longitude: 115.9441,
  },
  {
    id: 'station-juancheng',
    name: '鄄城县中转站',
    province: '山东省',
    city: '菏泽市',
    district: '鄄城县',
    address: '交件前请确认具体地点',
    contactName: '乡运通服务站',
    phone: '',
    hours: '08:00–18:00',
    services: ['货物中转', '到站自提'],
    directoryOnly: false,
    latitude: 35.5634,
    longitude: 115.5166,
  },
];

const routeAvailability = {
  available: true,
  dates: ['2026-12-15', '2026-12-16', '2026-12-17'],
  nextDate: '2026-12-15',
  schedule: '每天一班',
  cutoffTime: '07:30',
  reason: '',
};

const makeRoute = (id, name, origin, destination, stopIds, vehicleNo) => ({
  id,
  name,
  origin,
  destination,
  bookingMode: 'fixed',
  departureTime: '08:00',
  schedule: '每天一班',
  serviceWeekdays: [1, 2, 3, 4, 5, 6, 7],
  driverName: '示例运输员',
  driverPhone: '',
  vehicleNo,
  priceNote: '演示线路，实际承运和运费以运营确认结果为准',
  active: true,
  bookingAvailability: routeAvailability,
  trackingCourierId: `demo-${id}`,
  stops: stopIds.map((stationId, index) => {
    const station = stations.find((item) => item.id === stationId);
    return {
      stationId,
      name: station.name,
      address: station.address,
      contactName: station.contactName,
      phone: station.phone,
      arrivalTime: index === 0 ? '08:00' : `${String(9 + index).padStart(2, '0')}:20`,
    };
  }),
});

const routes = [
  makeRoute(
    'route-caoxian-mudan',
    '曹县 → 定陶 → 牡丹城区',
    '菏泽市曹县',
    '菏泽市牡丹区',
    ['station-caoxian', 'station-dingtao', 'station-mudan'],
    '示例车辆 1',
  ),
  makeRoute(
    'route-yuncheng-mudan',
    '郓城 → 鄄城 → 牡丹城区',
    '菏泽市郓城县',
    '菏泽市牡丹区',
    ['station-yuncheng', 'station-juancheng', 'station-mudan'],
    '示例车辆 2',
  ),
];

const config = {
  demoMode: true,
  operatorName: '菏泽乡运通',
  supportPhone: '',
  paymentEnabled: false,
  wechatEnabled: false,
  subscriptionEnabled: false,
  stationsAreDemo: true,
};

function routeMap(routeId) {
  const route = routes.find((item) => item.id === routeId) || routes[0];
  const routeStations = route.stops.map((stop) => stations.find((station) => station.id === stop.stationId));
  const path = routeStations.map(({ latitude, longitude }) => ({ latitude, longitude }));
  return {
    name: route.name,
    origin: route.origin,
    destination: route.destination,
    vehicleNo: route.vehicleNo,
    path,
    stops: routeStations.map((station) => ({ name: station.name, point: { latitude: station.latitude, longitude: station.longitude } })),
    location: {
      status: 'live',
      vehicleNo: route.vehicleNo,
      position: {
        latitude: path[1]?.latitude || path[0].latitude,
        longitude: path[1]?.longitude || path[0].longitude,
        updatedAt: new Date().toISOString(),
        expiresIn: 60000,
      },
    },
  };
}

export function githubPagesDemoApi(path, options = {}) {
  if (options.method && options.method !== 'GET') throw new Error('GitHub Pages 演示仅支持浏览功能');
  if (path === '/config') return config;
  if (path === '/banners') return [];
  if (path === '/stations') return stations;
  if (path === '/routes') return routes;
  if (path.match(/^\/routes\/[^/]+\/vehicle-map$/)) return routeMap(path.split('/')[2]);
  if (path.match(/^\/routes\/[^/]+\/vehicle-location$/)) return routeMap(path.split('/')[2]).location;
  if (/^\/(orders|notifications|addresses|tickets|shipping-requests)(\?|\/|$)/.test(path)) return [];
  if (path === '/me') throw Object.assign(new Error('演示页面不提供登录功能'), { status: 401 });
  throw Object.assign(new Error('GitHub Pages 演示暂不支持此操作'), { status: 503 });
}
