import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/l10n/app_strings.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/feedback.dart';
import '../data/auth_repository.dart';
import '../widgets/auth_scaffold.dart';
import '../widgets/code_input.dart';

/// Nhập mã 6 số gửi qua email. Thành công: pop(true).
class VerifyEmailPage extends StatefulWidget {
  const VerifyEmailPage({super.key, required this.email, required this.token});

  final String email;

  /// confirmToken nhận từ API đăng ký / gửi lại mã.
  final String token;

  @override
  State<VerifyEmailPage> createState() => _VerifyEmailPageState();
}

class _VerifyEmailPageState extends State<VerifyEmailPage> {
  final _form = GlobalKey<FormState>();
  final _code = TextEditingController();
  late String _token = widget.token;
  bool _loading = false;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_loading || !_form.currentState!.validate()) return;
    setState(() => _loading = true);
    final done = await runWithFeedback(context, () async {
      await context.read<AuthRepository>().verifyEmail(_token, _code.text);
      return true;
    });
    if (!mounted) return;
    setState(() => _loading = false);
    if (done == true) Navigator.pop(context, true);
  }

  Future<bool> _resend() async {
    final t = await runWithFeedback(context, () => context.read<AuthRepository>().sendVerificationCode(widget.email));
    if (t == null) return false;
    _token = t;
    _code.clear();
    return true;
  }

  @override
  Widget build(BuildContext context) {
    return AuthScaffold(
      title: context.tr('auth.verifyTitle'),
      subtitle: '${context.tr('auth.verifySub')} ${widget.email}',
      showBack: true,
      showLogo: false,
      child: Form(
        key: _form,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            CodeInput(controller: _code, onCompleted: _submit),
            const SizedBox(height: 8),
            Align(alignment: Alignment.centerRight, child: ResendButton(onResend: _resend)),
            const SizedBox(height: 16),
            AppButton(label: context.tr('auth.verify'), loading: _loading, onPressed: _submit),
          ],
        ),
      ),
    );
  }
}
