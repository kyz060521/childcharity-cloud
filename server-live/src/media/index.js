/**
 * 媒体适配器：把"谁在转发媒体"从信令中解耦。
 * - relay（默认，零原生依赖）：SFU 只做 SDP/ICE 中继与房间管理，媒体走端到端 P2P，适合小规模与本地联调；
 * - mediasoup（生产推荐）：真 SFU，一对多转发、端侧只解一路流，配 FEC/码率自适应。
 * 切换方式：MEDIA_MODE=mediasoup 且安装 mediasoup（需 Linux 编译环境）。
 */

const { config } = require('../config');
const { log } = require('../logger');

function relayAdapter() {
  const sessions = new Map(); // roomId -> { offers: Map }

  return {
    mode: 'relay',
    describe(roomId) {
      return {
        mode: 'relay',
        iceServers: buildIceServers(),
        degrade: { enabled: true, maxBitrateKbps: 800, jitterBufferMs: 200, fec: true },
      };
    },
    async publish(roomId, uid, sdp) {
      const s = sessions.get(roomId) || { offers: new Map() };
      s.offers.set(`anchor:${uid}`, sdp);
      sessions.set(roomId, s);
      log('info', 'media_publish', { roomId, uid, sdpType: sdp && sdp.type });
      return sdp; // relay 模式原样回执，端到端协商
    },
    async subscribe(roomId, uid, anchorUid) {
      return { type: 'offer', sdp: '', note: `relay:${anchorUid}` };
    },
    async answer(roomId, uid, sdp) {
      log('info', 'media_answer', { roomId, uid });
      return true;
    },
    async candidate(roomId, uid, candidate) {
      log('debug', 'media_candidate', { roomId, uid, candidate });
      return true;
    },
    async onLeave(roomId, uid) {
      const s = sessions.get(roomId);
      if (s) s.offers.delete(`anchor:${uid}`);
      return true;
    },
  };
}

function buildIceServers() {
  const iceServers = [{ urls: config.stunUrls }];
  if (config.turnUrl) iceServers.push({ urls: config.turnUrl, username: config.turnUser, credential: config.turnPass });
  return iceServers;
}

function mediasoupAdapter() {
  // 生产实现骨架：初始化 worker/router，publish 时 createProducer，subscribe 时 createConsumer。
  // 未安装 mediasoup 时抛错，避免静默降级成 fake SFU。
  // eslint-disable-next-line global-require
  const mediasoup = require('mediasoup');
  let worker = null;
  const routers = new Map();
  const transports = new Map();

  async function routerFor(roomId) {
    if (!worker) {
      worker = await mediasoup.createWorker({ logLevel: 'warn', rtcMinPort: 40000, rtcMaxPort: 40100 });
    }
    if (!routers.has(roomId)) {
      const router = await worker.createRouter({
        mediaCodecs: [
          { kind: 'audio', mimeType: 'audio/opus', clockRate: 48000, channels: 2 },
          { kind: 'video', mimeType: 'video/VP8', clockRate: 90000 },
          { kind: 'video', mimeType: 'video/H264', clockRate: 90000, parameters: { 'packetization-mode': 1 } },
        ],
      });
      routers.set(roomId, router);
    }
    return routers.get(roomId);
  }

  return {
    mode: 'mediasoup',
    describe(roomId) {
      return { mode: 'mediasoup', iceServers: buildIceServers(), degrade: { enabled: true, fec: true, maxBitrateKbps: 1200 } };
    },
    async publish(roomId, uid) {
      const router = await routerFor(roomId);
      const transport = await router.createWebRtcTransport({
        listenIp: '0.0.0.0',
        enableUdp: true,
        enableTcp: true,
        preferUdp: true,
      });
      transports.set(`${roomId}:${uid}`, transport);
      return { type: 'answer', sdp: transport.sdpAnswer || '', transportId: transport.id, iceParameters: transport.iceParameters, iceCandidates: transport.iceCandidates, dtlsParameters: transport.dtlsParameters };
    },
    async subscribe(roomId, uid) {
      const router = await routerFor(roomId);
      return { type: 'offer', sdp: `router:${router.id}`, roomId, uid };
    },
    async answer() {
      return true;
    },
    async candidate() {
      return true;
    },
    async onLeave(roomId, uid) {
      const t = transports.get(`${roomId}:${uid}`);
      if (t) {
        t.close();
        transports.delete(`${roomId}:${uid}`);
      }
      return true;
    },
  };
}

function createMediaAdapter() {
  if ((process.env.MEDIA_MODE || 'relay') === 'mediasoup') {
    return mediasoupAdapter();
  }
  return relayAdapter();
}

module.exports = { createMediaAdapter, buildIceServers };
