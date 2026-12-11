import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Lưu access/refresh token trong kho bảo mật của thiết bị (Keystore trên Android, Keychain trên iOS).
class TokenStore {
  static const _access = 'access_token';
  static const _refresh = 'refresh_token';

  final FlutterSecureStorage _storage = const FlutterSecureStorage();

  String? _accessToken;
  String? _refreshToken;

  String? get accessToken => _accessToken;
  String? get refreshToken => _refreshToken;
  bool get hasSession => _refreshToken != null;

  Future<void> load() async {
    try {
      _accessToken = await _storage.read(key: _access);
      _refreshToken = await _storage.read(key: _refresh);
    } catch (e) {
      // Một số máy ảo không có keystore: coi như chưa đăng nhập.
      debugPrint('TokenStore.load: $e');
      _accessToken = null;
      _refreshToken = null;
    }
  }

  Future<void> save(String access, String refresh) async {
    _accessToken = access;
    _refreshToken = refresh;
    try {
      await _storage.write(key: _access, value: access);
      await _storage.write(key: _refresh, value: refresh);
    } catch (e) {
      debugPrint('TokenStore.save: $e');
    }
  }

  Future<void> clear() async {
    _accessToken = null;
    _refreshToken = null;
    try {
      await _storage.delete(key: _access);
      await _storage.delete(key: _refresh);
    } catch (e) {
      debugPrint('TokenStore.clear: $e');
    }
  }
}
