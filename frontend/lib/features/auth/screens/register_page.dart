import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/l10n/app_strings.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/feedback.dart';
import '../data/auth_repository.dart';
import '../widgets/auth_scaffold.dart';
import 'verify_email_page.dart';

/// Đăng ký -> xác minh email. Thành công thì pop về màn hình đăng nhập kèm email.
class RegisterPage extends StatefulWidget {
  const RegisterPage({super.key});

  @override
  State<RegisterPage> createState() => _RegisterPageState();
}

class _RegisterPageState extends State<RegisterPage> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _username = TextEditingController();
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  bool _loading = false;

  @override
  void dispose() {
    for (final c in [_name, _email, _username, _password, _confirm]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _loading = true);
    final token = await runWithFeedback(
      context,
      () => context.read<AuthRepository>().register(
            email: _email.text,
            password: _password.text,
            name: _name.text,
            username: _username.text,
            language: Localizations.localeOf(context).languageCode,
          ),
    );
    if (mounted) setState(() => _loading = false);
    if (token == null || !mounted) return;
    final email = _email.text.trim();
    final verified = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => VerifyEmailPage(email: email, token: token)));
    if (verified == true && mounted) Navigator.pop(context, email);
  }

  @override
  Widget build(BuildContext context) {
    return AuthScaffold(
      title: context.tr('auth.createAccount'),
      subtitle: context.tr('auth.createAccountSub'),
      showBack: true,
      showLogo: false,
      child: Form(
        key: _form,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AppTextField(
              label: context.tr('auth.name'),
              controller: _name,
              prefixIcon: Icons.person_outline,
              textInputAction: TextInputAction.next,
              autofillHints: const [AutofillHints.name],
              validator: Validators.name,
            ),
            const SizedBox(height: 16),
            AppTextField(
              label: context.tr('auth.email'),
              controller: _email,
              prefixIcon: Icons.mail_outline,
              keyboardType: TextInputType.emailAddress,
              textInputAction: TextInputAction.next,
              autofillHints: const [AutofillHints.email],
              validator: Validators.email,
            ),
            const SizedBox(height: 16),
            AppTextField(
              label: context.tr('auth.username'),
              controller: _username,
              prefixIcon: Icons.alternate_email,
              textInputAction: TextInputAction.next,
              validator: Validators.usernameOptional,
            ),
            const SizedBox(height: 16),
            AppTextField(
              label: context.tr('auth.password'),
              controller: _password,
              obscure: true,
              prefixIcon: Icons.lock_outline,
              textInputAction: TextInputAction.next,
              autofillHints: const [AutofillHints.newPassword],
              validator: Validators.password,
            ),
            const SizedBox(height: 16),
            AppTextField(
              label: context.tr('auth.confirmPassword'),
              controller: _confirm,
              obscure: true,
              prefixIcon: Icons.lock_outline,
              textInputAction: TextInputAction.done,
              validator: Validators.confirm(() => _password.text),
              onSubmitted: (_) => _submit(),
            ),
            const SizedBox(height: 24),
            AppButton(label: context.tr('auth.register'), loading: _loading, onPressed: _submit),
            const SizedBox(height: 12),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(context.tr('auth.hasAccount')),
                TextButton(onPressed: () => Navigator.pop(context), child: Text(context.tr('auth.login'))),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
