// pages/me/me.js
// 首次完善资料（头像 + 昵称）：上传云存储后经网关写 user / user2，两表字段与原项目一致。
const api = require('../../utils/api');

Page({
  data: {
    userInfo: null,
    userInfo_tank: false,
    avatarUrl: '',
    nickName: '',
  },

  onLoad() {
    api
      .me()
      .then((user) => {
        const hasProfile = user && (user.nickname || user.avatarUrl);
        this.setData({
          userInfo: hasProfile
            ? { name: user.nickname, nickName: user.nickname, avatarUrl: user.avatarUrl || '/image/no_login.png' }
            : null,
          userInfo_tank: !hasProfile,
        });
      })
      .catch(() => {});
  },

  tuichu() {
    this.setData({ userInfo: null });
    wx.removeStorageSync('user2');
  },

  closeTank() {
    this.setData({ userInfo_tank: !this.data.userInfo_tank });
  },

  onChooseAvatar(e) {
    this.setData({ avatarUrl: e.detail.avatarUrl });
  },

  getNickName(e) {
    this.setData({ nickName: e.detail.value });
  },

  submit() {
    const { avatarUrl, nickName } = this.data;
    if (!avatarUrl) return wx.showToast({ title: '请选择头像', icon: 'error' });
    const name = (nickName || '').trim();
    if (!name) return wx.showToast({ title: '请输入昵称', icon: 'error' });

    wx.showLoading({ title: '正在保存', mask: true });
    const suffix = (/\.[^./]+$/.exec(avatarUrl) || ['.jpg'])[0];

    wx.cloud
      .uploadFile({ cloudPath: `userimg/${Date.now()}${suffix}`, filePath: avatarUrl })
      .then((res) => api.updateProfile({ nickname: name, avatarUrl: res.fileID }))
      .then((res) => {
        wx.hideLoading();
        const user = { name, nickName: name, avatarUrl: (res && res.user && res.user.avatarUrl) || this.data.avatarUrl };
        wx.setStorageSync('user2', user);
        this.setData({ userInfo: user, userInfo_tank: false });
        wx.showToast({ title: '保存成功', icon: 'success' });
      })
      .catch(() => {
        wx.hideLoading();
        wx.showToast({ title: '保存失败', icon: 'error' });
      });
  },
});
