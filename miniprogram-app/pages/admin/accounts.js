// pages/admin/accounts.js
// 平台管理：统一生成管理员账号（用户管理模块），新建合作学校，查看账号列表。
const api = require('../../utils/api');

const ROLES = [
  { key: 'school_admin', label: '学院管理员' },
  { key: 'volunteer', label: '志愿者' },
  { key: 'platform_admin', label: '平台管理员' },
];

Page({
  data: {
    roles: ROLES,
    roleIndex: 0,
    schools: [],
    schoolIndex: 0,
    form: { nickname: '', phone: '' },
    users: [],
    schoolForm: { code: '', name: '', region: '' },
    showSchoolForm: false,
    loading: true,
    submitting: false,
  },

  onLoad() {
    this.load();
  },

  async load() {
    this.setData({ loading: true });
    try {
      const [schools, users] = await Promise.all([
        api.schoolList().catch(() => []),
        api.userList({ page: 1, pageSize: 30 }).catch(() => ({ list: [] })),
      ]);
      this.setData({ schools: schools || [], users: users.list || [], loading: false });
    } catch (e) {
      this.setData({ loading: false });
    }
  },

  onInput(e) {
    this.setData({ [`form.${e.currentTarget.dataset.field}`]: e.detail.value });
  },

  onSchoolFormInput(e) {
    this.setData({ [`schoolForm.${e.currentTarget.dataset.field}`]: e.detail.value });
  },

  onRoleChange(e) {
    this.setData({ roleIndex: Number(e.detail.value) });
  },

  onSchoolChange(e) {
    this.setData({ schoolIndex: Number(e.detail.value) });
  },

  async createAccount() {
    const { form, roles, roleIndex, schools, schoolIndex } = this.data;
    if (!form.nickname.trim()) return wx.showToast({ title: '请填写账号昵称', icon: 'none' });
    const role = roles[roleIndex].key;
    const schoolId = schools[schoolIndex] && (schools[schoolIndex]._id || schools[schoolIndex].id);
    if (role === 'school_admin' && !schoolId) return wx.showToast({ title: '学院管理员必须绑定学校', icon: 'none' });
    if (form.phone && !/^1[3-9]\d{9}$/.test(form.phone)) return wx.showToast({ title: '手机号格式不对', icon: 'none' });

    this.setData({ submitting: true });
    try {
      await api.createAccount({
        role,
        nickname: form.nickname.trim(),
        phone: form.phone || undefined,
        schoolId: schoolId || undefined,
      });
      wx.showToast({ title: '账号已创建', icon: 'success' });
      this.setData({ form: { nickname: '', phone: '' }, submitting: false });
      this.load();
    } catch (e) {
      this.setData({ submitting: false });
    }
  },

  toggleSchoolForm() {
    this.setData({ showSchoolForm: !this.data.showSchoolForm });
  },

  async createSchool() {
    const { code, name, region } = this.data.schoolForm;
    if (!code.trim() || !name.trim()) return wx.showToast({ title: '学校编码与名称必填', icon: 'none' });
    try {
      await api.createSchool({ code: code.trim(), name: name.trim(), region: region.trim() });
      wx.showToast({ title: '已创建学校', icon: 'success' });
      this.setData({ schoolForm: { code: '', name: '', region: '' }, showSchoolForm: false });
      this.load();
    } catch (e) {
      /* ignore */
    }
  },

  goDashboard() {
    wx.navigateTo({ url: '/pages/admin/dashboard' });
  },
});
