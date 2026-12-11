/// Kiểm tra dữ liệu nhập trên form, cùng ràng buộc với backend để báo lỗi ngay khi gõ.
/// Dùng: TextFormField(validator: Validators.email)
class Validators {
  Validators._();

  static final _emailRe = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]{2,}$');
  static final _usernameRe = RegExp(r'^[\p{L}\p{N}_.]{4,14}$', unicode: true);

  static String? required(String? v, [String field = 'Trường này']) =>
      (v == null || v.trim().isEmpty) ? '$field không được để trống' : null;

  static String? email(String? v) {
    if (v == null || v.trim().isEmpty) return 'Vui lòng nhập email';
    if (!_emailRe.hasMatch(v.trim())) return 'Email không hợp lệ';
    return null;
  }

  /// Mật khẩu 6–20 ký tự.
  static String? password(String? v) {
    if (v == null || v.isEmpty) return 'Vui lòng nhập mật khẩu';
    if (v.length < 6 || v.length > 20) return 'Mật khẩu dài từ 6 đến 20 ký tự';
    return null;
  }

  /// Tên hiển thị 4–29 ký tự.
  static String? name(String? v) {
    final t = v?.trim() ?? '';
    if (t.isEmpty) return 'Vui lòng nhập họ tên';
    if (t.length < 4 || t.length > 29) return 'Tên dài từ 4 đến 29 ký tự';
    return null;
  }

  /// Username 4–14 ký tự: chữ, số, dấu chấm, gạch dưới. Để trống được (máy chủ tự tạo).
  static String? usernameOptional(String? v) {
    final t = v?.trim() ?? '';
    if (t.isEmpty) return null;
    if (!_usernameRe.hasMatch(t)) return 'Tên đăng nhập 4–14 ký tự, chỉ gồm chữ, số, dấu chấm, gạch dưới';
    return null;
  }

  static String? Function(String?) confirm(String Function() other) =>
      (v) => v != other() ? 'Mật khẩu nhập lại không khớp' : null;

  /// Mã xác minh 6 số.
  static String? otp(String? v) => (v == null || !RegExp(r'^\d{6}$').hasMatch(v.trim())) ? 'Mã gồm 6 chữ số' : null;
}
