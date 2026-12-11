/// Người dùng (khớp với userJson của backend, module users).
class User {
  const User({
    required this.id,
    required this.email,
    required this.name,
    this.username,
    this.imageUrl,
    this.language = 'vi',
    this.timezone = 'Asia/Ho_Chi_Minh',
    this.gender,
    this.birthDate,
    this.role = 'user',
    this.emailVerified = false,
  });

  final int id;
  final String email;
  final String name;
  final String? username;
  final String? imageUrl;
  final String language;
  final String timezone;
  final String? gender;
  final String? birthDate;

  /// 'user' | 'admin' (quản trị hệ thống)
  final String role;
  final bool emailVerified;

  bool get isSystemAdmin => role == 'admin';

  factory User.fromJson(Map<String, dynamic> j) => User(
        id: (j['id'] as num).toInt(),
        email: j['email'] as String? ?? '',
        name: j['name'] as String? ?? '',
        username: j['username'] as String?,
        imageUrl: j['imageUrl'] as String?,
        language: j['language'] as String? ?? 'vi',
        timezone: j['timezone'] as String? ?? 'Asia/Ho_Chi_Minh',
        gender: j['gender'] as String?,
        birthDate: j['birthDate'] as String?,
        role: j['role'] as String? ?? 'user',
        emailVerified: j['emailVerified'] as bool? ?? false,
      );
}
