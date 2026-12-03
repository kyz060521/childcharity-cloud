/**
 * SFU 信令冒烟测试：签发房间令牌 → WS 建连 → anchor 入房 → viewer 入房 → 退房。
 * 运行：node --test test/*.test.js
 */

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { spawn } = require('child_process');
const path = require('path');
const WebSocket = require('ws');

const PORT = 18555;
const SECRET = 'test-sfu-secret';

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function signToken(payload) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const sig = b64url(crypto.createHmac('sha256', SECRET).update(`${header}.${body}`).digest());
  return `${header}.${body}.${sig}`;
}

function waitFor(ws, type, timeout = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting ${type}`)), timeout);
    const onMessage = (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === type) {
        clearTimeout(timer);
        ws.off('message', onMessage);
        resolve(msg);
      }
    };
    ws.on('message', onMessage);
  });
}

let server;

test.before(async () => {
  server = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), SFU_SECRET: SECRET, INTERNAL_SECRET: SECRET, APP_ENV: 'development' },
    stdio: 'ignore',
  });
  await new Promise((r) => setTimeout(r, 1200));
});

test.after(() => {
  if (server) server.kill('SIGTERM');
});

test('健康检查返回 ok', async () => {
  const res = await fetch(`http://127.0.0.1:${PORT}/healthz`);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.status, 'ok');
});

test('无令牌连接被拒绝', async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  const closed = await new Promise((resolve) => {
    ws.on('error', () => resolve(true));
    ws.on('close', () => resolve(true));
  });
  assert.ok(closed);
});

test('anchor 入房后 viewer 可入房并收到房间信息', async () => {
  const anchorToken = signToken({ roomId: 'room-1', uid: 't1', role: 'anchor', kind: 'sfu', exp: Math.floor(Date.now() / 1000) + 3600 });
  const viewerToken = signToken({ roomId: 'room-1', uid: 'c1', role: 'viewer', kind: 'sfu', exp: Math.floor(Date.now() / 1000) + 3600 });

  const anchor = new WebSocket(`ws://127.0.0.1:${PORT}/?token=${anchorToken}`);
  const joined = await waitFor(anchor, 'joined');
  assert.equal(joined.role, 'anchor');
  assert.ok(joined.rtc.iceServers.length >= 1);

  const viewer = new WebSocket(`ws://127.0.0.1:${PORT}/?token=${viewerToken}`);
  const viewerJoined = await waitFor(viewer, 'joined');
  assert.equal(viewerJoined.role, 'viewer');
  assert.equal(viewerJoined.peers, 1);

  anchor.send(JSON.stringify({ type: 'leave' }));
  viewer.close();
  await new Promise((r) => setTimeout(r, 300));
});

test('已过期令牌被拒绝', async () => {
  const token = signToken({ roomId: 'room-2', uid: 'x', role: 'viewer', kind: 'sfu', exp: Math.floor(Date.now() / 1000) - 10 });
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/?token=${token}`);
  const closed = await new Promise((resolve) => {
    ws.on('error', () => resolve(true));
    ws.on('close', () => resolve(true));
  });
  assert.ok(closed);
});
