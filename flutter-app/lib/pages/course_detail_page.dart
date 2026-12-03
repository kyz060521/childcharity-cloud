import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:video_player/video_player.dart';

import '../core/api.dart';
import '../models.dart';

/// 课程详情：播放入口 + 收藏 + 评论（举报入口同步小程序能力）
class CourseDetailPage extends StatefulWidget {
  const CourseDetailPage({super.key, required this.courseId, required this.title});

  final String courseId;
  final String title;

  @override
  State<CourseDetailPage> createState() => _CourseDetailPageState();
}

class _CourseDetailPageState extends State<CourseDetailPage> {
  Course? _course;
  VideoPlayerController? _video;
  List<CommentItem> _comments = const [];
  bool _loading = true;
  bool _favorited = false;
  String? _error;
  int _playedSeconds = 0;
  Timer? _reportTimer;
  final _commentCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
    // 播放时长按 30 秒批量上报，避免每秒打一次云函数
    _reportTimer = Timer.periodic(const Duration(seconds: 30), (_) => _flushLearning());
  }

  @override
  void dispose() {
    _reportTimer?.cancel();
    _flushLearning();
    _video?.dispose();
    _commentCtrl.dispose();
    super.dispose();
  }

  void _flushLearning() {
    if (_playedSeconds <= 0) return;
    final seconds = _playedSeconds;
    _playedSeconds = 0;
    Api.instance.reportLearning('course', widget.courseId, seconds).catchError((_) {});
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final course = await Api.instance.courseDetail(widget.courseId);
      final comments = await Api.instance.comments('course', widget.courseId);
      final url = await Api.instance.assetUrl(course.videoFileID);
      setState(() {
        _course = course;
        _comments = comments;
        _loading = false;
      });
      if (url.isNotEmpty) {
        final controller = VideoPlayerController.networkUrl(Uri.parse(url));
        await controller.initialize();
        controller.addListener(() {
          if (controller.value.isPlaying) _playedSeconds += 1;
        });
        if (mounted) {
          setState(() => _video = controller);
          controller.play();
        } else {
          controller.dispose();
        }
      }
    } on ApiException catch (e) {
      setState(() {
        _loading = false;
        _error = e.message;
      });
    }
  }

  Future<void> _toggleFavorite() async {
    try {
      final now = await Api.instance.toggleFavorite('course', widget.courseId);
      if (!mounted) return;
      setState(() => _favorited = now);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(now ? '已收藏' : '已取消收藏')));
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  Future<void> _sendComment() async {
    final text = _commentCtrl.text.trim();
    if (text.isEmpty) return;
    try {
      await Api.instance.addComment('course', widget.courseId, text);
      _commentCtrl.clear();
      final list = await Api.instance.comments('course', widget.courseId);
      if (!mounted) return;
      setState(() => _comments = list);
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  /// 长按评论 → 举报，累计 3 次自动进学院审核队列
  Future<void> _report(CommentItem c) async {
    final reason = await showDialog<String>(
      context: context,
      builder: (ctx) {
        final ctrl = TextEditingController();
        return AlertDialog(
          title: const Text('举报评论'),
          content: TextField(controller: ctrl, maxLength: 100, decoration: const InputDecoration(hintText: '请说明问题，如广告、辱骂')),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('取消')),
            FilledButton(onPressed: () => Navigator.pop(ctx, ctrl.text.trim()), child: const Text('提交')),
          ],
        );
      },
    );
    if (reason == null) return;
    try {
      await Api.instance.reportComment(c.id, reason);
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('已提交举报，感谢反馈')));
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final course = _course;
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.title, maxLines: 1, overflow: TextOverflow.ellipsis),
        actions: [
          IconButton(
            onPressed: _toggleFavorite,
            icon: Icon(_favorited ? Icons.favorite : Icons.favorite_border),
            color: _favorited ? const Color(0xFFFF6F61) : null,
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(child: Text(_error!, style: const TextStyle(color: Color(0xFF999999))))
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    AspectRatio(
                      aspectRatio: 16 / 9,
                      child: Container(
                        color: Colors.black,
                        child: _video != null && _video!.value.isInitialized
                            ? VideoPlayer(_video!)
                            : const Center(child: Icon(Icons.play_circle_outline, color: Colors.white70, size: 56)),
                      ),
                    ),
                    const SizedBox(height: 16),
                    Text((course?.title ?? ''), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 8),
                    Text(
                      '${course?.authorName ?? ''} · ${course?.durationMin ?? 0} 分钟 · ${course?.playCount ?? 0} 次播放',
                      style: const TextStyle(fontSize: 12, color: Color(0xFF999999)),
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      children: (course?.subjectTags ?? const [])
                          .map((t) => Chip(label: Text(t), visualDensity: VisualDensity.compact))
                          .toList(),
                    ),
                    const SizedBox(height: 12),
                    Text(course?.summary ?? '', style: const TextStyle(height: 1.6)),
                    const Divider(height: 40),
                    Text('评论 ${_comments.length}', style: const TextStyle(fontWeight: FontWeight.w600)),
                    const SizedBox(height: 8),
                    if (_comments.isEmpty)
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 12),
                        child: Text('还没有评论，来说点什么', style: TextStyle(color: Color(0xFFAAAAAA), fontSize: 13)),
                      ),
                    ..._comments.map(
                      (c) => ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: CircleAvatar(child: Text(c.nickname.isEmpty ? '?' : c.nickname.substring(0, 1))),
                        title: Text(c.nickname, style: const TextStyle(fontSize: 13, color: Color(0xFF666666))),
                        subtitle: Text(c.content),
                        onLongPress: () => _report(c),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _commentCtrl,
                            maxLength: 300,
                            decoration: const InputDecoration(hintText: '友善评论，长按他人评论可举报', counterText: ''),
                          ),
                        ),
                        IconButton(onPressed: _sendComment, icon: const Icon(Icons.send)),
                      ],
                    ),
                  ],
                ),
    );
  }
}
