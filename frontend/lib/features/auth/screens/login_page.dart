import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/l10n/app_strings.dart';
import '../../../core/network/api_client.dart';
import '../../../core/session/session.dart';
import '../../../core/storage/settings_store.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/feedback.dart';
import '../data/auth_repository.dart';
import '../widgets/auth_scaffold.dart';
import 'forgot_password_page.dart';
import 'register_page.dart';
import 'verify_email_page.dart';

class LoginPage extends StatefulWidget {
  const LoginPage({super.key});

  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final _form = GlobalKey<FormState>();
  late final _email = TextEditingController(text: context.read<SettingsStore>().lastEmail);
  final _password = TextEditingController();
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && context.read<Session>().consumeExpiredFlag()) showSnack(context, context.tr('auth.sessionExpired'));
    });
  }

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _loading = true);
    final repo = context.read<AuthRepository>();
    try {
      final r = await repo.login(_email.text, _password.text);
      if (!mounted) return;
      await context.read<SettingsStore>().setLastEmail(_email.text.trim());
      if (!mounted) return;
      await context.read<Session>().signIn(accessToken: r.accessToken, refreshToken: r.refreshToken, user: r.user);
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.code == '00044') {
        // Email chưa xác minh: gửi mã mới rồi chuyển sang màn hình xác minh.
        await _goVerify();
      } else {
        showSnack(context, e.message, error: true);
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _goVerify() async {
    final email = _email.text.trim();
    final token = await runWithFeedback(context, () => context.read<AuthRepository>().sendVerificationCode(email));
    if (token == null || !mounted) return;
    final verified = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => VerifyEmailPage(email: email, token: token)));
    if (verified == true && mounted) {
      showSnack(context, context.tr('auth.verified'));
      _submit();
    }
  }

  @override
  Widget build(BuildContext context) {
    return AuthScaffold(
      title: context.tr('auth.welcome'),
      subtitle: context.tr('auth.welcomeSub'),
      child: Form(
        key: _form,
        child: AutofillGroup(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              AppTextField(
                label: context.tr('auth.email'),
                controller: _email,
                hint: 'ban@gmail.com',
                prefixIcon: Icons.mail_outline,
                keyboardType: TextInputType.emailAddress,
                textInputAction: TextInputAction.next,
                autofillHints: const [AutofillHints.email],
                validator: Validators.email,
              ),
              const SizedBox(height: 16),
              AppTextField(
                label: context.tr('auth.password'),
                controller: _password,
                obscure: true,
                prefixIcon: Icons.lock_outline,
                textInputAction: TextInputAction.done,
                autofillHints: const [AutofillHints.password],
                validator: Validators.password,
                onSubmitted: (_) => _submit(),
              ),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => ForgotPasswordPage(initialEmail: _email.text))),
                  child: Text(context.tr('auth.forgot')),
                ),
              ),
              const SizedBox(height: 8),
              AppButton(label: context.tr('auth.login'), loading: _loading, onPressed: _submit),
              const SizedBox(height: 16),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(context.tr('auth.noAccount')),
                  TextButton(
                    onPressed: () async {
                      final email = await Navigator.push<String>(context, MaterialPageRoute(builder: (_) => const RegisterPage()));
                      if (email == null || !context.mounted) return;
                      _email.text = email;
                      _password.clear();
                      showSnack(context, context.tr('auth.verified'));
                    },
                    child: Text(context.tr('auth.register')),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
