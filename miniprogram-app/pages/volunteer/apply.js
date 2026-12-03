// pages/volunteer/apply.js
// 志愿者申请：提交资料 → 学院管理员审核 → 通过后自动获得 volunteer 角色（账号与角色）。
const api = require('../../utils/api');

const STATUS_TEXT = {
  none: '未提交申请',
  pending: '审核中，请等待学院管理员处理',
  approved: '已通过，可以上传课程与开播了',
  rejected: '未通过，请查看审核意见后重新提交',
  unknown: '已提交',
};

Page({
  data: {
    schools: [],
    schoolIndex: 0,
    status: 'none',
    statusText: STATUS_TEXT.none,
    reviewNote: '',
    form: { realName: '', college: '', studentNo: '', intro: '' },
    submitting: false,
  },

  onLoad() {
    api
      .schoolList()
      .then((list) => this.setData({ schools: list || [] }))
      .catch(() => {});
    this.loadStatus();
  },

  loadStatus() {
    return api
      .volunteerMe()
      .then((v) => {
        const status = (v && v.status) || 'none';
        this.setData({
          status,
          statusText: STATUS_TEXT[status] || STATUS_TEXT.unknown,
          reviewNote: (v && v.reviewNote) || '',
          form: {
            realName: (v && v.realName) || '',
            college: (v && v.college) || '',
            studentNo: (v && v.studentNo) || '',
            intro: (v && v.intro) || '',
          },
        });
      })
      .catch(() => {});
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`form.${field}`]: e.detail.value });
  },

  onSchoolChange(e) {
    this.setData({ schoolIndex: Number(e.detail.value) });
  },

  submit() {
    const { form, schools, schoolIndex, submitting } = this.data;
    if (submitting) return;
    if (!form.realName.trim()) return wx.showToast({ title: '请填写真实姓名', icon: 'none' });
    if (!form.college.trim()) return wx.showToast({ title: '请填写学院 / 学校', icon: 'none' });
    if (!form.studentNo.trim()) return wx.showToast({ title: '请填写学号', icon: 'none' });

    const schoolId = schools[schoolIndex] && (schools[schoolIndex]._id || schools[schoolIndex].id);
    this.setData({ submitting: true });
    api
      .volunteerApply({
        realName: form.realName.trim(),
        college: form.college.trim(),
        studentNo: form.studentNo.trim(),
        intro: form.intro.trim(),
        schoolId,
      })
      .then(() => {
        wx.showToast({ title: '已提交，等待审核', icon: 'success' });
        return this.loadStatus();
      })
      .then(() => this.setData({ submitting: false }))
      .catch(() => this.setData({ submitting: false }));
  },

  goContent() {
    wx.navigateTo({ url: '/pages/mycontent/mycontent' });
  },
});
