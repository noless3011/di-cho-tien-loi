import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../../../core/l10n/app_strings.dart';
import '../../../core/models/user.dart';
import '../../../core/session/session.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/feedback.dart';
import '../../../core/widgets/state_views.dart';
import '../../../core/widgets/user_avatar.dart';
import '../data/profile_repository.dart';
import 'change_password_page.dart';

/// Hồ sơ cá nhân: ảnh đại diện, họ tên, tên đăng nhập, giới tính, ngày sinh; đổi mật khẩu; xóa tài khoản.
class ProfilePage extends StatefulWidget {
  const ProfilePage({super.key});

  static const route = '/profile';

  @override
  State<ProfilePage> createState() => _ProfilePageState();
}

class _ProfilePageState extends State<ProfilePage> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _username = TextEditingController();
  String? _gender;
  DateTime? _birthDate;
  XFile? _image;
  Uint8List? _imageBytes;
  bool _saving = false;
  bool _filled = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final user = context.read<Session>().user;
    if (!_filled && user != null) {
      _fill(user);
    } else if (user == null) {
      // Mở app khi mất mạng: tải lại thông tin.
      context.read<Session>().reloadUser().catchError((_) {});
    }
  }

  void _fill(User u) {
    _filled = true;
    _name.text = u.name;
    _username.text = u.username ?? '';
    _gender = u.gender;
    _birthDate = u.birthDate == null ? null : DateTime.tryParse(u.birthDate!);
  }

  @override
  void dispose() {
    _name.dispose();
    _username.dispose();
    super.dispose();
  }

  Future<void> _pickImage() async {
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.photo_library_outlined), title: const Text('Thư viện ảnh'), onTap: () => Navigator.pop(ctx, ImageSource.gallery)),
          ListTile(leading: const Icon(Icons.photo_camera_outlined), title: const Text('Chụp ảnh'), onTap: () => Navigator.pop(ctx, ImageSource.camera)),
        ]),
      ),
    );
    if (source == null) return;
    final img = await ImagePicker().pickImage(source: source, maxWidth: 800, imageQuality: 85);
    if (img == null) return;
    final bytes = await img.readAsBytes();
    setState(() {
      _image = img;
      _imageBytes = bytes;
    });
  }

  Future<void> _pickBirthDate() async {
    final now = DateTime.now();
    final d = await showDatePicker(
      context: context,
      initialDate: _birthDate ?? DateTime(now.year - 20),
      firstDate: DateTime(1900),
      lastDate: now,
    );
    if (d != null) setState(() => _birthDate = d);
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    final session = context.read<Session>();
    final current = session.user;
    setState(() => _saving = true);
    final user = await runWithFeedback(
      context,
      () => context.read<ProfileRepository>().update(
            name: _name.text.trim() != current?.name ? _name.text.trim() : null,
            username: _username.text.trim().isNotEmpty && _username.text.trim() != current?.username ? _username.text.trim() : null,
            gender: _gender != current?.gender ? _gender : null,
            birthDate: _birthDate == null ? null : DateFormat('yyyy-MM-dd').format(_birthDate!),
            image: _image,
          ),
      success: context.tr('profile.saved'),
    );
    if (!mounted) return;
    setState(() => _saving = false);
    if (user != null) {
      session.setUser(user);
      setState(() {
        _image = null;
        _imageBytes = null;
      });
    }
  }

  Future<void> _deleteAccount() async {
    final ok = await showConfirmDialog(
      context,
      title: context.tr('profile.deleteAccount'),
      message: context.tr('profile.deleteConfirm'),
      confirmText: context.tr('delete'),
      danger: true,
    );
    if (!ok || !mounted) return;
    final session = context.read<Session>();
    final done = await runWithFeedback(context, () async {
      await context.read<ProfileRepository>().deleteAccount();
      return true;
    });
    if (done == true) {
      await session.signOut(callApi: false);
      if (mounted) Navigator.of(context).popUntil((r) => r.isFirst);
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = context.watch<Session>().user;
    if (user != null && !_filled) _fill(user);
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('profile.title'))),
      body: user == null
          ? const LoadingView()
          : SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 520),
                  child: Form(
                    key: _form,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Center(
                          child: Stack(
                            children: [
                              _image != null
                                  ? CircleAvatar(radius: 48, backgroundImage: MemoryImage(_imageBytes!))
                                  : UserAvatar(name: user.name, imageUrl: user.imageUrl, radius: 48),
                              Positioned(
                                right: 0,
                                bottom: 0,
                                child: IconButton.filled(
                                  tooltip: context.tr('profile.changePhoto'),
                                  onPressed: _pickImage,
                                  icon: const Icon(Icons.camera_alt_outlined, size: 18),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(user.email, textAlign: TextAlign.center, style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
                        const SizedBox(height: 24),
                        AppTextField(label: context.tr('auth.name'), controller: _name, prefixIcon: Icons.person_outline, validator: Validators.name),
                        const SizedBox(height: 16),
                        AppTextField(
                          label: 'Tên đăng nhập',
                          controller: _username,
                          prefixIcon: Icons.alternate_email,
                          validator: Validators.usernameOptional,
                        ),
                        const SizedBox(height: 16),
                        Text(context.tr('profile.gender'), style: theme.textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w600)),
                        const SizedBox(height: 6),
                        SegmentedButton<String>(
                          emptySelectionAllowed: true,
                          segments: [
                            ButtonSegment(value: 'male', label: Text(context.tr('profile.male'))),
                            ButtonSegment(value: 'female', label: Text(context.tr('profile.female'))),
                            ButtonSegment(value: 'other', label: Text(context.tr('profile.other'))),
                          ],
                          selected: {?_gender},
                          onSelectionChanged: (s) => setState(() => _gender = s.isEmpty ? null : s.first),
                        ),
                        const SizedBox(height: 16),
                        Text(context.tr('profile.birthDate'), style: theme.textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w600)),
                        const SizedBox(height: 6),
                        OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(alignment: Alignment.centerLeft),
                          onPressed: _pickBirthDate,
                          icon: const Icon(Icons.cake_outlined),
                          label: Text(_birthDate == null ? '—' : DateFormat('dd/MM/yyyy').format(_birthDate!)),
                        ),
                        const SizedBox(height: 24),
                        AppButton(label: context.tr('save'), loading: _saving, onPressed: _save),
                        const SizedBox(height: 32),
                        Card(
                          child: Column(children: [
                            ListTile(
                              leading: const Icon(Icons.lock_reset_outlined),
                              title: Text(context.tr('profile.changePassword')),
                              trailing: const Icon(Icons.chevron_right),
                              onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ChangePasswordPage())),
                            ),
                            const Divider(),
                            ListTile(
                              leading: Icon(Icons.delete_outline, color: theme.colorScheme.error),
                              title: Text(context.tr('profile.deleteAccount'), style: TextStyle(color: theme.colorScheme.error)),
                              onTap: _deleteAccount,
                            ),
                          ]),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
    );
  }
}
