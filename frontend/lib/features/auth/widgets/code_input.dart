import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/l10n/app_strings.dart';
import '../../../core/utils/validators.dart';

/// Ô nhập mã 6 số (chữ to, giãn cách).
class CodeInput extends StatelessWidget {
  const CodeInput({super.key, required this.controller, this.onCompleted});

  final TextEditingController controller;
  final VoidCallback? onCompleted;

  @override
  Widget build(BuildContext context) {
    return TextFormField(
      controller: controller,
      autofocus: true,
      keyboardType: TextInputType.number,
      textAlign: TextAlign.center,
      maxLength: 6,
      autofillHints: const [AutofillHints.oneTimeCode],
      inputFormatters: [FilteringTextInputFormatter.digitsOnly],
      style: Theme.of(context).textTheme.headlineSmall?.copyWith(letterSpacing: 12, fontWeight: FontWeight.w700),
      decoration: InputDecoration(counterText: '', hintText: '------', labelText: context.tr('auth.code')),
      validator: Validators.otp,
      onChanged: (v) {
        if (v.length == 6) onCompleted?.call();
      },
    );
  }
}

/// Nút "Gửi lại mã" có đếm ngược 60 giây.
class ResendButton extends StatefulWidget {
  const ResendButton({super.key, required this.onResend});

  /// Trả về true nếu gửi thành công (bắt đầu đếm ngược lại).
  final Future<bool> Function() onResend;

  @override
  State<ResendButton> createState() => _ResendButtonState();
}

class _ResendButtonState extends State<ResendButton> {
  static const _cooldown = 60;
  int _left = _cooldown;
  Timer? _timer;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _start();
  }

  void _start() {
    _timer?.cancel();
    setState(() => _left = _cooldown);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (_left <= 1) t.cancel();
      if (mounted) setState(() => _left--);
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_left > 0) {
      return TextButton(onPressed: null, child: Text('${context.tr('auth.resendIn')} ${_left}s'));
    }
    return TextButton(
      onPressed: _sending
          ? null
          : () async {
              setState(() => _sending = true);
              final ok = await widget.onResend();
              if (!mounted) return;
              setState(() => _sending = false);
              if (ok) _start();
            },
      child: Text(context.tr('auth.resend')),
    );
  }
}
