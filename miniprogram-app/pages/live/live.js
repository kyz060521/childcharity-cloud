// pages/live/live.js
// 直播广场：正在直播 + 回放专区（儿童端只能看到 living 与 replay_online，由服务端过滤）。
const api = require('../../utils/api');

Page({
  data: {
    living: [],
    replays: [],
    loading: true,
    isVolunteer: false,
  },

  onShow() {
    this.load();
  },

  async load() {
    this.setData({ loading: true });
    try {
      const [liveRes, replayRes, me] = await Promise.all([
        api.liveList({ page: 1, pageSize: 20 }),
        api.liveList({ status: 'replay_online', page: 1, pageSize: 20 }),
        api.me().catch(() => null),
      ]);
      const roles = (me && me.roles) || [];
      this.setData({
        living: ((liveRes && liveRes.list) || []).filter((l) => l.status === 'living' || l.status === 'scheduled').map(this.toCard),
        replays: ((replayRes && replayRes.list) || []).map(this.toCard),
        isVolunteer: roles.includes('volunteer'),
        loading: false,
      });
    } catch (e) {
      this.setData({ loading: false });
    }
  },

  toCard(l) {
    return {
      id: l._id,
      title: l.title,
      status: l.status,
      anchor: l.anchorNickname || '志愿者老师',
      startAt: l.startedAt || l.plannedAt || '',
      cover: l.coverFileID || '/asset/imgs/lesson1.png',
      viewers: l.viewerCount || l.peakViewers || 0,
    };
  },

  enter(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/live/room?id=${id}` });
  },

  goCreate() {
    wx.navigateTo({ url: '/pages/mycontent/mycontent' });
  },
});
