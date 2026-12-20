import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import '../data/remote/api_client.dart';
import '../data/repositories/misc_repository.dart';

/// Điều hướng không cần BuildContext (mở màn hình khi người dùng chạm vào thông báo đẩy).
final GlobalKey<NavigatorState> appNavigatorKey = GlobalKey<NavigatorState>();

/// UC06 - nhận thông báo đẩy (FCM): xin quyền, đăng ký token thiết bị với backend, xử lý khi chạm vào thông báo.
/// Chỉ chạy trên Android/iOS đã cấu hình Firebase; nơi khác (web, chưa có google-services) thì tự tắt êm và
/// ứng dụng vẫn nhận thông báo qua hộp thư + polling của InsightService.
class PushService {
  PushService(this._repo);
  final InsightRepository _repo;

  FirebaseMessaging? _fcm;
  String? _registeredToken;
  bool _started = false;
  bool _pendingOpen = false;
  final FlutterLocalNotificationsPlugin _local = FlutterLocalNotificationsPlugin();
  bool _localReady = false;

  /// Gọi khi có tin đến lúc ứng dụng đang mở (để làm mới số thông báo chưa đọc).
  VoidCallback? onForegroundMessage;

  /// Gọi khi người dùng chạm vào thông báo lúc đã đăng nhập (mở hộp thư thông báo).
  VoidCallback? onOpenNotifications;

  bool get _supported => !kIsWeb && (defaultTargetPlatform == TargetPlatform.android || defaultTargetPlatform == TargetPlatform.iOS);

  /// Khởi tạo Firebase và lắng nghe tin nhắn. An toàn khi gọi nhiều lần; không bao giờ ném lỗi.
  Future<void> start() async {
    if (_started || !_supported) return;
    _started = true;
    try {
      await Firebase.initializeApp();
      final fcm = _fcm = FirebaseMessaging.instance;
      FirebaseMessaging.onMessage.listen((_) => onForegroundMessage?.call());
      FirebaseMessaging.onMessageOpenedApp.listen((_) => _openNotifications());
      // Dùng token FCM truyền thống (backend gửi qua firebase-admin theo token); API mới onRegistered (FID) cần bật riêng.
      // ignore: deprecated_member_use
      fcm.onTokenRefresh.listen((t) => _register(t));
      // Ứng dụng đang tắt hẳn và được mở bằng cách chạm vào thông báo.
      if (await fcm.getInitialMessage() != null) _pendingOpen = true;
    } catch (e) {
      _fcm = null;
      debugPrint('PushService.start: Firebase chưa sẵn sàng, bỏ qua push ($e)');
    }
  }

  Future<bool> _initLocal() async {
    if (_localReady) return true;
    if (!_supported) return false;
    try {
      await _local.initialize(
        settings: const InitializationSettings(
          android: AndroidInitializationSettings('@mipmap/ic_launcher'),
          iOS: DarwinInitializationSettings(requestAlertPermission: false, requestBadgePermission: false, requestSoundPermission: false),
        ),
        onDidReceiveNotificationResponse: (_) => _openNotifications(),
      );
      _localReady = true;
    } catch (e) {
      debugPrint('PushService._initLocal: $e');
    }
    return _localReady;
  }

  /// Hiện thông báo hệ thống (thanh trạng thái, có âm thanh) cho tin mới đến lúc ứng dụng đang mở, vì FCM không tự hiện
  /// khi ứng dụng ở trước màn hình. Trả về false nếu không hiện được (web, bị tắt quyền) để giao diện dùng phương án dự phòng.
  Future<bool> showLocal({required int id, required String title, required String body}) async {
    if (!await _initLocal()) return false;
    try {
      final enabled = await _local
              .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()
              ?.areNotificationsEnabled() ??
          true;
      if (!enabled) return false;
      await _local.show(
        id: id,
        title: title,
        body: body,
        notificationDetails: const NotificationDetails(
          android: AndroidNotificationDetails(
            'pantrio_default',
            'Thông báo Pantrio',
            channelDescription: 'Nhắc hạn sử dụng, lời mời nhóm, việc đi chợ',
            importance: Importance.high,
            priority: Priority.high,
            styleInformation: BigTextStyleInformation(''),
          ),
          iOS: DarwinNotificationDetails(presentAlert: true, presentSound: true),
        ),
      );
      return true;
    } catch (e) {
      debugPrint('PushService.showLocal: $e');
      return false;
    }
  }

  /// Gọi sau khi đăng nhập: xin quyền thông báo rồi gửi token của thiết bị lên backend.
  Future<void> registerDevice() async {
    await start();
    final fcm = _fcm;
    if (fcm == null) return;
    try {
      final settings = await fcm.requestPermission();
      if (settings.authorizationStatus == AuthorizationStatus.denied) return;
      // ignore: deprecated_member_use
      final token = await fcm.getToken();
      if (token != null) await _register(token);
    } catch (e) {
      debugPrint('PushService.registerDevice: $e');
    }
  }

  /// Gọi TRƯỚC khi đăng xuất (còn đăng nhập) để thiết bị này không nhận thông báo của tài khoản cũ nữa.
  Future<void> unregisterDevice() async {
    final token = _registeredToken;
    if (token == null) return;
    try {
      await _repo.removeDeviceToken(token);
    } on ApiException {
      // Mất mạng: token cũ sẽ được chuyển sang người dùng kế tiếp đăng nhập trên máy này.
    }
    _registeredToken = null;
  }

  Future<void> _register(String token) async {
    if (token == _registeredToken) return;
    try {
      await _repo.registerDeviceToken(token, defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android');
      _registeredToken = token;
    } on ApiException {
      // Chưa đăng nhập hoặc mất mạng: sẽ thử lại ở lần đăng nhập / làm mới token sau.
    }
  }

  void _openNotifications() => onOpenNotifications?.call();

  /// Màn hình chính gọi khi đã sẵn sàng: nếu ứng dụng được mở từ thông báo thì chuyển tới hộp thư.
  void consumePendingOpen() {
    if (!_pendingOpen) return;
    _pendingOpen = false;
    _openNotifications();
  }
}
