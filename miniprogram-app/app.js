// app.js
App({
  globalData: {
    // 云开发环境 id：先在云开发控制台创建环境，再把此处替换为你的环境 id
    // 形如 env-xxxxxxxxxxx，见 docs/05-部署与运维.md 第 1 节
    env: 'YOUR_CLOUD_ENV_ID',
    traceId: '',
    user: null,
  },

  onLaunch() {
    this.globalData.traceId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    if (!wx.cloud) {
      wx.showModal({
        title: '提示',
        content: '当前微信版本不支持云开发，请升级微信后再使用',
        showCancel: false,
      });
      return;
    }
    wx.cloud.init({ env: this.globalData.env, traceUser: true });
    // 身份由云函数按 openid 自动识别，无需前端登录态；这里只做静默预热，失败不打扰用户
    this.prefetchMe();
  },

  /** 预热当前用户，供个人中心/管理入口判断角色用 */
  prefetchMe() {
    const api = require('./utils/api');
    api
      .me()
      .then((user) => {
        this.globalData.user = user;
      })
      .catch(() => {});
  },
});
