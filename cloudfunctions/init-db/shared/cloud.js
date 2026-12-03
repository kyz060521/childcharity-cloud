/**
 * 云开发适配层：统一注入点。
 * 生产用 wx-server-sdk；单测用 memory store（tests/helpers/memory-store.js）。
 */

const { COLLECTIONS } = require('./constants');

let sdkInstance = null;

function setSdk(sdk) {
  sdkInstance = sdk;
}

function sdk() {
  if (!sdkInstance) {
    // eslint-disable-next-line global-require
    const cloud = require('wx-server-sdk');
    cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
    sdkInstance = cloud;
  }
  return sdkInstance;
}

function createCloudStore(cloudSdk) {
  const db = cloudSdk.database();
  return {
    raw: db,
    command: db.command,
    now: () => db.serverDate(),
    collection: (name) => db.collection(name),
    async runTransaction(fn) {
      return db.runTransaction(fn);
    },
    async add(name, data) {
      return db.collection(name).add({ data });
    },
    async get(name, id) {
      try {
        const res = await db.collection(name).doc(id).get();
        return res.data || null;
      } catch (e) {
        return null;
      }
    },
    async count(name, where) {
      return (await db.collection(name).where(where).count()).total;
    },
    async list(name, where, { orderBy = 'createdAt', order = 'desc', skip = 0, limit = 20 } = {}) {
      const res = await db
        .collection(name)
        .where(where)
        .orderBy(orderBy, order)
        .skip(skip)
        .limit(limit)
        .get();
      return res.data;
    },
    COLLECTIONS,
  };
}

/** 默认 store：按需初始化，避免每个函数入口重复写 init */
function store() {
  return createCloudStore(sdk());
}

module.exports = { COLLECTIONS, createCloudStore, sdk, setSdk, store };
