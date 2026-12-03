// pages/My/My.js
// 我的学习：学习时长/类别概览 + 收藏列表（儿童端学习数据）。
const api = require('../../utils/api');

Page({
  data: {
    totalMinutes: 0,
    dayStreak: 0,
    categories: [],
    favorites: [],
    loading: true,
  },

  onShow() {
    this.load();
  },

  async load() {
    this.setData({ loading: true });
    try {
      const overview = await api.childOverview();
      const favorites = await api.favoriteList({ page: 1, pageSize: 20 });
      const totalSeconds = (overview && (overview.totalSeconds || overview.totalWatchSeconds)) || 0;
      const rawCategories = (overview && (overview.categories || [])) || [];
      this.setData({
        totalMinutes: Math.round(totalSeconds / 60),
        dayStreak: (overview && ((overview.days || []).length || overview.activeDays)) || 0,
        categories: rawCategories.map((c) => ({
          name: c.name || c.category || '其他',
          minutes: Math.round((c.seconds || c.watchSeconds || 0) / 60),
        })),
        favorites: ((favorites && favorites.list) || []).map((f) => ({
          id: f.targetId,
          title: f.title || '课程',
          thumbnail: f.coverFileID || '/asset/imgs/lesson1.png',
        })),
        loading: false,
      });
    } catch (e) {
      this.setData({ loading: false });
    }
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (id) wx.navigateTo({ url: `/pages/index/index?id=${id}` });
  },

  goHome() {
    wx.redirectTo({ url: '/pages/FirstPage/FirstPage' });
  },
});
