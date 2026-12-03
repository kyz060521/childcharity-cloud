// pages/FirstPage/FirstPage.js
// 首页：目录切换 + 知识板块入口 + 课程列表。数据来源改为 api-gateway（原来直连 courses 集合）。
const api = require('../../utils/api');

const DEFAULT_THUMB = '/asset/imgs/lesson1.png';
const PLACEHOLDER = [
  {
    id: 'demo-1',
    title: '认识我们的家乡',
    description: '第一课：用地图认识自己所在的村庄',
    thumbnail: '/asset/imgs/lesson1.png',
    views: 1.2,
    detailPagePath: '/pages/index/index',
  },
];

Page({
  data: {
    cataList: [
      { title: '推荐' },
      { title: '思想品德' },
      { title: '美育' },
      { title: '心理健康' },
      { title: '英语' },
      { title: '科学' },
      { title: '安全教育' },
      { title: '体育' },
    ],
    activeCataIndex: 0,
    indicatorPosition: 0,

    navList: [
      { icon: '/asset/imgs/baike_knowledge.png', title: '百科知识', path: '/pages/baike_knowledge/baike_knowledge' },
      { icon: '/asset/imgs/readbook.png', title: '学前教育', path: '/pages/readbook/readbook' },
      { icon: '/asset/imgs/english.png', title: '英语启蒙', path: '/pages/english/english' },
      { icon: '/asset/imgs/sleep_story.png', title: '哄睡故事', path: '/pages/sleep_story/sleep_story' },
    ],

    grades: ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级'],
    selectedGrade: '一年级',
    selectedGradeIndex: 0,

    courses_1: [],
    PerRecommen_Courses: [],
    loading: false,
    currentPage: 1,
    hasMore: true,
  },

  onLoad() {
    this.loadCourses(true);
  },

  onShow() {
    if (getApp().globalData.user === null) getApp().prefetchMe();
  },

  /** 从网关拉课程；推荐=全部，其他=按学科标签 */
  async loadCourses(reset = false) {
    if (this.data.loading) return;
    const subject = this.data.activeCataIndex === 0 ? undefined : this.data.cataList[this.data.activeCataIndex].title;
    const page = reset ? 1 : this.data.currentPage + 1;
    this.setData({ loading: true });
    try {
      const res = await api.contentList({ subject, page, pageSize: 10 });
      const list = (res && res.list) || [];
      const mapped = list.map((item) => this.toCard(item));
      this.setData({
        courses_1: reset ? mapped.slice(0, 3) : this.data.courses_1.concat(mapped),
        PerRecommen_Courses: reset ? mapped.slice(3) : this.data.PerRecommen_Courses.concat(mapped),
        currentPage: page,
        hasMore: list.length >= 10,
        loading: false,
      });
    } catch (e) {
      this.setData({ loading: false });
      // 首次加载失败时回落到占位数据，保证首页不白屏
      if (reset && !this.data.courses_1.length) this.setData({ courses_1: PLACEHOLDER, PerRecommen_Courses: [] });
    }
  },

  toCard(item) {
    return {
      id: item._id || item.id,
      title: item.title,
      description: item.summary || '',
      thumbnail: item.coverFileID || DEFAULT_THUMB, // 云存储 fileID 可直接给 image 组件
      views: item.viewCount ? (item.viewCount / 10000).toFixed(1) : 0,
      detailPagePath: '/pages/index/index',
      subjectTags: item.subjectTags || [],
    };
  },

  goToVideoDetail(event) {
    const id = event.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/pages/index/index?id=${id}` });
  },

  nav(event) {
    const path = event.currentTarget.dataset.path;
    if (path) wx.navigateTo({ url: path });
  },

  cata(event) {
    const index = Number(event.currentTarget.dataset.index);
    this.setData({ activeCataIndex: index, indicatorPosition: index * 44 }, () => {
      this.loadCourses(true);
    });
  },

  setActiveCata(index) {
    this.setData({ activeCataIndex: index }, () => this.loadCourses(true));
  },

  play(e) {
    const id = e.currentTarget.dataset.id;
    if (id) this.setData({ videoCurrent: id });
  },

  search() {
    wx.navigateTo({ url: '/pages/search/search' });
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

  bindGradeChange(e) {
    const selectedGradeIndex = Number(e.detail.value);
    this.setData({
      selectedGradeIndex,
      selectedGrade: this.data.grades[selectedGradeIndex],
    });
  },

  onPullDownRefresh() {
    this.loadCourses(true).then(() => wx.stopPullDownRefresh());
  },

  onReachBottom() {
    if (this.data.hasMore) this.loadCourses(false);
  },
});
