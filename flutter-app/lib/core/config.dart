/// 运行配置：通过 --dart-define 注入，避免把环境地址写死在代码里。
///
/// 先在云开发控制台创建环境，再把下面的占位值替换成你的环境地址（或构建时注入）：
/// flutter run \
///   --dart-define=API_BASE=https://<你的环境id>.ap-shanghai.app.tcloudbase.com \
///   --dart-define=GATEWAY_PATH=/api-gateway
class AppConfig {
  static const String apiBase = String.fromEnvironment(
    'API_BASE',
    defaultValue: 'https://YOUR_CLOUD_ENV_ID.ap-shanghai.app.tcloudbase.com',
  );

  /// 云开发 HTTP 访问服务里为 api-gateway 云函数配置的路径
  static const String gatewayPath = String.fromEnvironment(
    'GATEWAY_PATH',
    defaultValue: '/api-gateway',
  );

  static Uri get gatewayUri => Uri.parse('$apiBase$gatewayPath');
  static const Duration timeout = Duration(seconds: 15);
}
