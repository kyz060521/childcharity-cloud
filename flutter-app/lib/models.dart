/// 与后端返回字段一一对应的数据模型（camelCase 保留，避免多端字段漂移）。
class PageResult<T> {
  PageResult({required this.items, required this.total, required this.page, required this.pageSize});

  final List<T> items;
  final int total;
  final int page;
  final int pageSize;

  factory PageResult.fromJson(dynamic data, T Function(Map<String, dynamic>) mapper) {
    final map = ((data as Map?) ?? const {}).cast<String, dynamic>();
    final list = (map['items'] as List?) ?? const [];
    return PageResult<T>(
      items: list.map((e) => mapper((e as Map).cast<String, dynamic>())).toList(),
      total: (map['total'] ?? list.length) as int,
      page: (map['page'] ?? 1) as int,
      pageSize: (map['pageSize'] ?? list.length) as int,
    );
  }

  bool get hasMore => page * pageSize < total;
}

class Course {
  Course({
    required this.id,
    required this.title,
    required this.summary,
    required this.subjectTags,
    required this.coverFileID,
    required this.videoFileID,
    required this.durationSec,
    required this.playCount,
    required this.authorName,
  });

  final String id;
  final String title;
  final String summary;
  final List<String> subjectTags;
  final String coverFileID;
  final String videoFileID;
  final int durationSec;
  final int playCount;
  final String authorName;

  int get durationMin => (durationSec / 60).round();

  factory Course.fromJson(Map<String, dynamic> m) => Course(
        id: (m['id'] ?? m['_id'] ?? '').toString(),
        title: (m['title'] ?? '').toString(),
        summary: (m['summary'] ?? '').toString(),
        subjectTags: ((m['subjectTags'] as List?) ?? const []).map((e) => e.toString()).toList(),
        coverFileID: (m['coverFileID'] ?? '').toString(),
        videoFileID: (m['videoFileID'] ?? '').toString(),
        durationSec: (m['durationSec'] ?? 0) as int,
        playCount: (m['playCount'] ?? 0) as int,
        authorName: (m['authorName'] ?? m['ownerNickname'] ?? '志愿者老师').toString(),
      );
}

class CommentItem {
  CommentItem({
    required this.id,
    required this.nickname,
    required this.content,
    required this.createdAt,
    required this.replies,
  });

  final String id;
  final String nickname;
  final String content;
  final String createdAt;
  final List<CommentItem> replies;

  factory CommentItem.fromJson(Map<String, dynamic> m) => CommentItem(
        id: (m['id'] ?? m['_id'] ?? '').toString(),
        nickname: (m['nickname'] ?? '匿名').toString(),
        content: (m['content'] ?? '').toString(),
        createdAt: (m['createdAt'] ?? '').toString(),
        replies: ((m['replies'] as List?) ?? const [])
            .map((e) => CommentItem.fromJson((e as Map).cast<String, dynamic>()))
            .toList(),
      );
}

class LiveItem {
  LiveItem({
    required this.id,
    required this.title,
    required this.anchorName,
    required this.status,
    required this.playUrl,
  });

  final String id;
  final String title;
  final String anchorName;
  final String status;
  final String playUrl;

  String get statusLabel {
    switch (status) {
      case 'scheduled':
        return '即将开始';
      case 'living':
        return '直播中';
      case 'ended':
        return '已结束';
      case 'replay_online':
        return '有回放';
      default:
        return status;
    }
  }

  factory LiveItem.fromJson(Map<String, dynamic> m) => LiveItem(
        id: (m['id'] ?? m['_id'] ?? '').toString(),
        title: (m['title'] ?? '').toString(),
        anchorName: (m['anchorName'] ?? m['anchorNickname'] ?? '志愿者老师').toString(),
        status: (m['status'] ?? '').toString(),
        playUrl: (m['playUrl'] ?? '').toString(),
      );
}

/// live.join 的返回：WebRTC 走 wsUrl + sfuToken，小程序/网页直播走 playUrl
class JoinInfo {
  JoinInfo({required this.roomId, required this.status, required this.wsUrl, required this.sfuToken, required this.playUrl});

  final String roomId;
  final String status;
  final String wsUrl;
  final String sfuToken;
  final String playUrl;

  bool get canWebrtc => wsUrl.isNotEmpty && sfuToken.isNotEmpty;

  factory JoinInfo.fromJson(Map<String, dynamic> m) => JoinInfo(
        roomId: (m['roomId'] ?? '').toString(),
        status: (m['status'] ?? '').toString(),
        wsUrl: (m['sfuUrl'] ?? m['wsUrl'] ?? '').toString(),
        sfuToken: (m['subscribeToken'] ?? m['sfuToken'] ?? '').toString(),
        playUrl: (m['playUrl'] ?? '').toString(),
      );
}

class LiveMessage {
  LiveMessage({required this.id, required this.nickname, required this.content, required this.seq});

  final String id;
  final String nickname;
  final String content;
  final int seq;

  factory LiveMessage.fromJson(Map<String, dynamic> m) => LiveMessage(
        id: (m['id'] ?? m['_id'] ?? '').toString(),
        nickname: (m['nickname'] ?? '').toString(),
        content: (m['content'] ?? '').toString(),
        seq: (m['seq'] ?? 0) as int,
      );
}
