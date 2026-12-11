import 'package:flutter/material.dart';

import '../l10n/app_strings.dart';
import '../network/api_client.dart';

/// Hiện thông báo ngắn ở cuối màn hình.
void showSnack(BuildContext context, String message, {bool error = false}) {
  final scheme = Theme.of(context).colorScheme;
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(
      content: Text(message),
      backgroundColor: error ? scheme.error : null,
    ));
}

/// Thông điệp hiển thị cho người dùng từ một lỗi bất kỳ.
String errorMessage(Object e) => e is ApiException ? e.message : 'Đã xảy ra lỗi, vui lòng thử lại.';

/// Chạy một thao tác, tự báo lỗi bằng snackbar. Trả về kết quả hoặc null nếu lỗi.
/// ```dart
/// final ok = await runWithFeedback(context, () => repo.delete(id), success: 'Đã xóa');
/// ```
Future<T?> runWithFeedback<T>(BuildContext context, Future<T> Function() action, {String? success}) async {
  try {
    final result = await action();
    if (success != null && context.mounted) showSnack(context, success);
    return result;
  } catch (e) {
    if (context.mounted) showSnack(context, errorMessage(e), error: true);
    return null;
  }
}

/// Hộp thoại xác nhận. Trả về true nếu người dùng đồng ý.
Future<bool> showConfirmDialog(
  BuildContext context, {
  required String title,
  required String message,
  String? confirmText,
  bool danger = false,
}) async {
  final scheme = Theme.of(context).colorScheme;
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: Text(message),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(ctx.tr('cancel'))),
        FilledButton(
          style: danger ? FilledButton.styleFrom(backgroundColor: scheme.error, minimumSize: const Size(88, 40)) : FilledButton.styleFrom(minimumSize: const Size(88, 40)),
          onPressed: () => Navigator.pop(ctx, true),
          child: Text(confirmText ?? ctx.tr('confirm')),
        ),
      ],
    ),
  );
  return ok ?? false;
}
