// pages/index/index.js
// 课程详情：真实数据来自 content.detail，评论走 comment.*，播放进度上报 learning.report。
const api = require('../../utils/api');

function formatTime(ts) {
  const d = new Date(ts || Date.now());
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

Page({
  data: {
    videoDetail: {},
    videoId: '',
    poster: '/image/7.jpeg',
    src: '',
    inputValue: '',
    isPlay: false,
    danmuBtn: true,
    lastClickTime: 0,
    danmuList: [],
    tabs: ['简介', '评论'],
    activeIndex: 0,
    videoRecommendList: [],
    commentNum: 0,
    commentList: [],
    favorited: false,
    loading: true,
  },

  onReady() {
    this.videoContext = wx.createVideoContext('myVideo');
  },

  onLoad(options) {
    const id = options.id || '';
    this.setData({ videoId: id });
    if (!id) {
      wx.showToast({ title: '课程不存在', icon: 'none' });
      return;
    }
    this.loadDetail(id);
    this.loadComments(1);
    this.loadRecommend();
  },

  onUnload() {
    this.flushLearning();
  },

  async loadDetail(id) {
    try {
      const detail = await api.contentDetail(id);
      this.setData({
        videoDetail: {
          title: detail.title,
          description: detail.summary || '',
          subjectTags: detail.subjectTags || [],
          author: detail.ownerNickname || '志愿者老师',
          viewCount: detail.viewCount || 0,
        },
        src: detail.videoFileID || '',
        poster: detail.coverFileID || '/image/7.jpeg',
        favorite: !!detail.favorited,
        favorited: !!detail.favorited,
        loading: false,
      });
      // 观看行为埋点（数据分析模块）
      api.track({ event: 'view', targetType: 'course', targetId: id }).catch(() => {});
    } catch (e) {
      this.setData({ loading: false });
    }
  },

  async loadComments(page = 1) {
    try {
      const res = await api.commentList('course', this.data.videoId, { page, pageSize: 20 });
      const list = (res && res.list) || [];
      const mapped = list.map((c) => ({
        commentId: c._id,
        username: c.nickname || '同学',
        portrait: c.avatarUrl || '/image/no_login.png',
        creatTime: formatTime(c.createdAt),
        commentDetail: c.content,
        replyList: (c.replies || []).map((r) => ({
          replyId: r._id,
          username: r.nickname || '同学',
          portrait: r.avatarUrl || '/image/no_login.png',
          toUsername: c.nickname || '同学',
          creatTime: formatTime(r.createdAt),
          replyDetail: r.content,
        })),
      }));
      this.setData({
        commentList: page === 1 ? mapped : this.data.commentList.concat(mapped),
        commentNum: (res && res.total) || mapped.length,
      });
    } catch (e) {
      /* 评论失败不阻塞播放 */
    }
  },

  async loadRecommend() {
    try {
      const res = await api.contentList({ page: 1, pageSize: 4 });
      const list = ((res && res.list) || []).filter((i) => i._id !== this.data.videoId);
      this.setData({
        videoRecommendList: list.slice(0, 4).map((i) => ({
          poster: i.coverFileID || '/image/7.jpeg',
          title: i.title,
          author: i.ownerNickname || '志愿者老师',
          viewCounts: i.viewCount || 0,
          commentCounts: i.commentCount || 0,
          id: i._id,
        })),
      });
    } catch (e) {
      /* ignore */
    }
  },

  /** 累计播放秒数，切页/暂停时上报，按天累加（服务端用 $inc） */
  flushLearning() {
    if (!this.watchSeconds || !this.data.videoId) return;
    api
      .reportLearning({
        targetType: 'course',
        targetId: this.data.videoId,
        watchSeconds: Math.round(this.watchSeconds),
        category: (this.data.videoDetail.subjectTags || [])[0],
        position: Math.round(this.currentPosition || 0),
      })
      .catch(() => {});
    this.watchSeconds = 0;
  },

  onTimeUpdate(e) {
    this.currentPosition = e.detail.currentTime || 0;
  },

  bindPlay() {
    this.videoContext.play();
    this.videoStartAt = Date.now();
    this.setData({ isPlay: true });
  },

  bindPause() {
    this.videoContext.pause();
    if (this.videoStartAt) this.watchSeconds = (this.watchSeconds || 0) + (Date.now() - this.videoStartAt) / 1000;
    this.videoStartAt = 0;
    this.setData({ isPlay: false });
    this.flushLearning();
  },

  bindEnded() {
    this.bindPause();
    this.flushLearning();
  },

  doubleClickPlayAndPause(e) {
    const currentClickTime = e.timeStamp;
    const last = this.data.lastClickTime;
    if (last && currentClickTime - last < 350) {
      this.data.isPlay ? this.bindPause() : this.bindPlay();
    }
    this.setData({ lastClickTime: currentClickTime });
  },

  videoErrorCallback(e) {
    console.log('视频错误信息:', e.detail.errMsg);
  },

  tabClick(e) {
    this.setData({ activeIndex: Number(e.currentTarget.id) });
  },

  change(e) {
    this.setData({ activeIndex: e.detail.current });
  },

  bindInputBlur(e) {
    this.setData({ inputValue: e.detail.value });
  },

  /** 弹幕与评论都落到 comments 集合，走内容安全检测 */
  bindSendDanmu() {
    const text = (this.data.inputValue || '').trim();
    if (!text) return;
    api
      .addComment('course', this.data.videoId, text)
      .then(() => {
        this.setData({ inputValue: '' });
        this.loadComments(1);
        wx.showToast({ title: '已发送', icon: 'success' });
      })
      .catch(() => {});
  },

  /** 长按评论举报：理由单选，服务端累计 3 次转人工审核 */
  onReportComment(e) {
    const commentId = e && e.detail && e.detail.commentId;
    if (!commentId) return;
    wx.showActionSheet({
      itemList: ['广告/引流', '辱骂或歧视', '不适宜儿童内容', '其他'],
      success: (res) => {
        const reasons = ['广告/引流', '辱骂或歧视', '不适宜儿童内容', '其他'];
        api
          .reportComment(commentId, reasons[res.tapIndex])
          .then(() => wx.showToast({ title: '已提交举报', icon: 'success' }))
          .catch(() => {});
      },
    });
  },

  async toggleFavorite() {
    try {
      const res = await api.toggleFavorite('course', this.data.videoId);
      this.setData({ favorited: !!(res && res.favorited) });
      wx.showToast({ title: this.data.favorited ? '已收藏' : '已取消收藏', icon: 'none' });
    } catch (e) {
      /* toast 已由 request 统一处理 */
    }
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (id) wx.navigateTo({ url: `/pages/index/index?id=${id}` });
  },

  onShareAppMessage() {
    return { title: this.data.videoDetail.title || '公益教育课程', path: `/pages/index/index?id=${this.data.videoId}` };
  },
});
