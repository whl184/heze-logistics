import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { fail, parse } from './domain.js';
import { hashPassword, now, transaction, verifyPassword } from './db.js';

const username = z.string().trim().regex(
  /^[a-zA-Z0-9_-]{3,40}$/,
  '账号需为3至40个字母、数字、短横线或下划线',
).transform((value) => value.toLowerCase());
const password = z.string().min(12, '密码至少12位').max(128);
const credentials = z.object({ username, password });
const applicationSchema = credentials.extend({
  role: z.enum(['courier', 'station']),
  name: z.string().trim().min(1, '请填写姓名').max(30),
  phone: z.string().trim().regex(/^1[3-9]\d{9}$/, '请输入正确的中国大陆手机号'),
  stationId: z.string().trim().max(80).nullish().transform((value) => value || null),
  newPassword: password.optional(),
});
const listSchema = z.object({
  status: z.enum(['all', 'pending', 'approved', 'rejected']).default('pending'),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
});
const reviewSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  reason: z.string().trim().max(300).optional().default(''),
  revision: z.number().int().positive(),
}).refine(({ decision, reason }) => decision !== 'rejected' || Boolean(reason), {
  path: ['reason'],
  message: '请填写拒绝说明',
});
const dummyPasswordHash = '0'.repeat(32) + ':' + '0'.repeat(128);

export function assertStaffUsernameAvailable(db, value, existingCode = 'STAFF_APPLICATION_ACCOUNT_UNAVAILABLE') {
  const user = db.prepare('SELECT 1 FROM users WHERE username=? COLLATE NOCASE').get(value);
  if (user) fail(409, '该账号已存在，请更换账号', existingCode);
  const applicant = db.prepare('SELECT 1 FROM staff_applications WHERE username=?').get(value);
  if (applicant) fail(409, '该工作账号已关联申请，请更换账号', 'STAFF_APPLICATION_ACCOUNT_UNAVAILABLE');
}

function applicationFromRow(row) {
  return {
    id: row.id,
    role: row.role,
    username: row.username,
    name: row.name,
    phone: row.phone,
    stationId: row.station_id,
    stationName: row.station_name,
    status: row.status,
    reason: row.reason,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    reviewedAt: row.reviewed_at,
  };
}

export function registerStaffApplications({
  app, db, role, authLimiter, send, audit, stations, demoMode,
}) {
  const publicPath = '/api/auth/staff-applications';
  const adminPath = '/api/admin/staff-applications';
  const byId = db.prepare('SELECT * FROM staff_applications WHERE id=?');
  const byUsername = db.prepare('SELECT * FROM staff_applications WHERE username=?');

  function operatingStation(stationId) {
    const station = stations().find((item) => item.id === stationId && !item.directoryOnly);
    if (!station) fail(400, '请选择当前可运营的站点', 'STAFF_APPLICATION_STATION_INVALID');
    return station;
  }

  function requireFormal() {
    if (demoMode) fail(404, '接口不存在');
  }

  app.post(publicPath, authLimiter, (req, res) => {
    requireFormal();
    const input = parse(applicationSchema, req.body);
    const stationId = input.role === 'station' ? input.stationId : null;
    const result = transaction(db, () => {
      const previous = byUsername.get(input.username);
      if (!previous) {
        assertStaffUsernameAvailable(db, input.username);
        if (input.newPassword) fail(400, '首次申请请使用密码字段', 'VALIDATION_ERROR');
        const id = randomUUID();
        const station = input.role === 'station' ? operatingStation(stationId) : null;
        const stamp = now();
        db.prepare(`INSERT INTO staff_applications (
          id,username,password_hash,role,name,phone,station_id,station_name,created_at,updated_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
          id, input.username, hashPassword(input.password), input.role, input.name, input.phone,
          stationId, station?.name || '', stamp, stamp,
        );
        audit(null, 'submit_staff_application', id);
        return { row: byId.get(id), created: true };
      }

      const sameApplication = previous.role === input.role && previous.name === input.name &&
        previous.phone === input.phone && previous.station_id === stationId;
      if (previous.status === 'pending' && sameApplication) {
        const retryPassword = input.newPassword || input.password;
        if (verifyPassword(retryPassword, previous.password_hash))
          return { row: previous, created: false };
      }
      if (previous.status === 'approved' || !verifyPassword(input.password, previous.password_hash))
        fail(409, '该工作账号不可用，请核对账号密码或更换账号', 'STAFF_APPLICATION_ACCOUNT_UNAVAILABLE');
      if (previous.status === 'pending')
        fail(409, '该申请正在审核，请等待管理员处理后再修改', 'STAFF_APPLICATION_PENDING');
      if (previous.role !== input.role)
        fail(409, '请在原岗位的工作台修改并重新提交申请', 'STAFF_APPLICATION_ROLE_MISMATCH');
      const station = input.role === 'station' ? operatingStation(stationId) : null;
      const passwordHash = input.newPassword ? hashPassword(input.newPassword) : previous.password_hash;
      db.prepare(`UPDATE staff_applications SET
        password_hash=?,name=?,phone=?,station_id=?,station_name=?,status='pending',
        reason='',reviewed_at=NULL,reviewed_by=NULL,revision=revision+1,updated_at=? WHERE id=?`).run(
        passwordHash, input.name, input.phone, stationId, station?.name || '', now(), previous.id,
      );
      audit(null, 'resubmit_staff_application', previous.id);
      return { row: byId.get(previous.id), created: false };
    });
    send(res, applicationFromRow(result.row), result.created ? 201 : 200);
  });

  app.post(publicPath + '/status', authLimiter, (req, res) => {
    requireFormal();
    const input = parse(credentials, req.body);
    const row = db.prepare(`SELECT a.*, u.password_hash AS approved_password_hash
      FROM staff_applications a LEFT JOIN users u ON u.id=a.user_id WHERE a.username=?`).get(input.username);
    const storedHash = row?.approved_password_hash || row?.password_hash;
    const validPassword = verifyPassword(input.password, storedHash || dummyPasswordHash);
    if (!storedHash || !validPassword)
      fail(401, '工作账号或密码错误', 'STAFF_APPLICATION_CREDENTIALS_INVALID');
    res.set('Cache-Control', 'no-store');
    send(res, applicationFromRow(row));
  });

  app.get(adminPath, role('admin'), (req, res) => {
    requireFormal();
    const { status, page } = parse(listSchema, req.query);
    const where = status === 'all' ? '' : ' WHERE status=?';
    const params = status === 'all' ? [] : [status];
    const { total } = db.prepare('SELECT COUNT(*) AS total FROM staff_applications' + where).get(...params);
    const pageSize = 20;
    const rows = db.prepare('SELECT * FROM staff_applications' + where +
      ' ORDER BY updated_at DESC,id DESC LIMIT ? OFFSET ?')
      .all(...params, pageSize, (page - 1) * pageSize);
    res.set('Cache-Control', 'no-store');
    send(res, { items: rows.map(applicationFromRow), total, page, pageSize });
  });

  app.post(adminPath + '/:id/review', role('admin'), (req, res) => {
    requireFormal();
    const { decision, revision, reason } = parse(reviewSchema, req.body);
    const reviewReason = decision === 'rejected' ? reason : '';
    const reviewed = transaction(db, () => {
      const row = byId.get(req.params.id);
      if (!row) fail(404, '工作账号申请不存在', 'STAFF_APPLICATION_NOT_FOUND');
      if (row.revision === revision + 1 && row.status === decision && row.reason === reviewReason)
        return row;
      if (row.revision !== revision || row.status !== 'pending')
        fail(409, '该申请已有更新，请刷新后再审核', 'STAFF_APPLICATION_CONFLICT');

      const stamp = now();
      let userId = null;
      let stationName = row.station_name;
      let passwordHash = row.password_hash;
      if (decision === 'approved') {
        if (db.prepare('SELECT 1 FROM users WHERE username=? COLLATE NOCASE').get(row.username))
          fail(409, '该工作账号已被使用，请联系申请人更换账号', 'STAFF_APPLICATION_ACCOUNT_UNAVAILABLE');
        if (row.role === 'station') stationName = operatingStation(row.station_id).name;
        userId = randomUUID();
        db.prepare(`INSERT INTO users(id,username,password_hash,name,phone,role,work_station_id,created_at)
          VALUES (?,?,?,?,?,?,?,?)`).run(
          userId, row.username, row.password_hash, row.name, row.phone, row.role, row.station_id, stamp,
        );
        passwordHash = null;
      }
      db.prepare(`UPDATE staff_applications SET status=?,reason=?,revision=revision+1,updated_at=?,
        reviewed_at=?,reviewed_by=?,user_id=?,station_name=?,password_hash=? WHERE id=?`).run(
        decision, reviewReason, stamp, stamp, req.user.id, userId, stationName, passwordHash, row.id,
      );
      audit(req.user.id, decision === 'approved' ? 'approve_staff_application' : 'reject_staff_application', row.id);
      return byId.get(row.id);
    });
    send(res, applicationFromRow(reviewed));
  });
}
