/**
 * 内存数据库：本地单测与联调用的 store 实现，接口与 shared/cloud.js 的 cloud store 一致。
 * 只实现业务用到的子集（等值 / in / gt / gte+lt / regExp / inc）。
 */

let seq = 0;
function newId() {
  seq += 1;
  return `id_${seq}`;
}

function makeCommand() {
  return {
    inc: (n) => ({ __op: 'inc', value: n }),
    in: (arr) => ({ __op: 'in', value: arr }),
    gt: (v) => ({ __op: 'range', min: v, minInclusive: false, max: null }),
    gte: (v) => ({
      __op: 'range',
      min: v,
      minInclusive: true,
      max: null,
      and(other) {
        return { __op: 'range', min: v, minInclusive: true, max: other.max, maxExclusive: true };
      },
    }),
    lt: (v) => ({ __op: 'range', min: null, max: v, maxExclusive: true }),
    regExp: (re) => ({ __op: 'regex', value: re }),
  };
}

function toComparable(v) {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v).getTime();
  return v;
}

function matches(doc, where) {
  return Object.entries(where || {}).every(([key, cond]) => {
    if (cond === undefined) return true;
    if (cond === null) return doc[key] === null || doc[key] === undefined;
    const value = doc[key];
    if (cond && cond.__op === 'in') return cond.value.includes(value);
    if (cond && cond.__op === 'regex') return new RegExp(cond.value).test(String(value || ''));
    if (cond && cond.__op === 'range') {
      const c = toComparable(value);
      if (c === undefined || c === null) return false;
      if (cond.min !== null && cond.min !== undefined) {
        const min = toComparable(cond.min);
        if (cond.minInclusive ? c < min : c <= min) return false;
      }
      if (cond.max !== null && cond.max !== undefined) {
        const max = toComparable(cond.max);
        if (cond.maxExclusive ? c >= max : c > max) return false;
      }
      return true;
    }
    if (Array.isArray(value)) return value.includes(cond);
    if (cond instanceof Date || value instanceof Date) return toComparable(value) === toComparable(cond);
    return value === cond;
  });
}

class MemoryQuery {
  constructor(store, name, where = {}, opts = {}) {
    this.store = store;
    this.name = name;
    this.where = where;
    this.opts = { skip: 0, limit: 100, orderBy: null, order: 'asc', ...opts };
  }

  _rows() {
    let rows = this.store.rows(this.name).filter((d) => matches(d, this.where));
    if (this.opts.orderBy) {
      const key = this.opts.orderBy;
      const dir = this.opts.order === 'desc' ? -1 : 1;
      rows = rows.slice().sort((a, b) => {
        const av = toComparable(a[key]);
        const bv = toComparable(b[key]);
        if (av === bv) return 0;
        return (av > bv ? 1 : -1) * dir;
      });
    }
    return rows.slice(this.opts.skip, this.opts.skip + this.opts.limit);
  }

  async get() {
    return { data: this._rows().map((r) => ({ ...r })) };
  }

  async count() {
    return { total: this.store.rows(this.name).filter((d) => matches(d, this.where)).length };
  }

  async remove() {
    const rows = this.store.rows(this.name).filter((d) => matches(d, this.where));
    rows.forEach((r) => this.store.delete(this.name, r._id));
    return { stats: { removed: rows.length } };
  }

  orderBy(field, order) {
    return new MemoryQuery(this.store, this.name, this.where, { ...this.opts, orderBy: field, order });
  }

  skip(n) {
    return new MemoryQuery(this.store, this.name, this.where, { ...this.opts, skip: n });
  }

  limit(n) {
    return new MemoryQuery(this.store, this.name, this.where, { ...this.opts, limit: n });
  }

  where(where) {
    return new MemoryQuery(this.store, this.name, { ...this.where, ...where }, this.opts);
  }
}

class MemoryDoc {
  constructor(store, name, id) {
    this.store = store;
    this.name = name;
    this.id = id;
  }

  async get() {
    const doc = this.store.find(this.name, this.id);
    if (!doc) throw new Error('DOCUMENT_NOT_FOUND');
    return { data: { ...doc } };
  }

  async update({ data }) {
    const doc = this.store.find(this.name, this.id);
    if (!doc) return { stats: { updated: 0 } };
    Object.entries(data).forEach(([k, val]) => {
      if (val && val.__op === 'inc') doc[k] = (doc[k] || 0) + val.value;
      else doc[k] = val;
    });
    return { stats: { updated: 1 } };
  }

  async set({ data }) {
    this.store.put(this.name, this.id, data);
    return { stats: { updated: 1 } };
  }

  async remove() {
    this.store.delete(this.name, this.id);
    return { stats: { removed: 1 } };
  }
}

class MemoryCollection {
  constructor(store, name) {
    this.store = store;
    this.name = name;
  }

  doc(id) {
    return new MemoryDoc(this.store, this.name, id);
  }

  where(where) {
    return new MemoryQuery(this.store, this.name, where);
  }

  orderBy(field, order) {
    return new MemoryQuery(this.store, this.name, {}).orderBy(field, order);
  }

  limit(n) {
    return new MemoryQuery(this.store, this.name, {}).limit(n);
  }

  skip(n) {
    return new MemoryQuery(this.store, this.name, {}).skip(n);
  }

  async get() {
    return new MemoryQuery(this.store, this.name, {}).get();
  }

  async add({ data }) {
    const id = data._id || newId();
    this.store.put(this.name, id, data);
    return { _id: id };
  }

  async count() {
    return new MemoryQuery(this.store, this.name, {}).count();
  }

  async remove() {
    return new MemoryQuery(this.store, this.name, {}).remove();
  }
}

class MemoryStore {
  constructor(seed = {}) {
    this.db = {};
    Object.entries(seed).forEach(([name, rows]) => {
      this.db[name] = rows.map((r) => ({ ...r }));
    });
    this.command = makeCommand();
    this.now = () => new Date();
  }

  rows(name) {
    if (!this.db[name]) this.db[name] = [];
    return this.db[name];
  }

  find(name, id) {
    return this.rows(name).find((d) => d._id === id) || null;
  }

  put(name, id, data) {
    const rows = this.rows(name);
    const idx = rows.findIndex((d) => d._id === id);
    const doc = { ...data, _id: id };
    if (idx >= 0) rows[idx] = doc;
    else rows.push(doc);
    return doc;
  }

  delete(name, id) {
    const rows = this.rows(name);
    const idx = rows.findIndex((d) => d._id === id);
    if (idx >= 0) rows.splice(idx, 1);
  }

  collection(name) {
    return new MemoryCollection(this, name);
  }

  async get(name, id) {
    return this.find(name, id);
  }

  async add(name, data) {
    return this.collection(name).add({ data });
  }

  async count(name, where) {
    return new MemoryQuery(this, name, where).count().then((r) => r.total);
  }

  async list(name, where, opts = {}) {
    return new MemoryQuery(this, name, where, opts).get().then((r) => r.data);
  }

  async runTransaction(fn) {
    return fn({});
  }
}

module.exports = { MemoryStore, matches };
