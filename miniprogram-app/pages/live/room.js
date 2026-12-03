// pages/live/room.js
// 直播间：加入房间 → 播放（live-player / WebRTC）→ 文字互动（轮询增量）→ 主播结束直播。
const api = require('../../utils/api');
const { enterLive } = require('../../utils/live');

Page({
  data: {
    liveId: '',
    detail: {},
    playUrl: '',
    joining: false,
    joined: false,
    messages: [],
    inputValue: '',
    isAnchor: false,
    mode: '',
    scrollTop: 0,
  },

  onLoad(options) {
    const id = options.id || '';
    this.setData({ liveId: id });
    if (!id) return wx.showToast({ title: '直播不存在', icon: 'none' });
    this.loadDetail();
  },

  onUnload() {
    this.leave();
  },

  async loadDetail() {
    try {
      const detail = await api.liveDetail(this.data.liveId);
      this.setData({
        detail: {
          title: detail.title,
          anchor: detail.anchorNickname || '志愿者老师',
          status: detail.status,
          replayFileID: detail.recordingFileID || detail.replayFileID || '',
        },
        isAnchor: detail.isAnchor || false,
      });
      if (detail.status === 'living' || detail.status === 'replay_online') this.join();
    } catch (e) {
      /* toast 已统一处理 */
    }
  },

  async join() {
    if (this.data.joining || this.data.joined) return;
    this.setData({ joining: true });
    try {
      const session = await enterLive(this.data.liveId, 'viewer', {
        onAnchorOffline: () => wx.showToast({ title: '老师已结束直播', icon: 'none' }),
        onControl: (msg) => wx.showToast({ title: msg.action === 'screen' ? '老师正在共享屏幕' : '老师切换了摄像头', icon: 'none' }),
      });
      this.session = session;
      this.setData({
        joined: true,
        joining: false,
        mode: session.mode,
        playUrl: session.playUrl || (this.data.detail.replayFileID ? this.data.detail.replayFileID : ''),
      });
      this.startPolling();
    } catch (e) {
      this.setData({ joining: false });
    }
  },

  async leave() {
    this.stopPolling();
    if (this.session) {
      try {
        await this.session.close();
      } catch (e) {
        /* ignore */
      }
      this.session = null;
    }
  },

  /** 文字互动：每 5 秒按 seq 增量拉取（弱网下比长连接更稳） */
  startPolling() {
    this.lastSeq = 0;
    this.poll();
    this.timer = setInterval(() => this.poll(), 5000);
  },

  stopPolling() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  },

  async poll() {
    try {
      const res = await api.liveMessages(this.data.liveId, this.lastSeq);
      const list = (res && res.list) || [];
      if (!list.length) return;
      this.lastSeq = list[list.length - 1].seq || this.lastSeq + list.length;
      const messages = this.data.messages.concat(
        list.map((m) => ({ id: m._id, nickname: m.nickname || '同学', content: m.content, mine: m.openid === this.myOpenid })),
      );
      this.setData({ messages, scrollTop: messages.length * 1000 });
    } catch (e) {
      /* 轮询失败静默重试 */
    }
  },

  onInput(e) {
    this.setData({ inputValue: e.detail.value });
  },

  async send() {
    const content = (this.data.inputValue || '').trim();
    if (!content) return;
    try {
      await api.sendLiveMessage(this.data.liveId, content);
      this.setData({ inputValue: '' });
      this.poll();
    } catch (e) {
      /* toast 已统一处理 */
    }
  },

  async endLive() {
    wx.showModal({
      title: '结束直播',
      content: '结束后视频将自动录制并提交学院管理员审核，审核通过后进入回放专区。',
      success: async (r) => {
        if (!r.confirm) return;
        try {
          await api.endLive(this.data.liveId, { durationSec: this.watchSeconds || 0 });
          wx.showToast({ title: '已结束，等待审核', icon: 'success' });
          setTimeout(() => wx.navigateBack(), 1200);
        } catch (e) {
          /* ignore */
        }
      },
    });
  },

  onTimeUpdate(e) {
    this.watchSeconds = e.detail.currentTime || 0;
  },
});
