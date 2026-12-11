import 'package:flutter/foundation.dart';

import '../models/user.dart';
import '../network/api_client.dart';
import '../storage/token_store.dart';

enum SessionStatus { unknown, signedOut, signedIn }

/// Phiên đăng nhập hiện tại. Đọc ở mọi nơi bằng `context.watch<Session>().user`.
class Session extends ChangeNotifier {
  Session(this._api, this._tokens) {
    _api.onSessionExpired = () => signOut(callApi: false, expired: true);
  }

  final ApiClient _api;
  final TokenStore _tokens;

  SessionStatus _status = SessionStatus.unknown;
  User? _user;
  bool _expired = false;

  SessionStatus get status => _status;
  User? get user => _user;
  bool get isSignedIn => _status == SessionStatus.signedIn;

  /// true nếu vừa bị đăng xuất vì phiên hết hạn (màn hình đăng nhập hiện thông báo một lần).
  bool consumeExpiredFlag() {
    final v = _expired;
    _expired = false;
    return v;
  }

  /// Khôi phục phiên khi mở ứng dụng.
  Future<void> restore() async {
    await _tokens.load();
    if (!_tokens.hasSession) {
      _set(SessionStatus.signedOut, null);
      return;
    }
    try {
      final res = await _api.get('/user');
      _set(SessionStatus.signedIn, User.fromJson(res.map['user'] as Map<String, dynamic>));
    } on ApiException catch (e) {
      if (e.network) {
        // Mất mạng: vẫn vào ứng dụng, thông tin người dùng tải lại sau.
        _set(SessionStatus.signedIn, null);
      } else {
        await _tokens.clear();
        _set(SessionStatus.signedOut, null);
      }
    }
  }

  /// Gọi sau khi đăng nhập thành công.
  Future<void> signIn({required String accessToken, required String refreshToken, required User user}) async {
    await _tokens.save(accessToken, refreshToken);
    _set(SessionStatus.signedIn, user);
  }

  /// Cập nhật thông tin người dùng (sau khi sửa hồ sơ).
  void setUser(User user) {
    _user = user;
    notifyListeners();
  }

  /// Tải lại thông tin người dùng từ máy chủ.
  Future<void> reloadUser() async {
    final res = await _api.get('/user');
    setUser(User.fromJson(res.map['user'] as Map<String, dynamic>));
  }

  Future<void> signOut({bool callApi = true, bool expired = false}) async {
    final refresh = _tokens.refreshToken;
    if (callApi && refresh != null) {
      try {
        await _api.post('/user/logout', data: {'refreshToken': refresh});
      } catch (_) {
        // Không chặn đăng xuất khi mất mạng.
      }
    }
    await _tokens.clear();
    _expired = expired;
    _set(SessionStatus.signedOut, null);
  }

  void _set(SessionStatus s, User? u) {
    _status = s;
    _user = u;
    notifyListeners();
  }
}
