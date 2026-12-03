// pages/register/register.js
// 原实现把手机号当 _id 直接写库、明文存密码；现在改为「微信已识别身份 → 绑定手机号 + 完善资料」。
const api = require('../../utils/api');

Page({
  data: {
    bound: false,
    submitting: false,
  },

  onLoad() {
    api.me()
      .then((user) => {
        this.setData({ bound: !!(user && user.phone) });
      })
      .catch(() => {});
  },

  reg(e) {
    const form = e.detail.value || {};
    const phone = (form.phone || '').trim();
    const name = (form.name || '').trim();

    if (!/^1[3-9]\d{9}$/.test(phone)) {
      return wx.showToast({ icon: 'none', title: '请输入正确的手机号' });
    }
    if (!name) {
      return wx.showToast({ icon: 'none', title: '请填写姓名' });
    }
    if (this.data.submitting) return;

    this.setData({ submitting: true });
    wx.showLoading({ title: '提交中', mask: true });

    api.bindPhone(phone)
      .then(() => api.updateProfile({ nickname: name }))
      .then((res) => {
        wx.hideLoading();
        const cached = Object.assign({ nickname: name }, (res && res.user) || {});
        wx.setStorageSync('user2', {
          name: name,
          nickName: name,
          avatarUrl: cached.avatarUrl || '/image/no_login.png',
          phone: phone,
          userId: cached.userId,
        });
        wx.showToast({ title: '绑定成功', icon: 'success', duration: 1500 });
        setTimeout(() => wx.navigateTo({ url: '/pages/me2/me2' }), 900);
      })
      .catch(() => {
        wx.hideLoading();
        this.setData({ submitting: false });
      });
  },
});
