# 贡献指南

## 提交前必跑

```bash
# 后端 + 契约测试（46 个）
node scripts/sync-shared.js
node scripts/lint.js
node --test "tests/*.test.js"

# SFU 信令
cd server-live && npm install --omit=optional && node --test "test/*.test.js"

# Flutter
cd flutter-app && flutter analyze && flutter test
```

改动了 `shared/` 下的任何文件，**必须**先跑 `node scripts/sync-shared.js`，否则各云函数用的是旧副本。

## 新增或修改接口的规矩

1. 在 `cloudfunctions/svc-*/actions.js` 里实现动作，返回统一信封 `{ code, message, data, requestId }`，`code !== 0` 即失败。
2. 在 `cloudfunctions/api-gateway/routes.js` 注册路由，写清所需权限点；`tests/routes.test.js` 会双向比对路由表与 `ACTIONS`，漏一处必挂。
3. 需要新权限时同步改 `shared/constants.js` 与 `docs/04-权限矩阵.md`。
4. 写操作带 `payload.idempotencyKey`，并补一条测试。

## 代码风格

- 云函数/共享层：Node 原生风格，不用第三方框架，`node scripts/lint.js` 必须 0 失败。
- 小程序：保留原有页面路径、`user` / `user2` 集合与 camelCase 字段，不要为了"整洁"改字段名。
- Flutter：`flutter analyze` 必须 `No issues found`。

## 不要提交

`.env`、`android/local.properties`、`*.jks` / `*.keystore`、`build/`、`.dart_tool/`、APK 产物（发 Release 附件）。
