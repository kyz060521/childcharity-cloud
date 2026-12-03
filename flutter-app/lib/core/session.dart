import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// 登录态：JWT + 用户快照，持久化到本地。小程序端不用它（微信免登录）。
class Session {
  Session._();
  static final Session instance = Session._();

  static const _kToken = 'cc_token';
  static const _kUid = 'cc_uid';
  static const _kNickname = 'cc_nickname';
  static const _kRoles = 'cc_roles';

  final ValueNotifier<String?> token = ValueNotifier<String?>(null);
  String uid = '';
  String nickname = '';
  List<String> roles = const [];

  bool get isLoggedIn => (token.value ?? '').isNotEmpty;
  bool get isAdmin => roles.contains('school_admin') || roles.contains('platform_admin');

  Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    token.value = prefs.getString(_kToken);
    uid = prefs.getString(_kUid) ?? '';
    nickname = prefs.getString(_kNickname) ?? '';
    roles = prefs.getStringList(_kRoles) ?? const [];
  }

  Future<void> save({required String jwt, required String userId, required String nick, required List<String> userRoles}) async {
    token.value = jwt;
    uid = userId;
    nickname = nick;
    roles = userRoles;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kToken, jwt);
    await prefs.setString(_kUid, userId);
    await prefs.setString(_kNickname, nick);
    await prefs.setStringList(_kRoles, userRoles);
  }

  Future<void> clear() async {
    token.value = null;
    uid = '';
    nickname = '';
    roles = const [];
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_kToken);
    await prefs.remove(_kUid);
    await prefs.remove(_kNickname);
    await prefs.remove(_kRoles);
  }
}
