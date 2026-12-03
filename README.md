# 助学童行 · 农村留守儿童公益教育平台

[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-brightgreen.svg)](.github/workflows/ci.yml)
[![Tests](https://img.shields.io/badge/tests-50%20passed-brightgreen.svg)](.github/workflows/ci.yml)

面向农村留守儿童的公益教育平台，覆盖学习端（课程、直播、互动）、志愿者工作台（资源上传、审核、授课）与平台管理端（内容治理、看板、账号管理）三侧。

技术栈沿用微信云开发（`wx.cloud` 云函数 / 云数据库 / 云存储，集合 `user`/`user2`，页面字段不变），在其上补齐企业级能力：API 网关、微服务拆分、JWT 分布式认证、RBAC、审计、限流、幂等、状态机、容器化媒体服务（WebRTC SFU）与完整测试。

## 整体结构

| 层 | 实现 |
|---|---|
| 接入层 | 云函数 `api-gateway`：一次调用统一入口，鉴权 → 限流 → 幂等 → 审计 → 内部签名转发 |
| 业务层 | `svc-user` / `svc-content` / `svc-live` / `svc-analytics` / `svc-admin` 五个域微服务 |
| 媒体层 | `server-live`：WebSocket 信令 + 房间管理 + SDP/ICE + SFU 适配 + 录制回调（Docker/K8s） |
| 数据层 | 17 个云数据库集合 + 云存储 + CDN，状态机与安全规则见文档 |
| 客户端 | `miniprogram/utils/`：`request`（重试/幂等/错误收敛）、`api`（动作清单）、`live`（直播适配） |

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
  init-db/              幂等建集合 + 平台管理员 + 默认配置
  timer-aggregate/      每日聚合与过期数据清理（cron 0 5 1 * * * *）
server-live/            WebRTC 信令与 SFU（express-less，纯 node + ws）
  src/                  index/config/token/rooms/signaling/http/logger/media
  k8s/                  Deployment/Service/HPA/Ingress
  Dockerfile            docker-compose.yml（含 coturn）
miniprogram-app/        可运行的小程序（原项目副本，页面结构不变，数据改走网关）
  utils/                request（重试/幂等/错误收敛）、api（接口清单+响应适配）、live（直播双路径）
  pages/                22 个页面：学习端 + 志愿者工作台 + 管理端（含评论审核、批量处理、报表导出）
flutter-app/            多端客户端（JWT 登录、课程/直播/我的；本机 Flutter 3.50.1 已验证 analyze/test/build web/build apk）
docs/                  01 架构 / 02 数据库 / 03 接口 / 04 权限 / 05 部署 / 06 设计与实现 / 07 页面与接口
tests/                 云函数与共享内核单测 + 前端契约测试（Node 内置 test runner，零外部依赖）
scripts/                共享内核同步、语法自检、云函数部署
```

## 演示素材

示例课程视频（约 28MB）**不进版本库**，以 Release 附件形式提供：

- 下载：[lesson1.mp4](https://github.com/<your-account>/childcharity-cloud/releases/download/v1.0.0/lesson1.mp4)
- 使用前放回 `miniprogram-app/asset/video/lesson1.mp4`（该目录下的 `*.mp4` 已被 `.gitignore` 排除）
- 封面图 `asset/imgs/lesson1.png` 体积很小，仍随仓库提供，页面默认缩略图指向它，缺视频不影响页面渲染

## 文档索引

- 四层架构与代码映射：[docs/01-架构设计.md](docs/01-架构设计.md)
- 集合、字段、索引、安全规则：[docs/02-数据库设计.md](docs/02-数据库设计.md)
- 接口清单与错误码：[docs/03-接口文档.md](docs/03-接口文档.md)
- 权限矩阵：[docs/04-权限矩阵.md](docs/04-权限矩阵.md)
- 部署、监控、备份、成本：[docs/05-部署与运维.md](docs/05-部署与运维.md)
- 设计与实现映射：[docs/06-设计与实现对应.md](docs/06-设计与实现对应.md)

## 上线前必须处理的三件事

1. **云开发环境**：仓库里统一用占位符 `YOUR_CLOUD_ENV_ID`——**先在云开发控制台建环境，再填回这个值**（`miniprogram-app/app.js` 的 `globalData.env`、`project.config.json` 的 `appid`、`flutter-app/lib/core/config.dart` 的 `API_BASE`，详见 [docs/05](docs/05-部署与运维.md) 第 1 节）。
2. **集合索引与安全规则**：云函数 SDK 建不了，需在控制台按 `docs/02` 配置，否则儿童端可直接读集合绕过权限。
3. **密钥**：`JWT_SECRET` / `INTERNAL_SECRET` / `SFU_SECRET` 必须是强随机值，且云函数与 `server-live` 两侧一致；生产缺失时 `server-live` 会拒绝启动。

## 开源与许可

- 许可：**Apache License 2.0**（含专利授权，允许商用、修改、再分发），见 [LICENSE](LICENSE)。
- 参与开发：先读 [CONTRIBUTING.md](CONTRIBUTING.md)，提交前跑通文中列出的四条验证命令。
- 安全：未成年人相关数据的安全问题请按 [SECURITY.md](SECURITY.md) 私下报告，不要公开提 Issue。
- 公开仓库里不要提交真实 `appid`、云环境 id、`.env`、keystore；示例值统一放 `.env.example`。

## 说明

`archived/fastapi-scaffold/` 是早期探索的 Python 方案，与最终技术栈不符，仅作留档，不参与构建与部署。
