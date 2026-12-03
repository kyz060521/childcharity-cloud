// pages/Lesson/Lesson.js
// 课程库：按学科筛选 + 分页加载已审核课程。
const api = require('../../utils/api');

const SUBJECTS = ['全部', '思想品德', '美育', '心理健康', '英语', '科学', '安全教育', '体育'];

Page({
  data: {
    subjects: SUBJECTS,
    activeIndex: 0,
    courses: [],
    page: 1,
    hasMore: true,
    loading: false,
  },

  onLoad() {
    this.load(true);
  },

  onShow() {
    if (!this.data.courses.length) this.load(true);
  },

  async load(reset = false) {
    if (this.data.loading) return;
    const subject = this.data.activeIndex === 0 ? undefined : SUBJECTS[this.data.activeIndex];
    const page = reset ? 1 : this.data.page + 1;
    this.setData({ loading: true });
    try {
      const res = await api.contentList({ subject, page, pageSize: 12 });
      const list = ((res && res.list) || []).map((i) => ({
        id: i._id,
        title: i.title,
        description: i.summary || '',
        thumbnail: i.coverFileID || '/asset/imgs/lesson1.png',
        tags: i.subjectTags || [],
        durationMin: Math.round((i.durationSec || 0) / 60),
      }));
      this.setData({
        courses: reset ? list : this.data.courses.concat(list),
        page,
        hasMore: list.length >= 12,
        loading: false,
      });
    } catch (e) {
      this.setData({ loading: false, hasMore: false });
    }
  },

  switchSubject(e) {
    const index = Number(e.currentTarget.dataset.index);
    this.setData({ activeIndex: index }, () => this.load(true));
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (id) wx.navigateTo({ url: `/pages/index/index?id=${id}` });
  },

  goLive() {
    wx.navigateTo({ url: '/pages/live/live' });
  },

  onPullDownRefresh() {
    this.load(true).then(() => wx.stopPullDownRefresh());
  },

  onReachBottom() {
    if (this.data.hasMore) this.load(false);
  },

  navigateToHome() {
    wx.redirectTo({ url: '/pages/FirstPage/FirstPage' });
  },
  navigateToCourses() {
    wx.redirectTo({ url: '/pages/Lesson/Lesson' });
  },
  navigateToProfile() {
    wx.redirectTo({ url: '/pages/me2/me2' });
  },
});
