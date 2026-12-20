import 'package:image_picker/image_picker.dart' show XFile;

import '../data/models/user.dart';
import '../data/repositories/auth_repository.dart';
import '../data/repositories/group_repository.dart';
import 'session_service.dart';

/// UC01 (đăng ký, xác minh), UC12 (hồ sơ, mật khẩu) và UC02 (nhóm gia đình).
class AccountService {
  AccountService(this._auth, this._groups, this._session);
  final AuthRepository _auth;
  final GroupRepository _groups;
  final SessionService _session;

  // Đăng ký
  Future<String> register(
    String email,
    String username,
    String password,
    String name,
  ) => _auth.register(
    email: email.trim(),
    username: username.trim(),
    password: password,
    name: name.trim(),
  );
  Future<String?> sendVerificationCode(String email) =>
      _auth.sendVerificationCode(email.trim());
  Future<String> verify(String code, String confirmToken) =>
      _auth.verifyEmail(code.trim(), confirmToken);

  // Quên mật khẩu
  Future<String> sendPasswordResetCode(String email) =>
      _auth.sendPasswordResetCode(email.trim());
  Future<String> verifyPasswordResetCode(String code, String resetToken) =>
      _auth.verifyPasswordResetCode(code.trim(), resetToken);
  Future<String> resetPassword({
    required String email,
    required String token,
    required String newPassword,
  }) => _auth.resetPassword(
    email: email.trim(),
    token: token,
    newPassword: newPassword,
  );

  Future<User> updateProfile({
    String? name,
    String? username,
    String? language,
    String? timezone,
    XFile? image,
  }) async {
    final u = await _auth.updateProfile(
      name: name,
      username: username,
      language: language,
      timezone: timezone,
      image: image,
    );
    _session.updateUser(u);
    return u;
  }

  Future<String> changePassword(String oldPassword, String newPassword) =>
      _auth.changePassword(oldPassword, newPassword);

  Future<void> deleteAccount() async {
    await _auth.deleteAccount();
    await _session.logout();
  }

  // ---------- Nhóm ----------
  Future<Group> group() => _groups.get();

  Future<Group> createGroup(String? name) async {
    final g = await _groups.create(
      name?.trim().isEmpty ?? true ? null : name!.trim(),
    );
    await _session.refreshProfile();
    return g;
  }

  Future<Group> renameGroup(String name) => _groups.rename(name.trim());
  Future<Group> addMember(String username) =>
      _groups.addMember(username.trim());
  Future<Group> removeMember(String username) => _groups.removeMember(username);

  // Lời mời vào nhóm: người được mời phải chấp nhận mới trở thành thành viên.
  Future<List<GroupInvite>> myInvites() => _groups.myInvites();
  Future<Group> cancelInvite(int inviteId) => _groups.cancelInvite(inviteId);

  Future<Group> acceptInvite(int inviteId) async {
    final g = await _groups.acceptInvite(inviteId);
    await _session.refreshProfile(); // có nhóm rồi -> menu và các tab chuyển sang chế độ có nhóm
    return g;
  }

  Future<void> declineInvite(int inviteId) => _groups.declineInvite(inviteId);

  Future<Group> transferLeader(String username) async {
    final g = await _groups.transferLeader(username);
    await _session.refreshProfile();
    return g;
  }

  Future<void> leaveGroup() async {
    await _groups.leave();
    await _session.refreshProfile();
  }
}
