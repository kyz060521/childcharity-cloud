// pages/change/change.js
// 改资料：头像仍走 wx.cloud.uploadFile 直传云存储（保留原体验），资料用 user.profile.update 落库。
const api = require('../../utils/api');

Page({
  data: {
    name: '',
    avatarUrl: '/image/no_login.png',
    userId: '',
    submitting: false,
  },

  onLoad() {
    api
      .me()
      .then((user) => {
        this.setData({
          userId: (user && user.userId) || '',
          name: ((user && user.nickname) || '').slice(0, 32),
          avatarUrl: (user && user.avatarUrl) || '/image/no_login.png',
        });
      })
      .catch(() => {});
  },

  getName(e) {
    this.setData({ name: e.detail.value });
  },

  chooseImage() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        this.setData({ avatarUrl: res.tempFiles[0].tempFilePath });
      },
    });
  },

  submit() {
    const name = (this.data.name || '').trim();
    if (!name) return wx.showToast({ title: '请输入昵称', icon: 'none' });
    if (this.data.submitting) return;

    const patch = { nickname: name };
    const avatar = this.data.avatarUrl;
    const needUpload = avatar && !avatar.startsWith('cloud://') && !avatar.startsWith('/');

    this.setData({ submitting: true });
    wx.showLoading({ title: '保存中', mask: true });

    const finish = (extra) => {
      Object.assign(patch, extra || {});
      api
        .updateProfile(patch)
        .then((res) => {
          wx.hideLoading();
          const u = wx.getStorageSync('user2') || {};
          wx.setStorageSync('user2', Object.assign(u, { name, nickName: name, avatarUrl: patch.avatarUrl || avatar }));
          wx.showToast({ title: '修改成功', icon: 'success' });
          this.setData({ submitting: false, avatarUrl: patch.avatarUrl || avatar });
          if (res && res.user) getApp().globalData.user = res.user;
        })
        .catch(() => {
          wx.hideLoading();
          this.setData({ submitting: false });
        });
    };

    if (!needUpload) return finish();

    const suffix = (/\.[^./]+$/.exec(avatar) || ['.jpg'])[0];
    wx.cloud
      .uploadFile({ cloudPath: `avatars/${this.data.userId || Date.now()}${suffix}`, filePath: avatar })
      .then((res) => finish({ avatarUrl: res.fileID }))
      .catch(() => {
        wx.hideLoading();
        this.setData({ submitting: false });
        wx.showToast({ title: '头像上传失败', icon: 'none' });
      });
  },
});
