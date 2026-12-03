/**
 * 直播客户端适配：
 * - 小程序端：用 <live-player> 播放（微信原生，弱网下自动降级），房间令牌与消息走云函数；
 * - H5 / Flutter 端：用 WebRTC 直连 SFU，SDP/ICE 走 server-live WebSocket。
 * 两端共用同一份 live.join 返回的 { roomId, sfuToken, rtcConfig, wsUrl }，由客户端自选实现。
 */

const api = require('./api');

const ROLE = { ANCHOR: 'anchor', VIEWER: 'viewer' };

async function enterLive(liveId, role = ROLE.VIEWER, handlers = {}) {
  const session = await api.joinLive(liveId);
  const { roomId, sfuToken, rtcConfig, wsUrl, playUrl } = session;

  const isMiniprogram = typeof wx !== 'undefined' && wx.createLivePlayerContext;
  if (isMiniprogram && playUrl) {
    // 小程序路径：原生 live-player，不引入 WebRTC 依赖
    return {
      mode: 'live-player',
      roomId,
      playUrl,
      playerContext: wx.createLivePlayerContext(`lp-${liveId}`),
      close: () => api.leaveLive(liveId),
    };
  }

  // H5 / Flutter 路径：WebSocket 信令 + RTCPeerConnection
  const ws = new WebSocket(`${wsUrl}?token=${sfuToken}`);
  const pc = new RTCPeerConnection({ iceServers: rtcConfig.iceServers });

  pc.onicecandidate = (e) => {
    if (e.candidate) ws.send(JSON.stringify({ type: 'candidate', candidate: e.candidate }));
  };
  pc.ontrack = (e) => handlers.onTrack && handlers.onTrack(e.streams[0]);

  ws.onmessage = async (event) => {
    const msg = JSON.parse(event.data);
    if (msg.type === 'joined') ws.send(JSON.stringify({ type: 'subscribe' }));
    if (msg.type === 'subscribed') {
      await pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      ws.send(JSON.stringify({ type: 'answer', sdp: answer }));
    }
    if (msg.type === 'anchor_online') handlers.onAnchorOnline && handlers.onAnchorOnline();
    if (msg.type === 'anchor_offline') handlers.onAnchorOffline && handlers.onAnchorOffline();
    if (msg.type === 'control') handlers.onControl && handlers.onControl(msg);
    if (msg.type === 'ping') ws.send(JSON.stringify({ type: 'pong' }));
  };

  return {
    mode: 'webrtc',
    roomId,
    pc,
    ws,
    close: async () => {
      ws.send(JSON.stringify({ type: 'leave' }));
      ws.close();
      pc.close();
      await api.leaveLive(liveId);
    },
  };
}

module.exports = { enterLive, ROLE };
