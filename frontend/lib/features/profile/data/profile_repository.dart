import 'package:image_picker/image_picker.dart';

import '../../../core/models/user.dart';
import '../../../core/network/api_client.dart';
import '../../../core/storage/token_store.dart';

/// Gọi các API tài khoản cá nhân (UC12).
class ProfileRepository {
  ProfileRepository(this._api, this._tokens);
  final ApiClient _api;
  final TokenStore _tokens;

  Future<User> getMe() async => User.fromJson((await _api.get('/user')).map['user'] as Map<String, dynamic>);

  /// Sửa hồ sơ; chỉ gửi trường khác null. Có ảnh thì gửi multipart.
  Future<User> update({String? name, String? username, String? gender, String? birthDate, String? language, XFile? image}) async {
    final fields = <String, dynamic>{
      'name': name,
      'username': username,
      'gender': gender,
      'birthDate': birthDate,
      'language': language,
    }..removeWhere((_, v) => v == null);
    final res = image != null ? await _api.multipart('PUT', '/user', fields, image) : await _api.put('/user', data: fields);
    return User.fromJson(res.map['user'] as Map<String, dynamic>);
  }

  /// Đổi mật khẩu; giữ phiên hiện tại, các thiết bị khác bị đăng xuất.
  Future<void> changePassword(String oldPassword, String newPassword) => _api.post('/user/change-password', data: {
        'oldPassword': oldPassword,
        'newPassword': newPassword,
        'refreshToken': _tokens.refreshToken,
      });

  Future<void> deleteAccount() => _api.delete('/user');
}
