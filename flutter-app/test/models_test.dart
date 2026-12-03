import 'package:flutter_test/flutter_test.dart';

import 'package:childcharity_app/models.dart';

void main() {
  test('分页信封：items/total 映射为 PageResult，hasMore 按 total 计算', () {
    final page = PageResult<Course>.fromJson(
      {
        'items': [
          {'id': 'c1', 'title': '思想品德 · 家乡', 'subjectTags': ['思想品德'], 'durationSec': 600, 'playCount': 12},
        ],
        'total': 45,
        'page': 1,
        'pageSize': 20,
      },
      Course.fromJson,
    );
    expect(page.items.length, 1);
    expect(page.items.first.title, '思想品德 · 家乡');
    expect(page.items.first.durationMin, 10);
    expect(page.total, 45);
    expect(page.hasMore, true);
  });

  test('详情字段兜底：缺 authorName 时用 ownerNickname，仍缺则默认志愿者老师', () {
    final a = Course.fromJson({'id': 'c2', 'title': '美育', 'ownerNickname': '王同学'});
    expect(a.authorName, '王同学');
    final b = Course.fromJson({'id': 'c3', 'title': '科学'});
    expect(b.authorName, '志愿者老师');
    expect(b.subjectTags, isEmpty);
  });

  test('直播加入信息：subscribeToken/sfuUrl 归一，缺 sfu 字段时不可走 WebRTC', () {
    final ok = JoinInfo.fromJson({'roomId': 'r1', 'status': 'living', 'sfuUrl': 'wss://sfu/x', 'subscribeToken': 'tk'});
    expect(ok.canWebrtc, true);
    expect(ok.wsUrl, 'wss://sfu/x');
    final cdn = JoinInfo.fromJson({'roomId': 'r2', 'status': 'living', 'playUrl': 'https://cdn/x.m3u8'});
    expect(cdn.canWebrtc, false);
    expect(cdn.playUrl, 'https://cdn/x.m3u8');
  });

  test('评论树：父评论带上 replies，缺 nickname 时显示匿名', () {
    final c = CommentItem.fromJson({
      'id': 'm1',
      'content': '讲得真好',
      'replies': [
        {'id': 'm2', 'nickname': '小红', 'content': '@小明 同感'},
      ],
    });
    expect(c.nickname, '匿名');
    expect(c.replies.single.content, '@小明 同感');
  });

  test('直播状态中文化', () {
    expect(LiveItem.fromJson({'id': 'l1', 'status': 'living'}).statusLabel, '直播中');
    expect(LiveItem.fromJson({'id': 'l2', 'status': 'replay_online'}).statusLabel, '有回放');
  });
}
