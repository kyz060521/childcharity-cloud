# server-live · WebRTC 信令与 SFU 微服务

媒体面服务：WebRTC 信令、房间管理、SFU 转发、录制回调。与云函数网关共用同一套 JWT 与权限。

## 职责边界

| 层 | 组件 | 负责 |
|---|---|---|
| 控制面 | 云函数 `svc-live` | 开播/结束、房间令牌、回放审核、文字互动 |
| 媒体面 | 本服务 | WebSocket 信令、房间与在线人数、SDP/ICE 协商、录制回调 |
| 媒体转发 | media adapter | `relay`（默认，端到端）/ `mediasoup`（真 SFU，一对多转发） |

## 接口

- `GET /healthz` — 健康检查，给 K8s 探针
- `GET /metrics` — Prometheus 指标（rooms / peers / viewers / heap / uptime）
- `POST /internal/recording` — 录制完成回调，HMAC 签名后转投 `api-gateway` HTTP 触发器
- `WS /?token=<sfuToken>` — 信令连接，token 由云函数 `live.join` / `live.start` 下发

### 信令消息

| 方向 | type | 说明 |
|---|---|---|
| C→S | `publish` | 主播推流，携带 SDP，服务端返回 answer |
| C→S | `subscribe` | 观众订阅主播 |
| C→S | `answer` / `candidate` | ICE 协商 |
| C→S | `control` | 主播切换摄像头 / 屏幕共享 |
| C→S | `leave` | 离开房间 |
| S→C | `joined` / `anchor_online` / `anchor_offline` / `peer_left` / `error` / `ping` | 房间事件 |

## 本地运行

```bash
cd server-live
cp .env.example .env          # 改 SFU_SECRET / INTERNAL_SECRET
npm install --omit=optional   # 只装 ws
npm start                     # http://127.0.0.1:8080/healthz
```

Docker（含 coturn TURN 中继）：

```bash
docker compose up -d
```

## 生产部署（K8s）

```bash
kubectl apply -f k8s/sfu.yaml
```

要点：
- `replicas: 3` + `podAntiAffinity`，同一房间不会落到同节点，单节点故障不中断直播；
- HPA 3→20，按 CPU 60% / 内存 70% 扩容；
- UDP `40000-40100` 需在安全组/负载均衡放通，否则只能走 TURN；
- 真 SFU 请用 `Dockerfile.sfu`（带 mediasoup 编译环境）并设 `MEDIA_MODE=mediasoup`。

## 模块职责

- ICE / STUN / TURN：`src/media/index.js` 的 `buildIceServers()` + `docker-compose.yml` 的 coturn
- SFU 转发：`media/mediasoupAdapter`
- 弱网 FEC / 码率自适应：`rtcConfig.degrade` 随 `live.join` 下发到客户端
- 录制与回放审核：`http.js` 的 `/internal/recording` → `live.recording.callback` → `live.replay.review`
