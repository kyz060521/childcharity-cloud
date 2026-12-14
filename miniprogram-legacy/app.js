// app.js
App({
  globalData: {
    t0: Date.now()
  },

  onLaunch() {
    this.globalData.t0 = Date.now()

    // 云开发初始化：先在云开发控制台创建环境，再把这里换成你自己的环境 id（形如 env-xxxxxxxxxxx）
    wx.cloud.init({
      env: 'YOUR_CLOUD_ENV_ID'
    })

    // 首屏各阶段耗时打点（开发者工具控制台可见）
    try {
      const perf = wx.getPerformance()
      const observer = perf.createObserver((list) => {
        const out = {}
        list.getEntries().forEach((e) => {
          out[e.name] = Math.round(e.startTime + (e.duration || 0)) + 'ms'
        })
        console.log('[perf] 渲染阶段', out)
      })
      observer.observe({ entryTypes: ['render', 'route', 'script'] })
    } catch (err) {
      console.warn('[perf] PerformanceObserver 不可用', err)
    }
  }
})
