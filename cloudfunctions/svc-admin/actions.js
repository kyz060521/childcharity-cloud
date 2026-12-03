/** svc-admin：平台管理与运维数据（审计、配置、学校、日统计）。 */

const shared = require('./shared');
const { COLLECTIONS, PERMISSIONS, USER_STATUS } = shared.constants;
const { fail } = shared.errors;
const v = shared.validate;
const { build, normalize } = shared.pagination;
const { requirePermission } = shared.rbac;
const audit = shared.audit;

const CONFIG_DEFAULTS = {
  cdnBaseUrl: '',
  sfuUrl: '',
  liveEnabled: true,
  commentAutoApprove: true,
  maxUploadMb: 200,
};

async function auditList(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.AUDIT_READ);
  const { page, pageSize } = normalize(payload);
  const result = await audit.list(store, { action: payload.action, actorId: payload.actorId, page, pageSize });
  return build(result.items, result.total, { page, pageSize });
}

async function dailyStats(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.STATS_READ);
  const limit = Math.min(Number(payload.limit || 30), 90);
  const rows = await store.list(COLLECTIONS.DAILY_STAT, {}, { orderBy: 'day', order: 'asc', limit });
  return { items: rows };
}

async function configGet(store, ctx) {
  requirePermission(ctx, PERMISSIONS.CONFIG_MANAGE);
  const doc = await store.get(COLLECTIONS.CONFIG, 'platform');
  return { ...CONFIG_DEFAULTS, ...(doc && doc.value ? doc.value : {}) };
}

async function configSet(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.CONFIG_MANAGE);
  const patch = {};
  if (payload.cdnBaseUrl !== undefined) patch.cdnBaseUrl = v.str(payload.cdnBaseUrl, 'cdnBaseUrl', { required: false, max: 255 }) || '';
  if (payload.sfuUrl !== undefined) patch.sfuUrl = v.str(payload.sfuUrl, 'sfuUrl', { required: false, max: 255 }) || '';
  if (payload.liveEnabled !== undefined) patch.liveEnabled = Boolean(payload.liveEnabled);
  if (payload.commentAutoApprove !== undefined) patch.commentAutoApprove = Boolean(payload.commentAutoApprove);
  if (payload.maxUploadMb !== undefined) patch.maxUploadMb = v.int(payload.maxUploadMb, 'maxUploadMb', { min: 1, max: 1024 });
  if (!Object.keys(patch).length) throw fail('BAD_REQUEST', '没有需要更新的配置');

  const existing = await store.get(COLLECTIONS.CONFIG, 'platform');
  const merged = { ...CONFIG_DEFAULTS, ...(existing && existing.value ? existing.value : {}), ...patch };
  if (existing) {
    await store.collection(COLLECTIONS.CONFIG).doc('platform').update({ data: { value: merged, updatedAt: store.now(), updatedBy: ctx.userId } });
  } else {
    await store.collection(COLLECTIONS.CONFIG).add({ data: { _id: 'platform', value: merged, createdAt: store.now(), updatedAt: store.now() } });
  }
  await audit.write(store, ctx, { action: 'config.set', targetType: 'config', targetId: null, detail: patch });
  return merged;
}

async function schoolCreate(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.SCHOOL_MANAGE);
  const name = v.str(payload.name, 'name', { max: 64 });
  const code = v.str(payload.code, 'code', { max: 32 });
  const region = v.str(payload.region, 'region', { max: 32 });
  const type = v.oneOf(payload.type || 'school', 'type', ['school', 'college', 'ngo']);
  const doc = {
    name,
    code,
    region,
    type,
    status: 'active',
    adminIds: [],
    createdAt: store.now(),
    updatedAt: store.now(),
  };
  const res = await store.collection(COLLECTIONS.SCHOOL).add({ data: doc });
  await audit.write(store, ctx, { action: 'school.create', targetType: 'school', targetId: res._id, detail: { name, code } });
  return { id: res._id };
}

async function userList(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.ACCOUNT_CREATE);
  const { skip, limit, page, pageSize } = normalize(payload);
  const where = {};
  if (payload.status) where.status = v.oneOf(payload.status, 'status', Object.values(USER_STATUS));
  if (payload.role) where.roles = payload.role;
  const total = await store.count(COLLECTIONS.USER, where);
  const rows = await store.list(COLLECTIONS.USER, where, { skip, limit });
  return build(rows.map((u) => ({ id: u._id, nickname: u.nickname, phone: u.phone, roles: u.roles, status: u.status, schoolId: u.schoolId })), total, { page, pageSize });
}

/** 报表导出：把集合数据生成 CSV 上传云存储，返回 fileID 供前端换临时下载链接（数据分析模块） */
function csvCell(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(headers, rows) {
  const head = headers.map(([k, label]) => csvCell(label)).join(',');
  const body = rows.map((row) => headers.map(([k]) => csvCell(row[k])).join(',')).join('\n');
  return `\ufeff${head}\n${body}`;
}

async function reportExport(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.STATS_READ);
  const type = v.oneOf(payload.type, 'type', ['resources', 'daily', 'audit']);
  const isPlatform = (ctx.roles || []).includes('platform_admin');
  const schoolId = isPlatform && payload.schoolId ? v.str(payload.schoolId, 'schoolId', { max: 64 }) : ctx.schoolId;
  if (!isPlatform && !schoolId) throw fail('FORBIDDEN', '账号未绑定学校');

  let headers;
  let rows = [];

  if (type === 'resources') {
    headers = [
      ['title', '课程标题'],
      ['subjectTags', '学科'],
      ['status', '状态'],
      ['durationSec', '时长(秒)'],
      ['authorName', '志愿者'],
      ['schoolId', '学校'],
      ['createdAt', '创建时间'],
    ];
    const where = schoolId ? { schoolId } : {};
    const list = await store.list(COLLECTIONS.COURSE, where, { orderBy: 'createdAt', limit: 500 });
    rows = list.map((c) => ({ ...c, subjectTags: (c.subjectTags || []).join('/'), authorName: c.authorName || '' }));
  } else if (type === 'daily') {
    headers = [
      ['day', '日期'],
      ['newUsers', '新增用户'],
      ['learningHours', '学习时长(小时)'],
      ['liveCount', '直播场次'],
      ['replayOnline', '回放上线'],
      ['schoolId', '学校'],
    ];
    const where = schoolId ? { schoolId } : {};
    rows = await store.list(COLLECTIONS.DAILY_STAT, where, { orderBy: 'day', order: 'asc', limit: 90 });
  } else {
    headers = [
      ['action', '动作'],
      ['actorName', '操作人'],
      ['targetType', '对象类型'],
      ['targetId', '对象 ID'],
      ['result', '结果'],
      ['createdAt', '时间'],
    ];
    const res = await audit.list(store, { page: 1, pageSize: 200 });
    rows = res.items || [];
  }

  const csv = toCsv(headers, rows);
  const stamp = new Date().toISOString().replace(/[-:T.]/g, '').slice(0, 14);
  const cloudPath = `reports/${schoolId || 'platform'}/${type}-${stamp}.csv`;
  const upload = await shared.cloud.sdk().uploadFile({ cloudPath, fileContent: Buffer.from(csv, 'utf8') });

  await audit.write(store, ctx, { action: 'report.export', targetType: 'report', targetId: null, detail: { type, rows: rows.length, cloudPath } });
  return { fileID: upload.fileID, type, rows: rows.length, bytes: Buffer.byteLength(csv), cloudPath };
}

const ACTIONS = {
  'admin.audit.list': auditList,
  'admin.daily.stats': dailyStats,
  'admin.config.get': configGet,
  'admin.config.set': configSet,
  'admin.school.create': schoolCreate,
  'admin.user.list': userList,
  'admin.report.export': reportExport,
};

module.exports = { ACTIONS, CONFIG_DEFAULTS };
