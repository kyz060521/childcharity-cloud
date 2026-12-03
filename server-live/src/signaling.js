/**
 * 信令处理：join / publish / subscribe / SDP / ICE / 控制指令（摄像头切换、屏幕共享）。
 * 媒体面：anchor 与 viewer 的 SDP 由 SFU 适配器处理；relay 模式直接做端到端中继（弱网回退）。
 */

const { log } = require('./logger');
const { createMediaAdapter } = require('./media');

const media = createMediaAdapter();

function attachSignaling(wss, rooms) {
  const heartbeat = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (ws.isAlive === false) return ws.terminate();
      ws.isAlive = false;
      try {
        ws.send(JSON.stringify({ type: 'ping', t: Date.now() }));
      } catch (e) {
        /* ignore */
      }
    });
  }, 30000);
  heartbeat.unref();

  wss.on('connection', (ws) => {
    const identity = ws.identity;
    const { roomId, uid, role } = identity;
    ws.isAlive = true;

    const joined = rooms.join(roomId, uid, ws, role);
    if (joined.error) {
      ws.send(JSON.stringify({ type: 'error', code: joined.error }));
      ws.close(4003, joined.error);
      return;
    }
    const room = joined.room;

    log('info', 'peer_joined', { roomId, uid, role, viewers: room.viewerCount() });
    ws.send(
      JSON.stringify({
        type: 'joined',
        roomId,
        uid,
        role,
        peers: room.viewerCount(),
        rtc: media.describe(roomId),
      }),
    );
    // anchor 上线通知所有订阅方，触发其发起订阅
    if (role === 'anchor') room.broadcast({ type: 'anchor_online', uid }, uid);

    ws.on('message', async (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch (e) {
        return ws.send(JSON.stringify({ type: 'error', code: 'BAD_MESSAGE' }));
      }
      ws.isAlive = true;
      const peer = room.peers.get(uid);
      if (peer) peer.lastSeen = Date.now();

      try {
        switch (msg.type) {
          case 'pong':
          case 'ping':
            return ws.send(JSON.stringify({ type: 'pong', t: Date.now() }));

          case 'publish': {
            if (role !== 'anchor') throw new Error('FORBIDDEN_PUBLISH');
            const answer = await media.publish(roomId, uid, msg.sdp);
            room.broadcast({ type: 'anchor_published', uid }, uid);
            return ws.send(JSON.stringify({ type: 'published', sdp: answer }));
          }

          case 'subscribe': {
            const anchorEntry = Array.from(room.peers.entries()).find(([, p]) => p.role === 'anchor');
            if (!anchorEntry) return ws.send(JSON.stringify({ type: 'error', code: 'ANCHOR_OFFLINE' }));
            const [anchorUid] = anchorEntry;
            if (anchorUid === uid) return ws.send(JSON.stringify({ type: 'error', code: 'ANCHOR_CANNOT_SUBSCRIBE_SELF' }));
            const offer = await media.subscribe(roomId, uid, anchorUid);
            return ws.send(JSON.stringify({ type: 'subscribed', sdp: offer.sdp, sdpType: offer.type }));
          }

          case 'answer': {
            await media.answer(roomId, uid, msg.sdp);
            return null;
          }

          case 'candidate': {
            await media.candidate(roomId, uid, msg.candidate);
            return null;
          }

          case 'control': {
            // 摄像头切换 / 屏幕共享，由主播下发，服务端记审计并广播
            if (role !== 'anchor') throw new Error('FORBIDDEN_CONTROL');
            room.broadcast({ type: 'control', action: msg.action, from: uid }, uid);
            log('info', 'live_control', { roomId, action: msg.action });
            return null;
          }

          case 'leave':
            return ws.close(1000, 'leave');

          default:
            return ws.send(JSON.stringify({ type: 'error', code: 'UNKNOWN_TYPE' }));
        }
      } catch (err) {
        log('warn', 'signal_error', { roomId, uid, type: msg.type, error: err.message });
        ws.send(JSON.stringify({ type: 'error', code: err.message }));
      }
    });

    ws.on('close', async () => {
      room.remove(uid);
      try {
        await media.onLeave(roomId, uid);
      } catch (e) {
        /* ignore */
      }
      log('info', 'peer_left', { roomId, uid, role, viewers: room.viewerCount() });
      room.broadcast({ type: 'peer_left', uid, role });
      if (role === 'anchor') room.broadcast({ type: 'anchor_offline', uid });
    });

    ws.on('pong', () => {
      ws.isAlive = true;
    });
  });
}

module.exports = { attachSignaling };
