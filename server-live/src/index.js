/**
 * server-live：WebRTC 信令与房间服务（云原生容器微服务）
 * 志愿者端推流 → SFU 转发 → 儿童端订阅；ICE/STUN/TURN 下发；录制回调。
 * 媒体转发由 media adapter 承载（默认 relay 适配器，生产可切 mediasoup）。
 */

const http = require('http');
const { WebSocketServer } = require('ws');
const { config } = require('./config');
const { verifyToken } = require('./token');
const { RoomStore } = require('./rooms');
const { attachSignaling } = require('./signaling');
const { healthHandler, metricsHandler, internalHandler } = require('./http');
const { log } = require('./logger');

const rooms = new RoomStore();

const server = http.createServer(async (req, res) => {
  if (req.url === '/healthz') return healthHandler(req, res, rooms);
  if (req.url === '/metrics') return metricsHandler(req, res, rooms);
  if (req.url === '/internal/recording' && req.method === 'POST') return internalHandler(req, res, rooms);
  res.writeHead(404, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ code: 'NOT_FOUND' }));
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const token = url.searchParams.get('token');
  const result = verifyToken(token);
  if (!result.valid) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    log('warn', 'ws_rejected', { reason: result.reason });
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    ws.identity = result.payload;
    wss.emit('connection', ws, req);
  });
});

attachSignaling(wss, rooms);

server.listen(config.port, () => {
  log('info', 'server_started', { port: config.port, env: config.env });
});

function shutdown(signal) {
  log('info', 'shutdown', { signal });
  wss.clients.forEach((c) => c.close(1001, 'server shutting down'));
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
