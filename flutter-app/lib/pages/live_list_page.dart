import 'package:material_ui/material_ui.dart';

import '../core/api.dart';
import '../models.dart';
import 'live_room_page.dart';

/// 直播广场：只看 即将开始 / 直播中 / 有回放 三种状态（服务端已按角色过滤）
class LiveListPage extends StatefulWidget {
  const LiveListPage({super.key});

  @override
  State<LiveListPage> createState() => _LiveListPageState();
}

class _LiveListPageState extends State<LiveListPage> {
  List<LiveItem> _items = const [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await Api.instance.lives();
      setState(() {
        _items = res.items;
        _loading = false;
      });
    } on ApiException catch (e) {
      setState(() {
        _loading = false;
        _error = e.message;
      });
    }
  }

  Color _statusColor(String status) {
    switch (status) {
      case 'living':
        return const Color(0xFFE53935);
      case 'scheduled':
        return const Color(0xFFFF9800);
      case 'replay_online':
        return const Color(0xFF43A047);
      default:
        return const Color(0xFF9E9E9E);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('直播课堂')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? ListView(children: [
                    const SizedBox(height: 120),
                    Center(child: Text(_error!, style: const TextStyle(color: Color(0xFF999999)))),
                    const SizedBox(height: 12),
                    Center(child: OutlinedButton(onPressed: _load, child: const Text('重试'))),
                  ])
                : _items.isEmpty
                    ? ListView(children: const [
                        SizedBox(height: 140),
                        Center(child: Text('暂时没有直播安排', style: TextStyle(color: Color(0xFFAAAAAA)))),
                      ])
                    : ListView.separated(
                        padding: const EdgeInsets.all(16),
                        itemCount: _items.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 12),
                        itemBuilder: (context, i) {
                          final l = _items[i];
                          return Card(
                            clipBehavior: Clip.antiAlias,
                            child: ListTile(
                              contentPadding: const EdgeInsets.all(14),
                              leading: CircleAvatar(
                                backgroundColor: _statusColor(l.status),
                                child: const Icon(Icons.videocam, color: Colors.white, size: 20),
                              ),
                              title: Text(l.title, maxLines: 1, overflow: TextOverflow.ellipsis),
                              subtitle: Text('${l.anchorName} · ${l.statusLabel}'),
                              trailing: const Icon(Icons.chevron_right),
                              onTap: () async {
                                if (l.status == 'scheduled' || l.status == 'ended') {
                                  ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('该场次暂未开播')));
                                  return;
                                }
                                Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) => LiveRoomPage(liveId: l.id, title: l.title),
                                  ),
                                );
                              },
                            ),
                          );
                        },
                      ),
      ),
    );
  }
}
