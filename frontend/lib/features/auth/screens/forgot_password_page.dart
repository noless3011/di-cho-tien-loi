import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/l10n/app_strings.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/feedback.dart';
import '../data/auth_repository.dart';
import '../widgets/auth_scaffold.dart';
import '../widgets/code_input.dart';

enum _Step { email, code, password }

/// Quên mật khẩu: nhập email -> nhập mã -> đặt mật khẩu mới.
class ForgotPasswordPage extends StatefulWidget {
  const ForgotPasswordPage({super.key, this.initialEmail});
  final String? initialEmail;

  @override
  State<ForgotPasswordPage> createState() => _ForgotPasswordPageState();
}

class _ForgotPasswordPageState extends State<ForgotPasswordPage> {
  final _form = GlobalKey<FormState>();
  late final _email = TextEditingController(text: widget.initialEmail);
  final _code = TextEditingController();
  final _password = TextEditingController();
  final _confirm = TextEditingController();

  _Step _step = _Step.email;
  String? _confirmToken;
  String? _resetToken;
  bool _loading = false;

  @override
  void dispose() {
    for (final c in [_email, _code, _password, _confirm]) {
      c.dispose();
    }
    super.dispose();
  }

  AuthRepository get _repo => context.read<AuthRepository>();

  Future<void> _submit() async {
    if (_loading || !_form.currentState!.validate()) return;
    setState(() => _loading = true);
    switch (_step) {
      case _Step.email:
        final t = await runWithFeedback(context, () => _repo.sendPasswordResetCode(_email.text));
        if (t != null) {
          _confirmToken = t;
          _step = _Step.code;
        }
      case _Step.code:
        final t = await runWithFeedback(context, () => _repo.verifyPasswordResetCode(_confirmToken!, _code.text));
        if (t != null) {
          _resetToken = t;
          _step = _Step.password;
        }
      case _Step.password:
        final done = await runWithFeedback(context, () async {
          await _repo.resetPassword(_resetToken!, _password.text);
          return true;
        });
        if (done == true && mounted) {
          showSnack(context, context.tr('auth.resetDone'));
          Navigator.pop(context);
          return;
        }
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<bool> _resend() async {
    final t = await runWithFeedback(context, () => _repo.sendPasswordResetCode(_email.text));
    if (t == null) return false;
    _confirmToken = t;
    _code.clear();
    return true;
  }

  @override
  Widget build(BuildContext context) {
    final subtitle = switch (_step) {
      _Step.email => context.tr('auth.resetSub'),
      _Step.code => '${context.tr('auth.verifySub')} ${_email.text.trim()}',
      _Step.password => context.tr('auth.newPassword'),
    };
    return AuthScaffold(
      title: context.tr('auth.resetTitle'),
      subtitle: subtitle,
      showBack: true,
      showLogo: false,
      child: Form(
        key: _form,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_step == _Step.email)
              AppTextField(
                label: context.tr('auth.email'),
                controller: _email,
                prefixIcon: Icons.mail_outline,
                keyboardType: TextInputType.emailAddress,
                validator: Validators.email,
                onSubmitted: (_) => _submit(),
              ),
            if (_step == _Step.code) ...[
              CodeInput(controller: _code, onCompleted: _submit),
              Align(alignment: Alignment.centerRight, child: ResendButton(onResend: _resend)),
            ],
            if (_step == _Step.password) ...[
              AppTextField(
                label: context.tr('auth.newPassword'),
                controller: _password,
                obscure: true,
                prefixIcon: Icons.lock_outline,
                autofillHints: const [AutofillHints.newPassword],
                validator: Validators.password,
              ),
              const SizedBox(height: 16),
              AppTextField(
                label: context.tr('auth.confirmPassword'),
                controller: _confirm,
                obscure: true,
                prefixIcon: Icons.lock_outline,
                validator: Validators.confirm(() => _password.text),
                onSubmitted: (_) => _submit(),
              ),
            ],
            const SizedBox(height: 24),
            AppButton(
              label: _step == _Step.email ? context.tr('auth.sendCode') : (_step == _Step.code ? context.tr('auth.next') : context.tr('save')),
              loading: _loading,
              onPressed: _submit,
            ),
          ],
        ),
      ),
    );
  }
}
