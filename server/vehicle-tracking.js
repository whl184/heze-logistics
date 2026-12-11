import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { transaction } from './db.js';
import { fail, parse } from './domain.js';
import { mapPointSchema } from './network.js';

const freshnessMs = 60_000;
const sharingIdSchema = z.uuid();
const noStore = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

export function registerVehicleTracking({ app, db, role, send, stations, clock = Date.now }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS vehicle_locations (
      route_id TEXT PRIMARY KEY, courier_id TEXT NOT NULL UNIQUE REFERENCES users(id),
      vehicle_no TEXT NOT NULL,
      sharing_id TEXT NOT NULL UNIQUE, latitude REAL NOT NULL, longitude REAL NOT NULL,
      expires_at INTEGER NOT NULL
    )
  `);
  const selectRoute = db.prepare('SELECT data_json FROM routes WHERE id=? AND active=1');
  const selectLocation = db.prepare(
    'SELECT latitude,longitude,expires_at FROM vehicle_locations WHERE route_id=? AND courier_id=? AND expires_at>?',
  );
  const closeSharing = db.prepare('DELETE FROM vehicle_locations WHERE courier_id=? AND sharing_id=?');
  const courierOnly = role('courier');

  function activeRoute(routeId) {
    const row = selectRoute.get(routeId);
    if (!row) fail(404, '这条线路已停运或不存在', 'ROUTE_UNAVAILABLE');
    return JSON.parse(row.data_json);
  }

  function currentLocation(route) {
    const vehicleNo = route.vehicleNo || '';
    if (!route.trackingCourierId) return { status: 'unconfigured', position: null, vehicleNo };
    const time = clock();
    const row = selectLocation.get(route.id, route.trackingCourierId, time);
    return row
      ? {
          status: 'live',
          vehicleNo,
          position: {
            latitude: row.latitude,
            longitude: row.longitude,
            updatedAt: new Date(row.expires_at - freshnessMs).toISOString(),
            expiresIn: row.expires_at - time,
          },
        }
      : { status: 'offline', position: null, vehicleNo };
  }

  app.get('/api/routes/:routeId/vehicle-map', noStore, (req, res) => {
    const route = activeRoute(req.params.routeId);
    const stationMap = new Map(stations().map((station) => [station.id, station]));
    send(res, {
      name: route.name,
      origin: route.origin,
      destination: route.destination,
      vehicleNo: route.vehicleNo,
      path: route.mapPath || [],
      stops: route.stops.map((stop) => {
        const station = stationMap.get(stop.stationId);
        const point = mapPointSchema.safeParse(station);
        return { name: station?.name || stop.name, point: point.success ? point.data : null };
      }),
      location: currentLocation(route),
    });
  });
  app.get('/api/routes/:routeId/vehicle-location', noStore, (req, res) => {
    send(res, currentLocation(activeRoute(req.params.routeId)));
  });

  app.get('/api/courier/vehicle-routes', courierOnly, (req, res) => {
    const rows = db.prepare(`
      SELECT id, json_extract(data_json, '$.name') AS name,
        json_extract(data_json, '$.vehicleNo') AS vehicleNo
      FROM routes WHERE active=1 AND json_extract(data_json, '$.trackingCourierId')=?
      ORDER BY rowid
    `).all(req.user.id);
    send(res, rows);
  });
  app.post('/api/courier/vehicle-location', courierOnly, (req, res) => {
    const { routeId, latitude, longitude } = parse(
      mapPointSchema.extend({ routeId: z.string().trim().min(1).max(80) }),
      req.body,
    );
    const route = activeRoute(routeId);
    if (route.trackingCourierId !== req.user.id)
      fail(403, '请在绑定到当前运输员的车辆上开启定位', 'VEHICLE_NOT_ASSIGNED');
    const sharingId = randomUUID();
    transaction(db, () => {
      db.prepare('DELETE FROM vehicle_locations WHERE courier_id=? OR route_id=?')
        .run(req.user.id, routeId);
      db.prepare(`
        INSERT INTO vehicle_locations(route_id,courier_id,vehicle_no,sharing_id,latitude,longitude,expires_at)
        VALUES (?,?,?,?,?,?,?)
      `).run(routeId, req.user.id, route.vehicleNo, sharingId, latitude, longitude, clock() + freshnessMs);
    });
    send(res, { sharingId }, 201);
  });
  app.put('/api/courier/vehicle-location/:sharingId', courierOnly, (req, res) => {
    const sharingId = parse(sharingIdSchema, req.params.sharingId);
    const { latitude, longitude } = parse(mapPointSchema, req.body);
    const result = db.prepare(`
      UPDATE vehicle_locations SET latitude=?, longitude=?, expires_at=?
      WHERE courier_id=? AND sharing_id=?
      AND EXISTS (
        SELECT 1 FROM routes WHERE id=vehicle_locations.route_id AND active=1
        AND json_extract(data_json, '$.trackingCourierId')=vehicle_locations.courier_id
      )
    `).run(latitude, longitude, clock() + freshnessMs, req.user.id, sharingId);
    if (!result.changes) fail(409, '定位共享已结束，请重新开启', 'VEHICLE_SHARING_ENDED');
    send(res, { success: true });
  });
  app.delete('/api/courier/vehicle-location/:sharingId', courierOnly, (req, res) => {
    closeSharing.run(req.user.id, parse(sharingIdSchema, req.params.sharingId));
    send(res, { success: true });
  });
}
