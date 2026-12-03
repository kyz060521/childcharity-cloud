// pages/me2/me2.js
// 个人中心：身份与角色来自 api.me()，按角色显示志愿者 / 内容管理 / 管理端入口。
const api = require('../../utils/api');

const ROLE_LABEL = {
  child: '学生',
  volunteer: '志愿者',
  school_admin: '学院管理员',
  platform_admin: '平台管理员',
};

Page({
  data: {
    userInfo: null,
    roles: [],
    roleLabel: '',
    isVolunteer: false,
    isSchoolAdmin: false,
    isPlatformAdmin: false,
    volunteerStatus: '',
    loading: true,
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    return api
      .me()
      .then((user) => {
        const roles = (user && user.roles) || [];
        this.setData({
          userInfo: {
            name: user.nickname || '同学',
            nickName: user.nickname || '',
            avatarUrl: user.avatarUrl || '/image/no_login.png',
            phone: user.phone || '',
          },
          roles,
          roleLabel: ROLE_LABEL[roles[0]] || '待完善资料',
          isVolunteer: roles.includes('volunteer'),
          isSchoolAdmin: roles.includes('school_admin') || roles.includes('platform_admin'),
          isPlatformAdmin: roles.includes('platform_admin'),
          loading: false,
        });
        wx.setStorageSync('user2', Object.assign({}, this.data.userInfo, { roles }));
        if (roles.includes('volunteer')) {
          api
            .volunteerMe()
            .then((v) => this.setData({ volunteerStatus: (v && v.status) || '' }))
            .catch(() => {});
        }
      })
      .catch(() => this.setData({ loading: false }));
  },

  login() {
    wx.navigateTo({ url: '/pages/login/login' });
  },

  tuichu() {
    this.setData({ userInfo: null, roles: [] });
    wx.removeStorageSync('user2');
    wx.showToast({ title: '已退出（微信身份仍保留）', icon: 'none' });
    this.refresh();
  },

  goChange() {
    wx.navigateTo({ url: '/pages/change/change' });
  },

  goVolunteer() {
    wx.navigateTo({ url: '/pages/volunteer/apply' });
  },

  goMyContent() {
    wx.navigateTo({ url: '/pages/mycontent/mycontent' });
  },

  goReview() {
    wx.navigateTo({ url: '/pages/admin/review' });
  },

  goDashboard() {
    wx.navigateTo({ url: '/pages/admin/dashboard' });
  },

  goAccounts() {
    wx.navigateTo({ url: '/pages/admin/accounts' });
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
