import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Cài đặt cục bộ của ứng dụng (ngôn ngữ, giao diện, thông báo, địa chỉ máy chủ).
/// Là ChangeNotifier: MaterialApp tự vẽ lại khi đổi ngôn ngữ/giao diện.
class SettingsStore extends ChangeNotifier {
  SettingsStore._(this._prefs);

  static Future<SettingsStore> load() async => SettingsStore._(await SharedPreferences.getInstance());

  final SharedPreferences _prefs;

  /// Địa chỉ API mặc định: web chạy cùng máy -> localhost; Android emulator -> 10.0.2.2.
  /// Điện thoại thật: đổi trong Cài đặt > Máy chủ thành IP máy chạy backend (ví dụ http://192.168.1.5:3001/it4788).
  static String get defaultBaseUrl {
    const fromEnv = String.fromEnvironment('API_BASE_URL');
    if (fromEnv.isNotEmpty) return fromEnv;
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) return 'http://10.0.2.2:3001/it4788';
    return 'http://localhost:3001/it4788';
  }

  String get baseUrl => _prefs.getString('baseUrl') ?? defaultBaseUrl;
  Future<void> setBaseUrl(String? url) async {
    final v = url?.trim().replaceAll(RegExp(r'/+$'), '');
    if (v == null || v.isEmpty) {
      await _prefs.remove('baseUrl');
    } else {
      await _prefs.setString('baseUrl', v);
    }
    notifyListeners();
  }

  /// Gốc máy chủ (bỏ /it4788) để ghép đường dẫn ảnh "/uploads/...".
  String get serverOrigin => baseUrl.replaceAll(RegExp(r'/it4788$'), '');

  Locale get locale => Locale(_prefs.getString('language') ?? 'vi');
  Future<void> setLanguage(String code) async {
    await _prefs.setString('language', code);
    notifyListeners();
  }

  ThemeMode get themeMode => ThemeMode.values.byName(_prefs.getString('themeMode') ?? ThemeMode.light.name);
  Future<void> setThemeMode(ThemeMode mode) async {
    await _prefs.setString('themeMode', mode.name);
    notifyListeners();
  }

  bool get notificationsEnabled => _prefs.getBool('notifications') ?? true;
  Future<void> setNotificationsEnabled(bool v) async {
    await _prefs.setBool('notifications', v);
    notifyListeners();
  }

  /// Email đăng nhập gần nhất (điền sẵn ở màn hình đăng nhập).
  String? get lastEmail => _prefs.getString('lastEmail');
  Future<void> setLastEmail(String email) => _prefs.setString('lastEmail', email);
}
