/**
 * init-db：一次性初始化云数据库（幂等）。
 * 建集合 + 写平台管理员/学校/默认配置/示例资源。
 * 索引与安全规则见 docs/02-数据库设计.md（需在控制台或 CloudBase CLI 执行）。
 */

const cloud = require('wx-server-sdk');
const shared = require('./shared');

const { COLLECTIONS, ROLES, RESOURCE_STATUS, USER_STATUS } = shared.constants;

const COLLECTION_LIST = [
  COLLECTIONS.USER,
  COLLECTIONS.USER_PROFILE,
  COLLECTIONS.SCHOOL,
  COLLECTIONS.CHILD,
  COLLECTIONS.VOLUNTEER,
  COLLECTIONS.COURSE,
  COLLECTIONS.LIVE,
  COLLECTIONS.LIVE_MESSAGE,
  COLLECTIONS.COMMENT,
  COLLECTIONS.FAVORITE,
  COLLECTIONS.LEARNING,
  COLLECTIONS.VIEW_EVENT,
  COLLECTIONS.AUDIT,
  COLLECTIONS.DAILY_STAT,
  COLLECTIONS.CONFIG,
  COLLECTIONS.RATE_LIMIT,
  COLLECTIONS.IDEMPOTENCY,
];

async function ensureCollections(db) {
  const created = [];
  const existed = [];
  for (const name of COLLECTION_LIST) {
    try {
      await db.createCollection(name);
      created.push(name);
    } catch (e) {
      existed.push(name);
    }
  }
  return { created, existed };
}

async function seed(db) {
  const store = shared.cloud.createCloudStore(cloud);
  const now = new Date();

  // 平台管理员（管理员账号由平台统一生成）
  const adminId = process.env.PLATFORM_ADMIN_ID || 'admin_platform';
  const existingAdmin = await store.get(COLLECTIONS.USER, adminId);
  if (!existingAdmin) {
    await db.collection(COLLECTIONS.USER).add({
      data: {
        _id: adminId,
        nickname: '平台管理员',
        phone: process.env.PLATFORM_ADMIN_PHONE || '',
        roles: [ROLES.PLATFORM_ADMIN],
        status: USER_STATUS.ACTIVE,
        schoolId: null,
        avatarUrl: '',
        createdAt: now,
        updatedAt: now,
      },
    });
  }

  // 默认配置
  const cfg = await store.get(COLLECTIONS.CONFIG, 'platform');
  if (!cfg) {
    await db.collection(COLLECTIONS.CONFIG).add({
      data: {
        _id: 'platform',
        value: {
          cdnBaseUrl: process.env.CDN_BASE_URL || '',
          sfuUrl: process.env.SFU_URL || '',
          liveEnabled: true,
          commentAutoApprove: true,
          maxUploadMb: 200,
        },
        createdAt: now,
        updatedAt: now,
      },
    });
  }

  // 示例学校
  let schoolId = null;
  const schoolRes = await db.collection(COLLECTIONS.SCHOOL).where({ code: 'DEMO-SCHOOL' }).limit(1).get();
  if (schoolRes.data.length) {
    schoolId = schoolRes.data[0]._id;
  } else {
    const created = await db.collection(COLLECTIONS.SCHOOL).add({
      data: {
        name: '示例合作学校',
        code: 'DEMO-SCHOOL',
        region: '示例地区',
        type: 'college',
        status: 'active',
        adminIds: [],
        createdAt: now,
        updatedAt: now,
      },
    });
    schoolId = created._id;
  }

  // 示例已上线资源（便于前端联调，不含真实视频）
  const courseCount = await store.count(COLLECTIONS.COURSE, {});
  if (!courseCount) {
    await db.collection(COLLECTIONS.COURSE).add({
      data: {
        title: '思想品德 · 我的家乡',
        summary: '面向 3-5 年级的乡土认知课，志愿者录播。',
        subjectTags: ['思想品德'],
        coverFileID: '',
        videoFileID: '',
        durationSec: 600,
        status: RESOURCE_STATUS.PUBLISHED,
        authorId: 'demo_volunteer',
        authorName: '示例志愿者',
        schoolId,
        playCount: 12,
        peakViewers: 0,
        favoriteCount: 0,
        reviewLog: [],
        createdAt: now,
        updatedAt: now,
        publishedAt: now,
      },
    });
  }

  return { adminId, schoolId };
}

exports.main = async (event) => {
  const token = (event && event.token) || '';
  const expected = process.env.INIT_TOKEN || '';
  if (!expected || token !== expected) {
    return { code: 'FORBIDDEN', message: '初始化口令不正确' };
  }
  try {
    const db = cloud.database();
    const collections = await ensureCollections(db);
    const seeded = await seed(db);
    return { code: 0, data: { collections, seeded } };
  } catch (err) {
    console.error('[init-db] failed', err);
    return { code: 'INTERNAL_ERROR', message: err.message };
  }
};
