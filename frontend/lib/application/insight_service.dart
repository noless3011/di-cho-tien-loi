import 'dart:async';

import 'package:flutter/foundation.dart';

import '../data/models/common.dart';
import '../data/models/misc.dart';
import '../data/remote/api_client.dart';
import '../data/repositories/misc_repository.dart';
import 'validation/validators.dart';

/// UC06 - nhận nhắc hạn sử dụng (hộp thư trong ứng dụng + đếm chưa đọc) và UC10 - thống kê.
/// Thông báo đẩy (FCM) do PushService xử lý; lớp này giữ hộp thư + đếm chưa đọc và vẫn tự kiểm tra định kỳ
/// khi đang mở như phương án dự phòng (thiết bị chưa cấp quyền, web, hoặc chưa cấu hình Firebase).
class InsightService extends ChangeNotifier {
  InsightService(this._repo);
  final InsightRepository _repo;

  int _unread = 0;
  int get unread => _unread;
  Timer? _timer;

  /// Số thông báo mới phát hiện ở lần kiểm tra gần nhất (để hiện banner).
  final ValueNotifier<int> newArrivals = ValueNotifier(0);

  /// Các thông báo mới (chưa từng thấy trong phiên này) phát hiện ở lần kiểm tra gần nhất: giao diện hiện thành thông báo hệ thống.
  final ValueNotifier<List<AppNotification>> arrivals = ValueNotifier(const []);

  /// Tăng mỗi khi có thông báo liên quan tới nhóm (lời mời, được/bị thêm-xóa khỏi nhóm...): ứng dụng cần tải lại hồ sơ.
  final ValueNotifier<int> groupEvents = ValueNotifier(0);
  int _lastId = 0;
  bool _baselined = false;

  void startPolling() {
    _timer?.cancel();
    checkNow();
    _timer = Timer.periodic(const Duration(minutes: 1), (_) => checkNow());
  }

  void stopPolling() {
    _timer?.cancel();
    _timer = null;
    _unread = 0;
    _baselined = false;
    _lastId = 0;
  }

  Future<void> checkNow() async {
    try {
      final r = await _repo.notifications(unreadOnly: true);
      if (r.unread > _unread) newArrivals.value = r.unread - _unread;
      final fresh = r.items.where((n) => n.id > _lastId).toList();
      if (_baselined && fresh.any((n) => n.type.startsWith('group'))) groupEvents.value++;
      if (_baselined && fresh.isNotEmpty) arrivals.value = fresh.where((n) => !n.read).toList();
      for (final n in fresh) {
        if (n.id > _lastId) _lastId = n.id;
      }
      _baselined = true;
      _unread = r.unread;
      notifyListeners();
    } on ApiException {
      // Bỏ qua lỗi khi kiểm tra ngầm (không làm phiền người dùng)
    }
  }

  Future<({List<AppNotification> items, bool hasMore})> notifications({int page = 1}) async {
    final r = await _repo.notifications(page: page);
    _unread = r.unread;
    notifyListeners();
    return (items: r.items, hasMore: r.hasMore);
  }

  Future<void> markRead(AppNotification n) async {
    if (n.read) return;
    await _repo.markRead(ids: [n.id]);
    _unread = _unread > 0 ? _unread - 1 : 0;
    notifyListeners();
  }

  Future<void> markAllRead() async {
    await _repo.markRead();
    _unread = 0;
    notifyListeners();
  }

  Future<StatsReport> stats(DateTime from, DateTime to) => _repo.stats(isoDate(from), isoDate(to));
  Future<Paged<StockEvent>> events(DateTime from, DateTime to, {String? type, int page = 1}) =>
      _repo.events(isoDate(from), isoDate(to), type: type, page: page);

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }
}
