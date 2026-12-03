# Flutter 多端（JWT 接入）

多端客户端的另一端：与微信小程序共用同一个 `api-gateway` 和同一套权限，不重新实现业务。

## 运行

```bash
cd flutter-app
flutter pub get
flutter run \
  --dart-define=API_BASE=https://<你的云开发环境>.ap-shanghai.app.tcloudbase.com \
  --dart-define=GATEWAY_PATH=/api-gateway
```

前置条件：在云开发控制台开启 **HTTP 访问服务**，把 `api-gateway` 云函数映射到 `/api-gateway` 路径（云函数本身已支持 `event.action / payload / token`）。

## 登录方式

Flutter/H5 没有 `openid`，走「手机号 + 口令 → JWT」：

1. 平台管理员在管理端建号（`admin.account.create`），返回 8 位一次性 `initialPassword`，转交本人；
2. App 内 `auth.login` 换 7 天 JWT，持久化到 `shared_preferences`；
3. 首次登录后用「我的 → 修改密码」自助改密（`user.password.set`，必须校验旧口令）。

登录失败不区分"手机号不存在 / 密码错误"，避免手机号被枚举；网关对 `auth.login` 按 IP 限流（5 分钟 10 次）。

## 已接通的页面

| 页面 | 文件 | 接口 |
|---|---|---|
| 登录 | `lib/pages/login_page.dart` | `auth.login` |
| 课程广场（学科筛选 + 分页） | `lib/pages/home_page.dart` | `content.list` |
| 课程详情（播放 / 评论 / 举报 / 收藏） | `lib/pages/course_detail_page.dart` | `content.detail`、`content.asset.url`、`comment.*`、`favorite.toggle`、`learning.report` |
| 直播列表 | `lib/pages/live_list_page.dart` | `live.list` |
| 直播间（CDN 或 WebRTC） | `lib/pages/live_room_page.dart` | `live.join`、`live.message.*`、`live.leave` |
| 我的（角色 / 权限 / 改密 / 退出） | `lib/pages/me_page.dart` | `user.me`、`user.password.set` |

## 直播说明

`live.join` 返回 `playUrl` 时用 `video_player` 播放（小程序与网页直播的 CDN 流）；没有 `playUrl` 时走 `server-live` 的 SFU 信令：

```
ws://<sfu-host>/?token=<subscribeToken>
→ joined        → 发送 {"type":"subscribe"}
→ subscribed    → setRemoteDescription(offer) → createAnswer → 发送 answer
→ anchor_online / anchor_published → 重新 subscribe
ICE            → {"type":"candidate","candidate":...}
```

自建 SFU 需在 `server-live/.env` 配好 `TURN_URL/TURN_USER/TURN_PASS`，生产建议把 STUN/TURN 换成自建 coturn（仓库里 `docker-compose.yml` 已含）。

## 验证结果（本机真实执行）

本机已安装 Flutter **3.50.1 / Dart 3.14.0** + **Android SDK 36.0.0（NDK 28.2.13676358、CMake 3.22.1）**，并实际跑过：

```bash
flutter pub get             # 依赖解析通过（flutter_webrtc 1.7.0、video_player 2.13）
flutter analyze             # No issues found（0 error / 0 warning / 0 info）
flutter test                # 5 个 Dart 单测全过
flutter build web --release # √ Built build/web
flutter build apk --release  # √ Built build\app\outputs\flutter-apk\app-release.apk (84.2MB)
```

APK 实测信息（`aapt2 dump badging` / `apksigner verify`）：

- 包名 `org.childcharity.childcharity_app`，版本 1.0.0（versionCode 1）
- `minSdk 24` / `targetSdk 36` / `compileSdk 36`
- 应用名「助学童行」，签名校验 **Verified using v2 scheme: true**（当前用 debug keystore 签的 release 包，可直接侧载安装，非应用商店上架签名）

安装：安卓手机打开「设置 → 允许安装未知来源应用」，把 `app-release.apk` 传到手机点击安装即可。

说明：

- 为适配 Flutter 3.50 的 `material.dart` 弃用，导入统一改成 `package:material_ui/material_ui.dart`（`pubspec.yaml` 已加 `material_ui: 0.0.1`，由 SDK 约束版本）。
- `flutter_webrtc` 升到 **1.7.0**：0.11.7 里 `PluginRegistry.Registrar` 已被新版 Flutter 引擎移除，编译必然报 `找不到符号 Registrar`，必须用 1.7.x。
- `android/gradle.properties` 的 `org.gradle.jvmargs` 从 `-Xmx8G` 下调到 `-Xmx2G`（并行关闭）：本机物理内存 16G、被本地 LLM/容器占满时 8G 堆会 `mmap failed` 直接压崩 Gradle 守护进程。
- 国内网络下 Gradle 拉包容易卡死，本机做法：`gradle-wrapper.properties` 指向本地已下好的 `gradle-9.5.0-bin.zip`（**文件名必须是 `gradle-<版本>-bin.zip`**，Flutter 靠 split('-') 解析版本号，目录名带 `gradle-` 前缀会被误判成版本 `dist/gradle`），并在 `~/.gradle/init.gradle.kts` 注入阿里云镜像（settings 层 + `beforeProject { buildscript.repositories }`，后者专门拦 `flutter_webrtc` 这类自带 buildscript 的插件工程）。
- `flutter create .` 生成的模板测试 `test/widget_test.dart` 已删除，换成 `test/models_test.dart`（断言的是本项目真实模型，不是模板里的 `MyApp`）。

## 仍未验证的部分

- **iOS 包**：Windows 上无法编译，需 macOS + Xcode；`ios/` 工程已生成。
- **真机联调**：APK 已能装，但接口要连到已部署的云开发环境（`--dart-define=API_BASE=...`），本地未部署时首页会显示网络错误。
- **应用图标**：仍是 Flutter 默认图标，上架前需替换 `android/app/src/main/res/mipmap-*`。
