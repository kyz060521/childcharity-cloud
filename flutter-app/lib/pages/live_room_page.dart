import 'dart:async';
import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:video_player/video_player.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import '../core/api.dart';
import '../models.dart';

/// 直播间（观众端）：小程序/网页有 playUrl 就走 CDN 播放，
/// 否则走 SFU 信令（subscribe → answer → candidate），弱网可退回 relay 模式。
class LiveRoomPage extends StatefulWidget {
  const LiveRoomPage({super.key, required this.liveId, required this.title});

  final String liveId;
  final String title;

  @override
  State<LiveRoomPage> createState() => _LiveRoomPageState();
}

class _LiveRoomPageState extends State<LiveRoomPage> {
  JoinInfo? _join;
  String? _error;
  bool _loading = true;

  // CDN 播放
  VideoPlayerController? _video;

  // WebRTC 播放
  WebSocketChannel? _channel;
  RTCPeerConnection? _pc;
  final RTCVideoRenderer _renderer = RTCVideoRenderer();

  final List<LiveMessage> _messages = [];
  final _inputCtrl = TextEditingController();
  Timer? _pollTimer;
  int _lastSeq = 0;

  @override
  void initState() {
    super.initState();
    _enter();
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    _channel?.sink.close();
    _pc?.dispose();
    _renderer.dispose();
    _video?.dispose();
    _inputCtrl.dispose();
    Api.instance.leaveLive(widget.liveId).catchError((_) {});
    super.dispose();
  }

  Future<void> _enter() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final join = await Api.instance.joinLive(widget.liveId);
      setState(() {
        _join = join;
        _loading = false;
      });
      if (join.playUrl.isNotEmpty) {
        await _startCdnPlayback(join.playUrl);
      } else if (join.canWebrtc) {
        await _startWebrtc(join);
      } else {
        setState(() => _error = '直播间尚未开播或该场次不支持实时观看');
      }
      _startMessagePolling();
    } on ApiException catch (e) {
      setState(() {
        _loading = false;
        _error = e.message;
      });
    }
  }

  Future<void> _startCdnPlayback(String url) async {
    final controller = VideoPlayerController.networkUrl(Uri.parse(url));
    await controller.initialize();
    await controller.play();
    if (!mounted) {
      await controller.dispose();
      return;
    }
    setState(() => _video = controller);
  }

  Future<void> _startWebrtc(JoinInfo join) async {
    await _renderer.initialize();

    final pc = await createPeerConnection({
      'iceServers': [
        {'urls': 'stun:stun.l.google.com:19302'},
      ],
      'sdpSemantics': 'unified-plan',
    });
    _pc = pc;

    pc.onTrack = (RTCTrackEvent e) {
      if (e.streams.isNotEmpty) {
        _renderer.srcObject = e.streams.first;
        setState(() {});
      }
    };
    pc.onIceCandidate = (RTCIceCandidate c) {
      if (c.candidate != null) {
        _channel?.sink.add(jsonEncode({'type': 'candidate', 'candidate': c.candidate}));
      }
    };

    final ws = WebSocketChannel.connect(Uri.parse(join.wsUrl.replaceAll(RegExp(r'^http'), 'ws')));
    _channel = ws;
    ws.stream.listen((raw) async {
      final msg = jsonDecode(raw as String) as Map<String, dynamic>;
      switch (msg['type']) {
        case 'joined':
          // 主播在线才订阅；否则等服务端 anchor_online 推送
          ws.sink.add(jsonEncode({'type': 'subscribe'}));
          break;
        case 'anchor_online':
          ws.sink.add(jsonEncode({'type': 'subscribe'}));
          break;
        case 'subscribed':
          await pc.setRemoteDescription(RTCSessionDescription(msg['sdp'] as String, 'offer'));
          final answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          ws.sink.add(jsonEncode({'type': 'answer', 'sdp': answer.sdp}));
          break;
        case 'anchor_published':
          ws.sink.add(jsonEncode({'type': 'subscribe'}));
          break;
        case 'error':
          if (mounted) setState(() => _error = '信令错误：${msg['code']}');
          break;
        default:
          break;
      }
    }, onError: (e) {
      if (mounted) setState(() => _error = '信令连接失败：$e');
    });
  }

  void _startMessagePolling() {
    _pollTimer = Timer.periodic(const Duration(seconds: 3), (_) async {
      try {
        final list = await Api.instance.liveMessages(widget.liveId, after: _lastSeq);
        if (list.isEmpty || !mounted) return;
        setState(() {
          _messages.addAll(list);
          _lastSeq = list.last.seq;
        });
      } catch (_) {
        // 轮询失败静默重试，不打扰观看
      }
    });
  }

  Future<void> _send() async {
    final text = _inputCtrl.text.trim();
    if (text.isEmpty) return;
    _inputCtrl.clear();
    try {
      await Api.instance.sendLiveMessage(widget.liveId, text);
      final list = await Api.instance.liveMessages(widget.liveId, after: _lastSeq);
      if (mounted && list.isNotEmpty) {
        setState(() {
          _messages.addAll(list);
          _lastSeq = list.last.seq;
        });
      }
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  Widget _viewer() {
    if (_video != null && _video!.value.isInitialized) {
      return AspectRatio(aspectRatio: 16 / 9, child: VideoPlayer(_video!));
    }
    if (_renderer.srcObject != null) {
      return AspectRatio(aspectRatio: 16 / 9, child: RTCVideoView(_renderer));
    }
    return AspectRatio(
      aspectRatio: 16 / 9,
      child: Container(
        color: Colors.black87,
        child: const Center(child: CircularProgressIndicator(color: Colors.white)),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(widget.title, maxLines: 1, overflow: TextOverflow.ellipsis)),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                _viewer(),
                if (_error != null)
                  Padding(
                    padding: const EdgeInsets.all(12),
                    child: Text(_error!, style: const TextStyle(color: Color(0xFFE53935), fontSize: 13)),
                  ),
                Expanded(
                  child: ListView.builder(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    itemCount: _messages.length,
                    itemBuilder: (context, i) {
                      final m = _messages[i];
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 4),
                        child: Text.rich(
                          TextSpan(children: [
                            TextSpan(text: '${m.nickname}：', style: const TextStyle(color: Color(0xFFFF8A65))),
                            TextSpan(text: m.content),
                          ]),
                        ),
                      );
                    },
                  ),
                ),
                SafeArea(
                  top: false,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 8, 8),
                    child: Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _inputCtrl,
                            decoration: const InputDecoration(hintText: '发条消息鼓励老师…'),
                            onSubmitted: (_) => _send(),
                          ),
                        ),
                        IconButton(onPressed: _send, icon: const Icon(Icons.send)),
                      ],
                    ),
                  ),
                ),
                if (_join != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Text('房间 ${_join!.roomId} · ${_join!.status}',
                        style: const TextStyle(fontSize: 11, color: Color(0xFFBBBBBB))),
                  ),
              ],
            ),
    );
  }
}
