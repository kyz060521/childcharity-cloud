// pages/FirstPage/index.js
const app = getApp()

Page({
  data: {
    cataList: [
      { title: "推荐" },
      { title: "美术" },
      { title: "英语" },
      { title: "音乐" },
      { title: "体育" },
      { title: "自然科学" }
    ],
    activeCataIndex: 0,
    indicatorPosition: 0,
    navList: [
      { icon: "/asset/imgs/baike_knowledge.png", title: "百科知识", path: "/pages/baike_knowledge/baike_knowledge" },
      { icon: "/asset/imgs/readbook.png", title: "学前教育", path: "/pages/readbook/readbook" },
      { icon: "/asset/imgs/english.png", title: "英语启蒙", path: "/pages/english/english" },
      { icon: "/asset/imgs/sleep_story.png", title: "哄睡故事", path: "/pages/sleep_story/sleep_story" }
    ],
    grades: ['一年级', '二年级', '三年级', '四年级'],
    selectedGrade: '一年级',
    selectedGradeIndex: 0,
    courses_1: [
      { id: 1, title: '课程1', description: '这里是课程1的简介', thumbnail: '/asset/imgs/lesson1.webp', views: 50.2, detailPagePath: '/pages/index/index' },
      { id: 2, title: '课程2', description: '这里是课程2的简介', thumbnail: '/asset/imgs/lesson2.webp', views: 50.2, detailPagePath: '/pages/index/index' },
      { id: 3, title: '课程3', description: '这里是课程3的简介', thumbnail: '/asset/imgs/lesson3.webp', views: 50.2, detailPagePath: '/pages/index/index' }
    ],
    PerRecommen_Courses: [
      { id: 4, title: '课程4', description: '这里是课程4的简介', thumbnail: '/asset/imgs/lesson4.webp', views: 50.2, detailPagePath: '/pages/index/index' },
      { id: 5, title: '课程5', description: '这里是课程5的简介', thumbnail: '/asset/imgs/lesson5.webp', views: 50.2, detailPagePath: '/pages/index/index' },
      { id: 6, title: '课程6', description: '这里是课程6的简介', thumbnail: '/asset/imgs/lesson6.webp', views: 50.2, detailPagePath: '/pages/index/index' },
      { id: 7, title: '课程7', description: '这里是课程7的简介', thumbnail: '/asset/imgs/lesson7.webp', views: 50.2, detailPagePath: '/pages/index/index' }
    ],
    // 懒加载控制：视频推荐区滚到可见才渲染
    showRecommend: false,
    thumbLoaded: 0
  },

  onLoad(options) {},

  onReady() {
    const t0 = (app && app.globalData && app.globalData.t0) || Date.now()
    console.log('[perf] 首屏渲染完成，距启动 ' + (Date.now() - t0) + 'ms')

    // 观察“视频推荐”标题，进入视口前 100px 才加载 4 张图
    let revealed = false
    const reveal = (reason) => {
      if (revealed) return
      revealed = true
      this.setData({ showRecommend: true })
      console.log('[perf] 视频推荐区开始加载（' + reason + '），距启动 ' + (Date.now() - t0) + 'ms')
    }
    try {
      const obs = wx.createIntersectionObserver(this, { thresholds: [0] })
      obs.relativeToViewport({ bottom: 100 }).observe('.new-course2', () => {
        reveal('进入视口')
        obs.disconnect()
      })
    } catch (e) {
      console.warn('[perf] IntersectionObserver 不可用，直接加载', e)
      reveal('降级')
    }
    // 兜底：2 秒后仍未触发就照常渲染，避免内容不出现
    setTimeout(() => reveal('兜底超时'), 2000)
  },

  onShow() {},

  // 首屏 3 张缩略图加载完成打点
  onThumbLoad() {
    const n = this.data.thumbLoaded + 1
    this.setData({ thumbLoaded: n })
    if (n === this.data.courses_1.length) {
      const t0 = (app && app.globalData && app.globalData.t0) || Date.now()
      console.log('[perf] 首屏缩略图全部加载完成，距启动 ' + (Date.now() - t0) + 'ms')
    }
  },

  onReachBottom() {},
  onShareAppMessage() {},

  // 原文件缺失的 nav 处理函数，点击“百科知识”等会报错，这里补上
  nav(e) {
    const path = e.currentTarget.dataset.path
    if (!path) return
    wx.navigateTo({ url: path })
  },

  goToVideoDetail(event) {
    const courseId = event.currentTarget.dataset.id
    wx.navigateTo({ url: `/pages/index/index?id=${courseId}` })
  },

  cata(event) {
    const index = event.currentTarget.dataset.index
    this.setData({ activeCataIndex: index })
  },

  setActiveCata(index) {
    this.setData({ activeCataIndex: index })
  },

  play(e) {
    const id = e.currentTarget.dataset.id
    if (id) this.setData({ videoCurrent: id })
  },

  search() {
    wx.redirectTo({ url: '/pages/search/search' })
  },

  navigateToHome() {
    wx.redirectTo({ url: '/pages/FirstPage/FirstPage' })
  },

  navigateToCourses() {
    wx.redirectTo({ url: '/pages/Lesson/Lesson' })
  },

  navigateToProfile() {
    wx.redirectTo({ url: '/pages/me2/me2' })
  },

  bindGradeChange(e) {
    const selectedGradeIndex = e.detail.value
    const selectedGrade = this.data.grades[selectedGradeIndex]
    this.setData({ selectedGradeIndex, selectedGrade })
  }
})
