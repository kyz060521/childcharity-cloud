// 与小程序 utils/api.js 对齐的接口封装：所有请求都打到 api-gateway，
// 信封统一为 { code, message, data }，code != 0 即业务错误。
import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:http/http.dart' as http;

import 'config.dart';
import 'session.dart';
import '../models.dart';

class ApiException implements Exception {
  ApiException(this.code, this.message);
  final String code;
  final String message;

  /// 令牌过期：上层应引导重新登录
  bool get isAuthError => code == 'UNAUTHENTICATED' || code == 'TOKEN_EXPIRED' || code == 'TOKEN_INVALID';

  @override
  String toString() => message;
}

class Api {
  Api._();
  static final Api instance = Api._();

  final http.Client _client = http.Client();
  final Random _random = Random.secure();

  String _idempotencyKey() {
    final ts = DateTime.now().microsecondsSinceEpoch;
    final rnd = _random.nextInt(1 << 32).toRadixString(36);
    return '$ts-$rnd';
  }

  Future<dynamic> call(String action, [Map<String, dynamic>? payload, bool write = false]) async {
    final body = <String, dynamic>{
      'action': action,
      'payload': <String, dynamic>{...?payload},
    };
    final token = Session.instance.token.value;
    if (token != null && token.isNotEmpty) body['token'] = token;
    if (write) (body['payload'] as Map<String, dynamic>)['idempotencyKey'] = _idempotencyKey();

    http.Response res;
    try {
      res = await _client
          .post(
            AppConfig.gatewayUri,
            headers: const {'content-type': 'application/json'},
            body: jsonEncode(body),
          )
          .timeout(AppConfig.timeout);
    } on TimeoutException {
      throw ApiException('NETWORK_ERROR', '网络超时，请检查连接后重试');
    } catch (e) {
      throw ApiException('NETWORK_ERROR', '网络异常：$e');
    }

    if (res.statusCode != 200) {
      throw ApiException('HTTP_${res.statusCode}', '服务暂时不可用（${res.statusCode}）');
    }

    dynamic decoded;
    try {
      decoded = jsonDecode(utf8.decode(res.bodyBytes));
    } catch (_) {
      throw ApiException('BAD_RESPONSE', '服务返回格式异常');
    }
    if (decoded is! Map<String, dynamic>) throw ApiException('BAD_RESPONSE', '服务返回格式异常');

    final code = decoded['code'];
    if (code != 0) {
      throw ApiException('$code', (decoded['message'] ?? '请求失败').toString());
    }
    return decoded['data'];
  }

  // ---------- 账号 ----------
  Future<void> login(String phone, String password) async {
    final data = await call('auth.login', {'phone': phone, 'password': password}, true) as Map<String, dynamic>;
    final user = (data['user'] as Map?)?.cast<String, dynamic>() ?? const {};
    await Session.instance.save(
      jwt: data['token'] as String,
      userId: (user['id'] ?? '').toString(),
      nick: (user['nickname'] ?? '').toString(),
      userRoles: ((data['roles'] as List?) ?? const []).map((e) => e.toString()).toList(),
    );
  }

  Future<Map<String, dynamic>> me() async => ((await call('user.me')) as Map).cast<String, dynamic>();

  Future<void> setPassword(String password, {String? currentPassword}) =>
      call('user.password.set', {'password': password, if (currentPassword != null) 'currentPassword': currentPassword}, true);

  // ---------- 课程 ----------
  Future<PageResult<Course>> courses({String? subject, int page = 1, int pageSize = 20}) async {
    final data = await call('content.list', {
      'status': 'published',
      if (subject != null) 'subject': subject,
      'page': page,
      'pageSize': pageSize,
    });
    return PageResult.fromJson(data, (m) => Course.fromJson(m));
  }

  Future<Course> courseDetail(String id) async {
    final data = await call('content.detail', {'id': id}) as Map<String, dynamic>;
    return Course.fromJson(data);
  }

  /// 云存储 fileID → 临时可访问 URL（Flutter 不能直接用 cloud://）
  Future<String> assetUrl(String fileID) async {
    if (fileID.isEmpty) return '';
    if (!fileID.startsWith('cloud://')) return fileID;
    try {
      final data = await call('content.asset.url', {'fileID': fileID}) as Map<String, dynamic>;
      return (data['url'] ?? '').toString();
    } catch (_) {
      return '';
    }
  }

  Future<List<CommentItem>> comments(String targetType, String targetId) async {
    final data = await call('comment.list', {'targetType': targetType, 'targetId': targetId, 'pageSize': 50}) as Map<String, dynamic>;
    final items = (data['items'] as List?) ?? const [];
    return items.map((e) => CommentItem.fromJson((e as Map).cast<String, dynamic>())).toList();
  }

  Future<void> addComment(String targetType, String targetId, String content) =>
      call('comment.create', {'targetType': targetType, 'targetId': targetId, 'content': content}, true);

  Future<void> reportComment(String commentId, String reason) =>
      call('comment.report', {'commentId': commentId, 'reason': reason}, true);

  Future<bool> toggleFavorite(String targetType, String targetId) async {
    final data = await call('favorite.toggle', {'targetType': targetType, 'targetId': targetId}, true) as Map<String, dynamic>;
    return data['favorited'] == true;
  }

  Future<void> reportLearning(String targetType, String targetId, int seconds) =>
      call('learning.report', {'targetType': targetType, 'targetId': targetId, 'seconds': seconds}, true);

  // ---------- 直播 ----------
  Future<PageResult<LiveItem>> lives() async {
    final data = await call('live.list', {'pageSize': 20});
    return PageResult.fromJson(data, (m) => LiveItem.fromJson(m));
  }

  Future<JoinInfo> joinLive(String id) async {
    final data = await call('live.join', {'id': id}, true) as Map<String, dynamic>;
    return JoinInfo.fromJson(data);
  }

  Future<void> leaveLive(String id) => call('live.leave', {'id': id}, true);

  Future<List<LiveMessage>> liveMessages(String id, {int after = 0}) async {
    final data = await call('live.message.list', {'id': id, 'after': after}) as Map<String, dynamic>;
    return ((data['items'] as List?) ?? const [])
        .map((e) => LiveMessage.fromJson((e as Map).cast<String, dynamic>()))
        .toList();
  }

  Future<void> sendLiveMessage(String id, String content) =>
      call('live.message.send', {'id': id, 'content': content}, true);

  // ---------- 数据 ----------
  Future<Map<String, dynamic>> schoolOverview() async => ((await call('analytics.school.overview')) as Map).cast<String, dynamic>();
}
