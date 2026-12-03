/** HTTP 面：健康检查、Prometheus 指标、录制回调入口（全部无状态，便于 K8s 探针与 HPA）。 */

const { config } = require('./config');
const { log } = require('./logger');
const { signInternal } = require('./token');

const startedAt = Date.now();

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function healthHandler(req, res, rooms) {
  const stats = rooms.stats();
  json(res, 200, {
    status: 'ok',
    mode: process.env.MEDIA_MODE || 'relay',
    uptimeSec: Math.round((Date.now() - startedAt) / 1000),
    ...stats,
  });
}

function metricsHandler(req, res, rooms) {
  const stats = rooms.stats();
  const mem = process.memoryUsage();
  const lines = [
    '# HELP sfu_rooms 当前房间数',
    '# TYPE sfu_rooms gauge',
    `sfu_rooms ${stats.rooms}`,
    '# HELP sfu_peers 当前在线连接数',
    '# TYPE sfu_peers gauge',
    `sfu_peers ${stats.peers}`,
    '# HELP sfu_viewers 当前观看人数',
    '# TYPE sfu_viewers gauge',
    `sfu_viewers ${stats.viewers}`,
    '# HELP sfu_heap_used_bytes 堆内存占用',
    '# TYPE sfu_heap_used_bytes gauge',
    `sfu_heap_used_bytes ${mem.heapUsed}`,
    '# HELP sfu_uptime_seconds 运行时长',
    '# TYPE sfu_uptime_seconds counter',
    `sfu_uptime_seconds ${Math.round((Date.now() - startedAt) / 1000)}`,
  ];
  res.writeHead(200, { 'content-type': 'text/plain; version=0.0.4; charset=utf-8' });
  res.end(`${lines.join('\n')}\n`);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 64 * 1024) reject(new Error('BODY_TOO_LARGE'));
    });
    req.on('end', () => resolve(raw));
    req.on('error', reject);
  });
}

/**
 * 录制完成回调：SFU 侧把录像写对象存储后，通知 api-gateway（HTTP 触发器），
 * 由云函数把 live 记录改成 replay_pending，进入学院管理员审核队列。
 */
async function internalHandler(req, res, rooms) {
  try {
    const raw = await readBody(req);
    const body = JSON.parse(raw || '{}');
    const { roomId, recordingFileID, durationSec, ts, signature } = body;
    const expected = signInternal({ roomId, recordingFileID, durationSec });
    if (!ts || !signature || Math.abs(expected.ts - Number(ts)) > 300 || expected.signature !== signature) {
      return json(res, 403, { code: 'INTERNAL_SIGNATURE_INVALID' });
    }
    if (!config.gatewayUrl) {
      log('warn', 'gateway_not_configured', { roomId });
      return json(res, 202, { code: 0, note: 'gateway not configured, recording stored only' });
    }
    const innerBody = { action: 'live.recording.callback', payload: { roomId, recordingFileID, durationSec } };
    const signed = signInternal(innerBody);
    const resp = await fetch(config.gatewayUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...innerBody, ctx: { userId: 'sfu-service' }, ts: signed.ts, signature: signed.signature }),
    });
    const result = await resp.json().catch(() => ({}));
    log('info', 'recording_callback', { roomId, status: resp.status, code: result.code });
    return json(res, result.code === 0 ? 200 : 202, result);
  } catch (err) {
    log('error', 'recording_callback_failed', { error: err.message });
    return json(res, 400, { code: 'BAD_REQUEST' });
  }
}

module.exports = { healthHandler, internalHandler, metricsHandler };
