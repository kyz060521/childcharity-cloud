// pages/login/login.js
// 小程序端身份由云函数按 openid 自动识别（保留原项目免登录体验），此页负责确认身份与补绑手机号。
const api = require('../../utils/api');

Page({
  data: {
    loading: false,
    user: null,
  },

  onLoad() {
    this.refresh();
  },

  refresh() {
    this.setData({ loading: true });
    return api
      .me()
      .then((user) => {
        this.setData({ user, loading: false });
        if (user && user.userId) {
          wx.setStorageSync('user2', {
            name: user.nickname || '',
            nickName: user.nickname || '',
            avatarUrl: user.avatarUrl || '/image/no_login.png',
            phone: user.phone || '',
            roles: user.roles || [],
            userId: user.userId,
          });
        }
      })
      .catch(() => this.setData({ loading: false }));
  },

  /** 提交：若填了手机号就补绑，然后进入个人中心 */
  create_login(e) {
    const form = e.detail.value || {};
    const phone = (form.phone || '').trim();
    if (phone && !/^1[3-9]\d{9}$/.test(phone)) {
      return wx.showToast({ icon: 'none', title: '请输入正确的手机号' });
    }
    const done = () => {
      wx.showToast({ title: '登录成功', icon: 'success' });
      setTimeout(() => wx.redirectTo({ url: '/pages/me2/me2' }), 800);
    };
    if (phone) {
      api.bindPhone(phone).then(done).catch(() => {});
    } else {
      this.refresh().then(done);
    }
  },

  zhuce() {
    wx.navigateTo({ url: '/pages/register/register' });
  },
});
