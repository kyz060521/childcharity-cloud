/**
 * svc-user：用户管理微服务（用户管理模块）
 * 儿童（学校批量导入）/ 志愿者（申请→学院管理员审核→激活）/ 管理员（平台统一生成）/ 学校。
 */

const shared = require('./shared');
const { COLLECTIONS, ROLES, USER_STATUS } = shared.constants;
const { fail } = shared.errors;
const v = shared.validate;
const { build, normalize } = shared.pagination;
const { requirePermission, requireSameSchool, hasPermission } = shared.rbac;
const audit = shared.audit;
const jwt = shared.jwt;

const JWT_SECRET = process.env.JWT_SECRET || '';

function maskName(name) {
  if (!name) return '';
  if (name.length <= 1) return name;
  if (name.length === 2) return `${name[0]}*`;
  return `${name[0]}${'*'.repeat(name.length - 2)}${name.slice(-1)}`;
}

function canSeeRealName(ctx) {
  return hasPermission(ctx.roles, shared.constants.PERMISSIONS.SCHOOL_MANAGE);
}

async function getUser(store, ctx) {
  const user = await store.get(COLLECTIONS.USER, ctx.userId);
  if (!user) throw fail('ROLE_NOT_BOUND', '账号尚未绑定，请先完成绑定');
  return user;
}

async function userMe(store, ctx, payload) {
  const user = await getUser(store, ctx).catch(() => null);
  if (!user) {
    return { user: null, roles: [], permissions: shared.rbac.permissionsOf([]), needBind: true };
  }
  return {
    user: {
      id: user._id,
      nickname: user.nickname || '',
      avatarUrl: user.avatarUrl || '',
      phone: user.phone || '',
      roles: user.roles || [],
      schoolId: user.schoolId || null,
      grade: user.grade || null,
      region: user.region || null,
      status: user.status,
    },
    roles: user.roles || [],
    permissions: shared.rbac.permissionsOf(user.roles || []),
    needBind: false,
    token: ctx.tokenPayload ? null : jwt.sign({ uid: user._id, roles: user.roles || [], schoolId: user.schoolId || null }, JWT_SECRET, { expiresIn: 7200 }),
  };
}

async function updateProfile(store, ctx, payload) {
  const patch = {};
  const nickname = v.str(payload.nickname, 'nickname', { required: false, max: 32 });
  const avatarUrl = v.str(payload.avatarUrl, 'avatarUrl', { required: false, max: 512 });
  if (nickname !== undefined) patch.nickname = nickname;
  if (avatarUrl !== undefined) patch.avatarUrl = avatarUrl;
  if (!Object.keys(patch).length) throw fail('BAD_REQUEST', '没有需要更新的字段');

  const user = await getUser(store, ctx);
  await store.collection(COLLECTIONS.USER).doc(user._id).update({ data: { ...patch, updatedAt: store.now() } });
  // 兼容旧页面：user2 集合同步头像昵称
  await store
    .collection(COLLECTIONS.USER_PROFILE)
    .doc(user._id)
    .update({ data: { ...patch, updatedAt: store.now() } })
    .catch(() => null);
  return { ok: true, ...patch };
}

/** 绑定手机号：原项目以手机号作为账号标识（register.js 里 _id = phone），此处保留该语义 */
async function bindPhone(store, ctx, payload) {
  const phone = v.phone(payload.phone);
  const existing = await store.collection(COLLECTIONS.USER).where({ phone }).limit(1).get();
  if (existing.data.length && existing.data[0]._id !== ctx.userId) throw fail('PHONE_EXISTS');

  const user = await getUser(store, ctx);
  const roles = user.roles && user.roles.length ? user.roles : [ROLES.CHILD];
  await store
    .collection(COLLECTIONS.USER)
    .doc(user._id)
    .update({ data: { phone, roles, status: USER_STATUS.ACTIVE, updatedAt: store.now() } });
  return { ok: true, phone, roles };
}

async function listSchools(store, ctx, payload) {
  const rows = await store.list(COLLECTIONS.SCHOOL, { status: 'active' }, { orderBy: 'createdAt', order: 'asc', limit: 100 });
  return { items: rows.map((s) => ({ id: s._id, name: s.name, region: s.region, type: s.type })) };
}

async function childList(store, ctx, payload) {
  const { skip, limit, page, pageSize } = normalize(payload);
  const where = {};
  if (ctx.roles.includes(ROLES.PLATFORM_ADMIN)) {
    if (payload.schoolId) where.schoolId = payload.schoolId;
  } else {
    if (!ctx.schoolId) throw fail('FORBIDDEN', '账号未绑定学校');
    where.schoolId = ctx.schoolId;
  }
  if (payload.keyword) where.name = store.command.regExp ? store.command.regExp(String(payload.keyword).slice(0, 20)) : undefined;

  const total = await store.count(COLLECTIONS.CHILD, where);
  const rows = await store.list(COLLECTIONS.CHILD, where, { skip, limit });
  const real = canSeeRealName(ctx);
  return build(
    rows.map((c) => ({
      id: c._id,
      name: real ? c.name : maskName(c.name),
      grade: c.grade,
      region: c.region,
      schoolId: c.schoolId,
      status: c.status,
      guardianPhone: real ? c.guardianPhone || '' : '',
    })),
    total,
    { page, pageSize },
  );
}

async function childDetail(store, ctx, payload) {
  const id = v.str(payload.id, 'id', { max: 64 });
  const child = await store.get(COLLECTIONS.CHILD, id);
  if (!child) throw fail('NOT_FOUND');
  requireSameSchool(ctx, child.schoolId);
  return { ...child, name: canSeeRealName(ctx) ? child.name : maskName(child.name) };
}

async function childCreate(store, ctx, payload) {
  const user = await getUser(store, ctx);
  const name = v.str(payload.name, 'name', { max: 32 });
  const schoolId = payload.schoolId || user.schoolId;
  if (!schoolId) throw fail('BAD_REQUEST', '缺少学校');
  requireSameSchool(ctx, schoolId);
  const doc = {
    name,
    grade: v.str(payload.grade, 'grade', { required: false, max: 16 }) || null,
    region: v.str(payload.region, 'region', { required: false, max: 32 }) || null,
    schoolId,
    guardianPhone: payload.guardianPhone ? v.phone(payload.guardianPhone, 'guardianPhone') : null,
    status: USER_STATUS.ACTIVE,
    source: 'manual',
    createdAt: store.now(),
    updatedAt: store.now(),
  };
  const res = await store.collection(COLLECTIONS.CHILD).add({ data: doc });
  await audit.write(store, ctx, { action: 'child.create', targetType: 'child', targetId: res._id, detail: { name } });
  return { id: res._id };
}

async function childUpdate(store, ctx, payload) {
  const id = v.str(payload.id, 'id', { max: 64 });
  const child = await store.get(COLLECTIONS.CHILD, id);
  if (!child) throw fail('NOT_FOUND');
  requireSameSchool(ctx, child.schoolId);
  const patch = {};
  ['name', 'grade', 'region'].forEach((k) => {
    const val = v.str(payload[k], k, { required: false, max: 32 });
    if (val !== undefined) patch[k] = val;
  });
  if (payload.status) patch.status = v.oneOf(payload.status, 'status', ['active', 'disabled']);
  if (!Object.keys(patch).length) throw fail('BAD_REQUEST', '没有需要更新的字段');
  await store.collection(COLLECTIONS.CHILD).doc(id).update({ data: { ...patch, updatedAt: store.now() } });
  await audit.write(store, ctx, { action: 'child.update', targetType: 'child', targetId: id, detail: patch });
  return { ok: true };
}

/** 儿童账号由合作学校批量导入。单次 ≤ 500 条，逐条校验，失败明细回传。 */
async function childImport(store, ctx, payload) {
  requirePermission(ctx, shared.constants.PERMISSIONS.CHILD_MANAGE);
  const rows = v.array(payload.rows, 'rows', { max: 500 });
  if (!rows.length) throw fail('BAD_REQUEST', '导入数据为空');
  const schoolId = payload.schoolId || ctx.schoolId;
  if (!schoolId) throw fail('BAD_REQUEST', '缺少学校');
  requireSameSchool(ctx, schoolId);

  const batchNo = `IMP${Date.now()}`;
  const okRows = [];
  const errors = [];
  for (let i = 0; i < rows.length; i += 1) {
    const item = rows[i] || {};
    try {
      const name = v.str(item.name, `rows[${i}].name`, { max: 32 });
      const doc = {
        name,
        grade: v.str(item.grade, `rows[${i}].grade`, { required: false, max: 16 }) || null,
        region: v.str(item.region, `rows[${i}].region`, { required: false, max: 32 }) || null,
        guardianPhone: item.guardianPhone ? v.phone(item.guardianPhone, `rows[${i}].guardianPhone`) : null,
        schoolId,
        status: USER_STATUS.ACTIVE,
        source: 'import',
        batchNo,
        createdAt: store.now(),
        updatedAt: store.now(),
      };
      await store.collection(COLLECTIONS.CHILD).add({ data: doc });
      okRows.push(name);
    } catch (err) {
      errors.push({ row: i, message: err.message || '校验失败' });
    }
  }
  await audit.write(store, ctx, {
    action: 'child.import',
    targetType: 'child',
    targetId: null,
    detail: { batchNo, total: rows.length, success: okRows.length, failed: errors.length },
  });
  return { batchNo, total: rows.length, success: okRows.length, failed: errors.length, errors: errors.slice(0, 50) };
}

/** 志愿者申请：提交资料 → 待学院管理员审核（用户管理模块） */
async function volunteerApply(store, ctx, payload) {
  const user = await getUser(store, ctx);
  const realName = v.str(payload.realName, 'realName', { max: 32 });
  const college = v.str(payload.college, 'college', { max: 64 });
  const studentNo = v.str(payload.studentNo, 'studentNo', { max: 32 });
  const intro = v.str(payload.intro, 'intro', { required: false, max: 500 }) || '';
  const schoolId = payload.schoolId || user.schoolId || null;

  const pending = await store.collection(COLLECTIONS.VOLUNTEER).where({ userId: user._id, status: 'pending' }).limit(1).get();
  if (pending.data.length) throw fail('CONFLICT', '已有待审核的申请');
  if (user.status === USER_STATUS.PENDING) throw fail('ACCOUNT_PENDING');

  const res = await store.collection(COLLECTIONS.VOLUNTEER).add({
    data: {
      userId: user._id,
      realName,
      college,
      studentNo,
      intro,
      schoolId,
      status: 'pending',
      reviewerId: null,
      reviewNote: null,
      createdAt: store.now(),
      updatedAt: store.now(),
    },
  });
  await store.collection(COLLECTIONS.USER).doc(user._id).update({ data: { status: USER_STATUS.PENDING, realName, updatedAt: store.now() } });
  return { id: res._id, status: 'pending' };
}

async function volunteerMe(store, ctx, payload) {
  const user = await store.get(COLLECTIONS.USER, ctx.userId);
  if (!user) return { application: null };
  const rows = await store.list(COLLECTIONS.VOLUNTEER, { userId: ctx.userId }, { limit: 5 });
  return {
    application: rows[0] || null,
    isVolunteer: (user.roles || []).includes(ROLES.VOLUNTEER) && user.status === USER_STATUS.ACTIVE,
  };
}

/** 待审核志愿者列表：学院管理员只看本学院（审核只在本人学院范围内） */
async function volunteerPending(store, ctx, payload) {
  requirePermission(ctx, shared.constants.PERMISSIONS.USER_REVIEW);
  const { skip, limit, page, pageSize } = normalize(payload);
  const status = payload.status ? v.oneOf(payload.status, 'status', ['pending', 'approved', 'rejected']) : 'pending';
  const where = { status };
  if (!ctx.roles.includes(ROLES.PLATFORM_ADMIN)) {
    if (!ctx.schoolId) throw fail('FORBIDDEN', '账号未绑定学校');
    where.schoolId = ctx.schoolId;
  } else if (payload.schoolId) {
    where.schoolId = payload.schoolId;
  }
  const [rows, total] = await Promise.all([
    store.list(COLLECTIONS.VOLUNTEER, where, { skip, limit, orderBy: 'createdAt', order: 'desc' }),
    store.count(COLLECTIONS.VOLUNTEER, where),
  ]);
  return build(
    rows.map((r) => ({
      id: r._id,
      realName: r.realName,
      college: r.college,
      studentNo: r.studentNo,
      intro: r.intro || '',
      schoolId: r.schoolId,
      status: r.status,
      createdAt: r.createdAt,
    })),
    total,
    { page, pageSize },
  );
}

/** 学院管理员审核志愿者：通过则授予 volunteer 角色并激活账号 */
async function reviewVolunteer(store, ctx, payload) {
  requirePermission(ctx, shared.constants.PERMISSIONS.USER_REVIEW);
  const id = v.str(payload.id, 'id', { max: 64 });
  const decision = v.oneOf(payload.decision, 'decision', ['approve', 'reject']);
  const app = await store.get(COLLECTIONS.VOLUNTEER, id);
  if (!app) throw fail('NOT_FOUND');
  if (app.status !== 'pending') throw fail('CONFLICT', '该申请已处理');
  requireSameSchool(ctx, app.schoolId);

  const reviewer = ctx.nickname || '管理员';
  const patch = {
    status: decision === 'approve' ? 'approved' : 'rejected',
    reviewerId: ctx.userId,
    reviewerName: reviewer,
    reviewNote: v.str(payload.note, 'note', { required: false, max: 200 }) || null,
    reviewedAt: store.now(),
    updatedAt: store.now(),
  };
  await store.collection(COLLECTIONS.VOLUNTEER).doc(id).update({ data: patch });

  const volunteerUser = await store.get(COLLECTIONS.USER, app.userId);
  if (volunteerUser) {
    const roles = decision === 'approve' ? Array.from(new Set([...(volunteerUser.roles || []).filter((r) => r !== ROLES.CHILD), ROLES.VOLUNTEER])) : volunteerUser.roles || [];
    await store
      .collection(COLLECTIONS.USER)
      .doc(app.userId)
      .update({
        data: {
          roles,
          status: decision === 'approve' ? USER_STATUS.ACTIVE : USER_STATUS.DISABLED,
          schoolId: app.schoolId || volunteerUser.schoolId || null,
          updatedAt: store.now(),
        },
      });
  }
  await audit.write(store, ctx, { action: `volunteer.${decision}`, targetType: 'volunteer', targetId: id, detail: { userId: app.userId } });
  return { ok: true, status: patch.status };
}

/** 多端登录（Flutter/H5）：手机号 + 口令 → JWT，7 天有效期（分布式认证） */
async function authLogin(store, ctx, payload) {
  const phone = v.phone(payload.phone);
  const password = v.str(payload.password, 'password', { max: 32 });
  const res = await store.collection(COLLECTIONS.USER).where({ phone }).limit(1).get();
  const user = res.data[0];
  // 账号不存在与口令错误返回同一错误码，避免手机号被枚举
  if (!user || !shared.crypto.verifyPassword(password, user.passwordHash)) {
    throw fail('UNAUTHENTICATED', '手机号或密码不正确');
  }
  if (user.status === USER_STATUS.DISABLED) throw fail('ACCOUNT_DISABLED');
  if (user.status === USER_STATUS.PENDING) throw fail('ACCOUNT_PENDING');

  const token = jwt.sign(
    { uid: user._id, roles: user.roles || [], schoolId: user.schoolId || null },
    JWT_SECRET,
    { expiresIn: 7 * 24 * 3600 },
  );
  await audit.write(store, { ...ctx, userId: user._id }, { action: 'auth.login', targetType: 'user', targetId: user._id, detail: { via: 'password' } });
  return {
    token,
    user: {
      id: user._id,
      nickname: user.nickname || '',
      avatarUrl: user.avatarUrl || '',
      phone: user.phone || '',
      roles: user.roles || [],
      schoolId: user.schoolId || null,
      status: user.status,
    },
    roles: user.roles || [],
    permissions: shared.rbac.permissionsOf(user.roles || []),
  };
}

/** 设置/修改口令：首次设置不需要旧口令，之后必须校验旧口令 */
async function setPassword(store, ctx, payload) {
  const password = v.password(payload.password);
  const current = v.str(payload.currentPassword, 'currentPassword', { required: false, max: 32 });
  const user = await getUser(store, ctx);
  if (user.passwordHash && !shared.crypto.verifyPassword(current || '', user.passwordHash)) {
    throw fail('FORBIDDEN', '当前密码不正确');
  }
  await store.collection(COLLECTIONS.USER).doc(user._id).update({
    data: { passwordHash: shared.crypto.hashPassword(password), passwordUpdatedAt: store.now(), updatedAt: store.now() },
  });
  await audit.write(store, ctx, { action: 'password.set', targetType: 'user', targetId: user._id, detail: { reset: !!user.passwordHash } });
  return { ok: true };
}

/** 平台管理员统一生成管理员账号（用户管理模块） */
async function createAccount(store, ctx, payload) {
  requirePermission(ctx, shared.constants.PERMISSIONS.ACCOUNT_CREATE);
  const role = v.oneOf(payload.role, 'role', [ROLES.SCHOOL_ADMIN, ROLES.PLATFORM_ADMIN, ROLES.VOLUNTEER]);
  const nickname = v.str(payload.nickname, 'nickname', { max: 32 });
  const phone = payload.phone ? v.phone(payload.phone) : null;
  const schoolId = payload.schoolId || null;
  if (role === ROLES.SCHOOL_ADMIN && !schoolId) throw fail('BAD_REQUEST', '学院管理员必须绑定学校');
  if (phone) {
    const exists = await store.collection(COLLECTIONS.USER).where({ phone }).limit(1).get();
    if (exists.data.length) throw fail('PHONE_EXISTS');
  }
  // 口令：管理员可指定，否则生成一次性初始口令（返回给管理员转交，落库只存哈希）
  const initial = payload.password ? v.password(payload.password) : shared.crypto.tempPassword();

  const doc = {
    nickname,
    phone,
    roles: [role],
    schoolId,
    status: USER_STATUS.ACTIVE,
    avatarUrl: '',
    passwordHash: shared.crypto.hashPassword(initial),
    createdAt: store.now(),
    updatedAt: store.now(),
    createdBy: ctx.userId,
  };
  const res = await store.collection(COLLECTIONS.USER).add({ data: doc });
  await audit.write(store, ctx, { action: 'account.create', targetType: 'user', targetId: res._id, detail: { role, schoolId } });
  return { id: res._id, role, initialPassword: initial };
}

const ACTIONS = {
  'user.me': userMe,
  'user.profile.update': updateProfile,
  'user.bindPhone': bindPhone,
  'auth.login': authLogin,
  'user.password.set': setPassword,
  'school.list': listSchools,
  'child.list': childList,
  'child.detail': childDetail,
  'child.create': childCreate,
  'child.update': childUpdate,
  'child.import': childImport,
  'volunteer.apply': volunteerApply,
  'volunteer.me': volunteerMe,
  'admin.volunteer.list': volunteerPending,
  'admin.volunteer.review': reviewVolunteer,
  'admin.account.create': createAccount,
};

module.exports = { ACTIONS, maskName };
