// pages/search/search.js
// 搜索：云端列表接口无关键字参数，先在已发布资源里按标题/简介本地过滤，再点击进详情。
const api = require('../../utils/api');

Page({
  data: {
    keyword: '',
    results: [],
    history: [],
    searching: false,
    searched: false,
  },

  onLoad() {
    const history = wx.getStorageSync('searchHistory') || [];
    this.setData({ history });
  },

  onInput(e) {
    this.setData({ keyword: e.detail.value });
    if (e.detail.value) this.doSearch(e.detail.value);
  },

  onConfirm(e) {
    this.doSearch(e.detail.value || this.data.keyword);
  },

  async doSearch(keyword) {
    const kw = (keyword || '').trim();
    if (!kw) return this.setData({ results: [], searched: false });
    this.setData({ searching: true, keyword: kw });
    try {
      const res = await api.contentList({ page: 1, pageSize: 50 });
      const list = (res && res.list) || [];
      const results = list
        .filter((i) => (i.title || '').includes(kw) || (i.summary || '').includes(kw) || (i.subjectTags || []).join('').includes(kw))
        .map((i) => ({
          id: i._id,
          title: i.title,
          description: i.summary || '',
          thumbnail: i.coverFileID || '/asset/imgs/lesson1.png',
        }));
      this.remember(kw);
      this.setData({ results, searching: false, searched: true });
    } catch (e) {
      this.setData({ searching: false, searched: true });
    }
  },

  remember(kw) {
    const history = [kw].concat((this.data.history || []).filter((h) => h !== kw)).slice(0, 8);
    wx.setStorageSync('searchHistory', history);
    this.setData({ history });
  },

  tapHistory(e) {
    this.doSearch(e.currentTarget.dataset.kw);
  },

  clearHistory() {
    wx.removeStorageSync('searchHistory');
    this.setData({ history: [] });
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (id) wx.navigateTo({ url: `/pages/index/index?id=${id}` });
  },

  back() {
    wx.navigateBack();
  },
});
