import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/l10n/app_strings.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/feedback.dart';
import '../data/profile_repository.dart';

class ChangePasswordPage extends StatefulWidget {
  const ChangePasswordPage({super.key});

  @override
  State<ChangePasswordPage> createState() => _ChangePasswordPageState();
}

class _ChangePasswordPageState extends State<ChangePasswordPage> {
  final _form = GlobalKey<FormState>();
  final _old = TextEditingController();
  final _new = TextEditingController();
  final _confirm = TextEditingController();
  bool _loading = false;

  @override
  void dispose() {
    _old.dispose();
    _new.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _loading = true);
    final ok = await runWithFeedback(context, () async {
      await context.read<ProfileRepository>().changePassword(_old.text, _new.text);
      return true;
    }, success: context.tr('profile.passwordChanged'));
    if (!mounted) return;
    setState(() => _loading = false);
    if (ok == true) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('profile.changePassword'))),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Form(
          key: _form,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              AppTextField(label: context.tr('profile.oldPassword'), controller: _old, obscure: true, validator: Validators.password),
              const SizedBox(height: 16),
              AppTextField(
                label: context.tr('auth.newPassword'),
                controller: _new,
                obscure: true,
                validator: (v) => Validators.password(v) ?? (v == _old.text ? 'Mật khẩu mới phải khác mật khẩu cũ' : null),
              ),
              const SizedBox(height: 16),
              AppTextField(
                label: context.tr('auth.confirmPassword'),
                controller: _confirm,
                obscure: true,
                validator: Validators.confirm(() => _new.text),
                onSubmitted: (_) => _submit(),
              ),
              const SizedBox(height: 24),
              AppButton(label: context.tr('save'), loading: _loading, onPressed: _submit),
            ],
          ),
        ),
      ),
    );
  }
}
