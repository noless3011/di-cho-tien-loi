import '../../../core/models/user.dart';
import '../../../core/network/api_client.dart';

/// Kết quả đăng nhập.
class LoginResult {
  LoginResult(this.accessToken, this.refreshToken, this.user);
  final String accessToken;
  final String refreshToken;
  final User user;
}

/// Gọi các API xác thực (UC01).
class AuthRepository {
  AuthRepository(this._api);
  final ApiClient _api;

  Future<LoginResult> login(String email, String password) async {
    final d = (await _api.post('/user/login', data: {'email': email.trim(), 'password': password})).map;
    return LoginResult(d['accessToken'] as String, d['refreshToken'] as String, User.fromJson(d['user'] as Map<String, dynamic>));
  }

  /// Đăng ký -> trả về confirmToken dùng cho bước xác minh email.
  Future<String> register({required String email, required String password, required String name, String? username, String language = 'vi'}) async {
    final d = (await _api.post('/user', data: {
      'email': email.trim(),
      'password': password,
      'name': name.trim(),
      if (username != null && username.trim().isNotEmpty) 'username': username.trim(),
      'language': language,
      'timezone': 'Asia/Ho_Chi_Minh',
    }))
        .map;
    return d['confirmToken'] as String;
  }

  /// Gửi lại mã xác minh -> confirmToken mới (null nếu email đã xác minh).
  Future<String?> sendVerificationCode(String email) async {
    final d = (await _api.post('/user/send-verification-code', data: {'email': email.trim()})).map;
    return d['confirmToken'] as String?;
  }

  Future<void> verifyEmail(String token, String code) => _api.post('/user/verify-email', data: {'token': token, 'code': code.trim()});

  /// Quên mật khẩu bước 1: gửi mã -> confirmToken.
  Future<String> sendPasswordResetCode(String email) async {
    final d = (await _api.post('/user/send-password-reset-code', data: {'email': email.trim()})).map;
    return d['confirmToken'] as String;
  }

  /// Bước 2: kiểm tra mã -> resetToken.
  Future<String> verifyPasswordResetCode(String token, String code) async {
    final d = (await _api.post('/user/verify-password-reset-code', data: {'token': token, 'code': code.trim()})).map;
    return d['resetToken'] as String;
  }

  /// Bước 3: đặt mật khẩu mới.
  Future<void> resetPassword(String resetToken, String newPassword) =>
      _api.post('/user/reset-password', data: {'token': resetToken, 'newPassword': newPassword});
}
