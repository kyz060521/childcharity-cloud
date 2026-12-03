import 'package:material_ui/material_ui.dart';

import '../core/api.dart';
import '../core/session.dart';

/// 我的：账号信息、角色权限、改密、退出登录
class MePage extends StatefulWidget {
  const MePage({super.key});

  @override
  State<MePage> createState() => _MePageState();
}

class _MePageState extends State<MePage> {
  Map<String, dynamic> _me = const {};
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final me = await Api.instance.me();
      setState(() {
        _me = me;
        _loading = false;
      });
    } on ApiException catch (e) {
      setState(() => _loading = false);
      if (e.isAuthError && mounted) {
        await Session.instance.clear();
      }
    }
  }

  Future<void> _changePassword() async {
    final pwd = TextEditingController();
    final current = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('修改密码'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: current, obscureText: true, decoration: const InputDecoration(labelText: '当前密码')),
            const SizedBox(height: 8),
            TextField(controller: pwd, obscureText: true, decoration: const InputDecoration(labelText: '新密码（8-32 位，含字母和数字）')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('取消')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('保存')),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await Api.instance.setPassword(pwd.text, currentPassword: current.text);
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('密码已更新')));
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = (_me['user'] as Map?)?.cast<String, dynamic>() ?? const {};
    final roles = ((_me['roles'] as List?) ?? const []).map((e) => e.toString()).toList();
    final permissions = ((_me['permissions'] as List?) ?? const []).map((e) => e.toString()).toList();

    return Scaffold(
      appBar: AppBar(title: const Text('我的')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Card(
                  child: ListTile(
                    leading: CircleAvatar(
                      radius: 26,
                      child: Text((user['nickname'] ?? '?').toString().isEmpty
                          ? '?'
                          : (user['nickname'] as String).substring(0, 1)),
                    ),
                    title: Text((user['nickname'] ?? '未命名').toString()),
                    subtitle: Text('${(user['phone'] ?? '').toString()} · ${(user['schoolId'] ?? '未绑定学校').toString()}'),
                  ),
                ),
                const SizedBox(height: 16),
                Text('角色', style: Theme.of(context).textTheme.titleSmall),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: roles.map((r) => Chip(label: Text(r))).toList(),
                ),
                const SizedBox(height: 16),
                Text('权限（${permissions.length}）', style: Theme.of(context).textTheme.titleSmall),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: permissions
                      .map((p) => Chip(
                            label: Text(p, style: const TextStyle(fontSize: 11)),
                            visualDensity: VisualDensity.compact,
                          ))
                      .toList(),
                ),
                const SizedBox(height: 24),
                ListTile(
                  leading: const Icon(Icons.lock_reset),
                  title: const Text('修改密码'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: _changePassword,
                ),
                ListTile(
                  leading: const Icon(Icons.logout, color: Color(0xFFE53935)),
                  title: const Text('退出登录', style: TextStyle(color: Color(0xFFE53935))),
                  onTap: () async {
                    await Session.instance.clear();
                  },
                ),
              ],
            ),
    );
  }
}
