# miniprogram-legacy —— 2025 版小程序原型（归档）

这里是 2025 年初的**微信小程序原型**，也是大创项目结项时交付的那一版（12 个页面，纯前端直连云开发数据库与云存储，无 API 网关）。它和仓库根目录的 `miniprogram-app/` 不是同一个代码谱系：

| | 本目录（legacy） | `miniprogram-app/`（主版本） |
|---|---|---|
| 页面数 | 12 | 22（含 live / volunteer / mycontent / admin 三页） |
| 数据访问 | 直接 `wx.cloud` 读写 | 经云函数 `api-gateway` + 五个域微服务 |
| 鉴权 | 前端登录页 + 云数据库集合校验 | 网关 JWT + RBAC + 权限点 |
| 直播 | 无 | 列表 / 直播间 / WebRTC 订阅 |

保留它只为对照历史实现，**新功能请改 `miniprogram-app/`**。

---

## 打开方式

1. 微信开发者工具 → 导入项目 → 选择本目录
2. AppID 用测试号（仓库里的 `appid` 已占位为 `touristappid`）
3. 在云开发控制台新建环境，把环境 id 填进 `app.js` 的 `env: 'YOUR_CLOUD_ENV_ID'`
4. 自行建好原型用到的集合（原集合结构未随仓库提供）

> 本目录已脱敏：真实 appid、云开发环境 id、私有项目配置 `project.private.config.json`、第三方示例视频直链均已移除或替换为占位值。

---

## 相对原型的优化（2025-12 补做）

### 包体：29.8MB → 1.15MB

`asset/video/lesson1.mp4`（28.5MB）是零引用的死资源（全项目 `grep lesson1.mp4` 零命中），却把包体顶过了小程序 20MB 上限，原版本上传必然失败，已移除。若课程页要用视频，正确做法是传云存储后取临时链接：

```js
wx.cloud.getTempFileURL({ fileList: ['cloud://xxx/lesson1.mp4'] })
  .then(res => this.setData({ videoUrl: res.fileList[0].tempFileURL }))
```

### 图片：141.2KB → 17.9KB（降 87%）

`asset/imgs/lesson1~7.png` 全部转 WebP，`FirstPage.js` 的 7 处引用同步改为 `.webp`，`.png` 引用零残留。

| 文件 | 原 PNG | WebP |
|---|---|---|
| lesson1 | 22.8 KB | 2.2 KB |
| lesson2 | 23.9 KB | 2.1 KB |
| lesson3 | 23.1 KB | 2.8 KB |
| lesson4 | 21.1 KB | 2.4 KB |
| lesson5 | 14.7 KB | 2.6 KB |
| lesson6 | 12.0 KB | 2.3 KB |
| lesson7 | 23.5 KB | 3.5 KB |
| **合计** | **141.2 KB** | **17.9 KB** |

兼容性：iOS 14 以下对 WebP 支持不完整。若投放机型不可控，可换回 JPEG（约 26.7KB，收益仍有 81%）。

### 首屏懒加载

"视频推荐"区（4 张缩略图）改为进入视口前 100px 才渲染：`FirstPage.wxml` 该区域加 `wx:if="{{showRecommend}}"`，`FirstPage.js` 在 `onReady` 用 `wx.createIntersectionObserver` 观察 `.new-course2`，触发后 `setData`。带兜底：2 秒未触发就直接渲染，避免观察器失效导致整块不出现。效果是首屏只加载前 3 张缩略图（约 7KB）。

### 性能打点

- `app.js`：`globalData.t0` 记录启动时刻，`wx.getPerformance().createObserver` 监听 `render / route / script` 并打印各阶段耗时
- `FirstPage.js`：`onReady` 打印首屏渲染耗时；3 张缩略图 `bindload` 计数，全部加载完打印总耗时；懒加载区触发时打印触发原因与时间

### 顺手修的两个 bug

1. `FirstPage.js` 里 `data` 被声明了两次（第 6 行与第 18 行），JS 对象字面量重复键以后者为准，第一个 `data` 里的 `cataList`（目录条）和 `activeCataIndex` 实际丢失，首页那条目录栏渲染为空。已合并 —— 界面会多出一条目录栏，这是原本就该有的。
2. `FirstPage.wxml` 里 `bindtap="nav"`，但 JS 里没有 `nav` 方法，点"百科知识/学前教育/英语启蒙/哄睡故事"会报错。已按 `data-path` 补上跳转。

> 注：这两个 bug 只存在于原型线，主版本 `miniprogram-app/` 的 `FirstPage.js` 本来就只有一个 `data` 且有 `nav()`。

### 未做的事

- 未在微信开发者工具里真机跑过（只用 `node --check` 校验语法、确认 `.png` 与 `.mp4` 引用零残留）
- 未改动 `index` / `me` / `login` 等其他页面，只动了首屏链路和 `app.js`
