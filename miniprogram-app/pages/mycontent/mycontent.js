// pages/mycontent/mycontent.js
// 志愿者工作台：上传课程（云存储直传 + 网关建资源 + 提交审核）与开播（资源上传与开播流程）。
const api = require('../../utils/api');

const SUBJECTS = ['思想品德', '美育', '心理健康', '英语', '科学', '安全教育', '体育'];
const STATUS_TEXT = {
  draft: '草稿 · 待提交',
  pending: '待学院审核',
  published: '已上线',
  rejected: '已驳回',
  offline: '已下架',
};

Page({
  data: {
    tab: 'course',
    subjects: SUBJECTS,
    subjectIndex: 0,
    courses: [],
    lives: [],
    form: { title: '', summary: '', durationMin: '' },
    coverFileID: '',
    videoFileID: '',
    videoName: '',
    uploading: false,
    loading: true,
  },

  onLoad() {
    this.load();
  },

  async load() {
    this.setData({ loading: true });
    try {
      const [courses, lives] = await Promise.all([
        api.myContent({ page: 1, pageSize: 30 }),
        api.liveList({ page: 1, pageSize: 20 }),
      ]);
      this.setData({
        courses: ((courses && courses.list) || []).map((c) => ({
          id: c._id,
          title: c.title,
          status: c.status,
          statusText: STATUS_TEXT[c.status] || c.status,
          canSubmit: c.status === 'draft' || c.status === 'rejected',
          rejectReason: c.reviewNote || '',
        })),
        lives: ((lives && lives.list) || []).map((l) => ({
          id: l._id,
          title: l.title,
          status: l.status,
          statusText: { scheduled: '未开始', living: '直播中', ended: '已结束', replay_pending: '回放待审核', replay_online: '回放已上线', replay_rejected: '回放被驳回' }[l.status] || l.status,
          live: l.status === 'living',
        })),
        loading: false,
      });
    } catch (e) {
      this.setData({ loading: false });
    }
  },

  switchTab(e) {
    this.setData({ tab: e.currentTarget.dataset.tab });
  },

  onInput(e) {
    this.setData({ [`form.${e.currentTarget.dataset.field}`]: e.detail.value });
  },

  onSubjectChange(e) {
    this.setData({ subjectIndex: Number(e.detail.value) });
  },

  chooseCover() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      success: async (res) => {
        const path = res.tempFiles[0].tempFilePath;
        wx.showLoading({ title: '上传封面', mask: true });
        try {
          const up = await wx.cloud.uploadFile({ cloudPath: `covers/${Date.now()}.jpg`, filePath: path });
          this.setData({ coverFileID: up.fileID });
        } catch (e) {
          wx.showToast({ title: '封面上传失败', icon: 'none' });
        } finally {
          wx.hideLoading();
        }
      },
    });
  },

  chooseVideo() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['video'],
      maxDuration: 60,
      success: async (res) => {
        const file = res.tempFiles[0];
        wx.showLoading({ title: '上传视频（可能较久）', mask: true });
        this.setData({ uploading: true });
        try {
          const up = await wx.cloud.uploadFile({ cloudPath: `videos/${Date.now()}.mp4`, filePath: file.tempFilePath });
          this.setData({ videoFileID: up.fileID, videoName: file.tempFilePath.split('/').pop(), form: Object.assign({}, this.data.form, { durationMin: this.data.form.durationMin || Math.round((file.duration || 0) / 60) }) });
        } catch (e) {
          wx.showToast({ title: '视频上传失败', icon: 'none' });
        } finally {
          wx.hideLoading();
          this.setData({ uploading: false });
        }
      },
    });
  },

  async submitCourse() {
    const { form, coverFileID, videoFileID, subjectIndex } = this.data;
    if (!form.title.trim()) return wx.showToast({ title: '请填写课程标题', icon: 'none' });
    if (!videoFileID) return wx.showToast({ title: '请先上传视频', icon: 'none' });
    if (!coverFileID) return wx.showToast({ title: '请先上传封面', icon: 'none' });

    try {
      const created = await api.createContent({
        title: form.title.trim(),
        summary: form.summary.trim(),
        subjectTags: [SUBJECTS[subjectIndex]],
        coverFileID,
        videoFileID,
        durationSec: Math.round((Number(form.durationMin) || 0) * 60),
      });
      const id = created && (created._id || created.id);
      if (id) await api.submitContent(id);
      wx.showToast({ title: '已提交审核', icon: 'success' });
      this.setData({ form: { title: '', summary: '', durationMin: '' }, coverFileID: '', videoFileID: '', videoName: '' });
      this.load();
    } catch (e) {
      /* toast 统一处理 */
    }
  },

  async submitAgain(e) {
    const id = e.currentTarget.dataset.id;
    try {
      await api.submitContent(id);
      wx.showToast({ title: '已提交审核', icon: 'success' });
      this.load();
    } catch (err) {
      /* ignore */
    }
  },

  createLive() {
    wx.showModal({
      title: '发起直播',
      editable: true,
      placeholderText: '直播标题，如：四年级英语绘本共读',
      success: async (r) => {
        if (!r.confirm || !r.content) return;
        try {
          const live = await api.createLive({ title: r.content.slice(0, 60) });
          const id = live && (live._id || live.id);
          if (!id) return;
          const started = await api.startLive(id);
          wx.navigateTo({ url: `/pages/live/room?id=${id}` });
          if (started && started.roomId) wx.showToast({ title: '已开播', icon: 'success' });
          this.load();
        } catch (e) {
          /* ignore */
        }
      },
    });
  },

  enterRoom(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/live/room?id=${id}` });
  },
});
