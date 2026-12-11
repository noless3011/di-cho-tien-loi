import 'package:flutter/material.dart';

/// Nút chính có trạng thái đang xử lý (hiện vòng quay, chặn bấm lặp).
class AppButton extends StatelessWidget {
  const AppButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.loading = false,
    this.icon,
    this.outlined = false,
    this.danger = false,
  });

  final String label;
  final VoidCallback? onPressed;
  final bool loading;
  final IconData? icon;
  final bool outlined;
  final bool danger;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final fg = outlined ? (danger ? scheme.error : scheme.primary) : Colors.white;
    final child = loading
        ? SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4, color: fg))
        : Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (icon != null) ...[Icon(icon, size: 20), const SizedBox(width: 8)],
              Flexible(child: Text(label, overflow: TextOverflow.ellipsis)),
            ],
          );
    final action = loading ? null : onPressed;
    if (outlined) {
      return OutlinedButton(
        onPressed: action,
        style: danger ? OutlinedButton.styleFrom(foregroundColor: scheme.error, side: BorderSide(color: scheme.error)) : null,
        child: child,
      );
    }
    return FilledButton(
      onPressed: action,
      style: danger ? FilledButton.styleFrom(backgroundColor: scheme.error) : null,
      child: child,
    );
  }
}
