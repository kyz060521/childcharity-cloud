# 助学童行 · 农村留守儿童公益教育平台

[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-brightgreen.svg)](.github/workflows/ci.yml)
[![Tests](https://img.shields.io/badge/tests-50%20passed-brightgreen.svg)](.github/workflows/ci.yml)

面向农村留守儿童的公益教育平台：志愿者上传与直播授课，儿童在线学习与互动，学院/平台两级管理端做内容治理与数据看板。

> **一句话**：一套能真的开课的乡村公益教学系统——志愿者建课、审核、开播，孩子在微信小程序里上课并留痕，两级管理端做内容治理与看板。
>
> | 想确认什么 | 从哪看 |
> |---|---|
> | 代码是不是能跑 | `node --test "tests/*.test.js"` → 云函数与契约 46 项；`server-live` 内 4 项信令单测，全绿 |
> | 架构是不是拼出来的 | 网关统一鉴权 → 五域服务 → 独立媒体面，见下方「整体结构」与 [docs/01](docs/01-架构设计.md) |
> | 权限是不是真做了 | 权限矩阵逐接口列明，见 [docs/04-权限矩阵.md](docs/04-权限矩阵.md) |
> | 上线要动什么 | 三件事写在文末「上线前必须处理的三件事」，含密钥一致性约束 |

技术上以微信云开发为底座（`wx.cloud` 云函数 / 云数据库 / 云存储），在其上补 API 网关、五域微服务、JWT 分布式认证、RBAC、审计、限流、幂等、资源状态机，以及独立的 WebRTC SFU 媒体服务；客户端同时提供微信小程序（22 个页面，覆盖学习端、志愿者工作台、管理端三类角色）与 Flutter 多端。

## 功能

- **学习端**：课程广场（学科筛选 + 分页）、课程详情与播放、评论/收藏/举报、学习时长上报、直播列表与直播间（CDN 播放或 WebRTC 订阅）、个人学习概览。
- **志愿者工作台**：课程云存储直传、建资源并提交审核、开播与互动消息、教学反馈（播放量、观看峰值、反馈关键词）。
- **管理端**：资源审核与批量通过/驳回、评论审核队列（举报累计自动下架）、直播排期与回放审核、四类看板、CSV 报表导出、建校与账号开通（一次性初始口令）。
- **跨端**：小程序与 Flutter 共用同一个 `api-gateway`、同一套 JWT 与权限点，不重复实现业务。

## 整体结构

| 层 | 实现 |
|---|---|
| 接入层 | 云函数 `api-gateway`：统一入口，鉴权 → 限流 → 幂等 → 审计 → 内部签名转发 |
| 业务层 | `svc-user` / `svc-content` / `svc-live` / `svc-analytics` / `svc-admin` 五个域微服务 |
| 媒体层 | `server-live`：WebSocket 信令 + 房间管理 + SDP/ICE + SFU 适配 + 录制回调（Docker/K8s） |
| 数据层 | 17 个云数据库集合 + 云存储 + CDN，状态机与安全规则见文档 |
| 客户端 | `miniprogram/`（`request` 重试/幂等/错误收敛、`api` 动作清单、`live` 直播双路径）、`flutter-app/` |

## 快速开始

```powershell
node scripts/sync-shared.js          # 把共享内核同步进每个云函数目录
node scripts/lint.js                 # 语法自检
node --test "tests/*.test.js"        # 云函数 / 共享内核 / 前端契约测试

cd server-live
npm install --omit=optional
$env:PORT=18080; npm start           # 打开 http://127.0.0.1:18080/healthz
node --test "test/*.test.js"         # SFU 信令单测
```

当前测试结果：**云函数与契约 46 项 + SFU 4 项全部通过**。

## 目录

```
shared/                 共享内核（常量/错误/响应/JWT/口令哈希/RBAC/校验/分页/限流/审计/内部签名/云存储封装）
cloudfunctions/
  api-gateway/          网关：身份解析、路由表、限流、幂等、内部转发
  svc-user/             账号、学校、儿童建档与批量导入、志愿者审核
  svc-content/          课程资源全生命周期、评论、收藏、学习上报
  svc-live/             直播排期/开播/加入/互动/录制回调/回放审核
  svc-analytics/        埋点与四类看板
  svc-admin/            审计、日统计、配置、建校、账号列表
  init-db/              幂等建集合 + 平台管理员 + 示例数据
  timer-aggregate/      每日聚合与过期数据清理（cron 0 5 1 * * * *）
server-live/            WebRTC 信令与 SFU（纯 node + ws）
  src/                  index/config/token/rooms/signaling/http/logger/media
  k8s/                  Deployment/Service/HPA/Ingress
  Dockerfile            docker-compose.yml（含 coturn）
miniprogram-app/        可运行的小程序（页面结构沿原项目，数据改走网关）
  utils/                request、api（接口清单+响应适配）、live（直播双路径）
  pages/                22 个页面：学习端 + 志愿者工作台 + 管理端
miniprogram-legacy/     2025 版小程序原型归档（12 页、直连云开发，含包体与首屏优化），仅作对照，见其 README
flutter-app/            多端客户端（JWT 登录、课程/直播/我的；已验证 analyze/test/build web/build apk）
docs/                  01 架构 / 02 数据库 / 03 接口 / 04 权限 / 05 部署 / 06 设计与实现 / 07 页面与接口
tests/                 云函数与共享内核单测 + 前端契约测试（Node 内置 test runner，零外部依赖）
scripts/                共享内核同步、语法自检、云函数部署
```

## 演示素材

示例课程视频（约 28MB）**不进版本库**，以 Release 附件形式提供：

- 下载：[lesson1.mp4](https://github.com/kyz060521/childcharity-cloud/releases/download/v1.0.0/lesson1.mp4)
- 使用前放回 `miniprogram-app/asset/video/lesson1.mp4`（该目录 `*.mp4` 已被 `.gitignore` 排除）
- 封面图 `asset/imgs/lesson1.png` 随仓库提供，缺视频不影响页面渲染

## 构建安装包

```powershell
cd flutter-app
flutter build apk --release --dart-define=API_BASE=https://<你的环境id>.ap-shanghai.app.tcloudbase.com
```

**不要把嵌有真实环境地址的安装包发到 Release**：默认值已占位为 `YOUR_CLOUD_ENV_ID`，用它编出来的包只能看界面、连不上后端；公开分发请务必带上面的 `--dart-define`。

## 文档索引

- 四层架构与代码映射：[docs/01-架构设计.md](docs/01-架构设计.md)
- 集合、字段、索引、安全规则：[docs/02-数据库设计.md](docs/02-数据库设计.md)
- 接口清单与错误码：[docs/03-接口文档.md](docs/03-接口文档.md)
- 权限矩阵：[docs/04-权限矩阵.md](docs/04-权限矩阵.md)
- 部署、监控、备份、成本：[docs/05-部署与运维.md](docs/05-部署与运维.md)
- 设计与实现映射：[docs/06-设计与实现对应.md](docs/06-设计与实现对应.md)

## 上线前必须处理的三件事

1. **云开发环境**：仓库里统一用占位符 `YOUR_CLOUD_ENV_ID`——**先在云开发控制台建环境，再填回这个值**（`miniprogram-app/app.js` 的 `globalData.env`、`project.config.json` 的 `appid`（现为 `touristappid`）、`flutter-app/lib/core/config.dart` 的 `API_BASE`，详见 [docs/05](docs/05-部署与运维.md) 第 1 节）。
2. **集合索引与安全规则**：云函数 SDK 建不了，需在控制台按 `docs/02` 配置，否则儿童端可直接读集合绕过权限。
3. **密钥**：`JWT_SECRET` / `INTERNAL_SECRET` / `SFU_SECRET` 必须是强随机值，且云函数与 `server-live` 两侧一致；生产缺失时 `server-live` 会拒绝启动。

## 数据与隐私

仓库内**不含任何真实儿童信息**：`init-db` 写入的学校、课程、志愿者均为虚构示例数据，可整条删除。真实部署请自行完成《个人信息保护法》《未成年人保护法》相关合规，并坚持最小必要采集。

## 开源与许可

- 许可：**Apache License 2.0**（含专利授权，允许商用、修改、再分发），见 [LICENSE](LICENSE)。
- 参与开发：先读 [CONTRIBUTING.md](CONTRIBUTING.md)，提交前跑通文中列出的四条验证命令。
- 安全：未成年人相关数据的安全问题请按 [SECURITY.md](SECURITY.md) 私下报告，不要公开提 Issue。
- 公开仓库里不要提交真实 `appid`、云环境 id、`.env`、keystore；示例值统一放 `.env.example`。
